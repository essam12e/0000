/*
 * WhatsApp Web integration: detects WhatsApp, watches message selection,
 * extracts text + image from a message row. Several selectors per element so
 * it keeps working when WhatsApp changes class names.
 */
(function (root) {
  'use strict';

  const MSG_SEL = '[data-id]';
  const CHECKED_SEL = [
    '[role="checkbox"][aria-checked="true"]',
    'input[type="checkbox"]:checked',
    '[data-testid="visual-checkbox-checked"]',
    '[data-icon="checkbox-checked"]',
    '[data-icon="checkbox-round-checked"]'
  ].join(',');

  function isReady() {
    return !!(document.querySelector('#pane-side') || document.querySelector('[data-testid="chat-list"]') ||
      document.querySelector('#app [role="grid"]') || document.querySelector('#main'));
  }
  function mainPane() {
    return document.querySelector('#main') || document.querySelector('[data-testid="conversation-panel-wrapper"]');
  }
  function chatTitle() {
    const m = mainPane();
    if (!m) return '';
    const h = m.querySelector('header span[dir="auto"][title], header span[title], header [data-testid="conversation-info-header-chat-title"]');
    return h ? (h.getAttribute('title') || h.textContent || '').trim() : '';
  }

  /** message element (the one holding data-id) from any node inside its row */
  function messageFromNode(node) {
    if (!node || !node.closest) return null;
    let el = node.closest(MSG_SEL);
    if (el && validId(el.getAttribute('data-id'))) return el;
    const row = node.closest('[role="row"], [data-testid^="conv-msg"], .message-in, .message-out') || node.parentElement;
    if (!row) return null;
    el = row.querySelector(MSG_SEL);
    return el && validId(el.getAttribute('data-id')) ? el : null;
  }
  function validId(id) {
    return !!id && /(true|false)_/.test(id) && id.length > 10;
  }

  /** all messages currently selected (checked) in WhatsApp's "Select messages" mode */
  function selectedMessages() {
    const m = mainPane();
    if (!m) return [];
    const out = new Map();
    m.querySelectorAll(CHECKED_SEL).forEach((box) => {
      const msg = messageFromNode(box);
      if (msg) out.set(msg.getAttribute('data-id'), msg);
    });
    m.querySelectorAll('[role="row"][aria-selected="true"]').forEach((row) => {
      const msg = row.querySelector(MSG_SEL);
      if (msg && validId(msg.getAttribute('data-id'))) out.set(msg.getAttribute('data-id'), msg);
    });
    return [...out.values()];
  }

  function inSelectMode() {
    const m = mainPane();
    if (!m) return false;
    return !!m.querySelector('[role="row"] [role="checkbox"], [role="row"] input[type="checkbox"], [data-testid="visual-checkbox-unchecked"], [data-testid="visual-checkbox-checked"]');
  }

  function allMessages() {
    const m = mainPane();
    if (!m) return [];
    return [...m.querySelectorAll(MSG_SEL)].filter((el) => validId(el.getAttribute('data-id')) && !el.parentElement.closest(MSG_SEL));
  }

  function insideQuote(node, msg) {
    for (let n = node.parentElement; n && n !== msg; n = n.parentElement) {
      if (n.matches('[aria-label*="Quoted" i], [aria-label*="مقتبس"], [aria-label*="اقتباس"], .quoted-mention, [data-testid="quoted-message"]')) return true;
    }
    return false;
  }

  /** text of a node, keeping emoji (img alt) and line breaks */
  function textOf(node) {
    let s = '';
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) s += n.nodeValue;
      else if (n.nodeType === 1) {
        const tag = n.tagName;
        if (tag === 'BR') s += '\n';
        else if (tag === 'IMG') s += n.getAttribute('alt') || n.getAttribute('data-plain-text') || '';
        else {
          const block = /^(DIV|P|LI)$/.test(tag);
          if (block && s && !s.endsWith('\n')) s += '\n';
          s += textOf(n);
        }
      }
    });
    return s;
  }

  function messageText(msg) {
    const spans = [...msg.querySelectorAll('span.selectable-text, [data-testid="selectable-text"]')]
      .filter((s) => !insideQuote(s, msg) && !s.parentElement.closest('span.selectable-text'));
    if (spans.length) return spans.map(textOf).join('\n').trim();
    const cp = msg.querySelector('.copyable-text[data-pre-plain-text]');
    return cp ? textOf(cp).trim() : '';
  }

  function messageMeta(msg) {
    const cp = msg.querySelector('[data-pre-plain-text]');
    const pre = cp ? cp.getAttribute('data-pre-plain-text') || '' : '';
    const m = /^\[([^\]]+)\]\s*(.*?):\s*$/.exec(pre.trim());
    return { time: m ? m[1] : '', sender: m ? m[2] : '' };
  }

  function messageImageEl(msg) {
    const imgs = [...msg.querySelectorAll('img')].filter((img) => {
      const src = img.getAttribute('src') || '';
      if (!/^(blob:|data:image\/)/.test(src)) return false;
      if (img.classList.contains('emoji') || img.hasAttribute('data-plain-text')) return false;
      if (insideQuote(img, msg)) return false;
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      return w >= 40 && h >= 40;
    });
    if (!imgs.length) return null;
    // prefer full image (blob:) over blurred thumbnail (data:), then the largest
    imgs.sort((a, b) => {
      const ab = a.src.startsWith('blob:') ? 1 : 0, bb = b.src.startsWith('blob:') ? 1 : 0;
      if (ab !== bb) return bb - ab;
      return (b.naturalWidth * b.naturalHeight) - (a.naturalWidth * a.naturalHeight);
    });
    return imgs[0];
  }

  function hasMediaPlaceholder(msg) {
    return !!msg.querySelector('[data-icon="media-download"], [data-icon="image-download"], [data-testid="image-thumb"], [data-icon="media-play"]');
  }

  /** decode + orient (EXIF) + downscale, returns {dataUrl,w,h} */
  async function imageToDataUrl(img, maxSide) {
    maxSide = maxSide || 1280;
    let source = null, w = 0, h = 0;
    try {
      const blob = await (await fetch(img.src)).blob();
      source = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      w = source.width; h = source.height;
    } catch (_) {
      if (!img.complete) await new Promise((res) => { img.onload = res; img.onerror = res; setTimeout(res, 3000); });
      source = img; w = img.naturalWidth; h = img.naturalHeight;
    }
    if (!w || !h) throw new Error('image not loaded');
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, cw, ch);
    if (source.close) source.close();
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.88), w: cw, h: ch };
  }

  /** wait for the full-resolution image to appear (WhatsApp loads it lazily) */
  async function waitForImage(msg, timeoutMs) {
    const end = Date.now() + (timeoutMs || 4000);
    let img = messageImageEl(msg);
    while ((!img || !img.src.startsWith('blob:')) && Date.now() < end) {
      if (!img && !hasMediaPlaceholder(msg)) break;
      await new Promise((r) => setTimeout(r, 250));
      img = messageImageEl(msg);
    }
    return img;
  }

  async function extract(msg) {
    const id = msg.getAttribute('data-id');
    const text = messageText(msg);
    const meta = messageMeta(msg);
    let image = null, lowRes = false;
    const img = await waitForImage(msg);
    if (img) {
      try {
        image = await imageToDataUrl(img);
        lowRes = !img.src.startsWith('blob:');
      } catch (e) { image = null; }
    }
    return { msgId: id, text, sender: meta.sender, time: meta.time, chat: chatTitle(), image, lowRes };
  }

  root.WINV = root.WINV || {};
  root.WINV.wa = { isReady, mainPane, chatTitle, selectedMessages, allMessages, inSelectMode, messageFromNode, extract, messageText, MSG_SEL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
