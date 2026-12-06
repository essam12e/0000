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
  /** message element (the one holding data-id) from any node inside its row */
  function messageFromNode(node) {
    if (!node || !node.closest) return null;
    const own = node.closest(MSG_SEL);
    if (own && validId(own.getAttribute('data-id'))) return outerMsg(own);
    // climb until an ancestor holds exactly one message: that ancestor is the row
    const m = mainPane();
    for (let n = node.parentElement, i = 0; n && n !== m && i < 12; n = n.parentElement, i++) {
      const found = [...n.querySelectorAll(MSG_SEL)].filter((e) => validId(e.getAttribute('data-id')) && !e.parentElement.closest(MSG_SEL));
      if (found.length === 1) return found[0];
      if (found.length > 1) return null;
    }
    return null;
  }
  function outerMsg(el) {
    let top = el;
    for (let p = el.parentElement && el.parentElement.closest(MSG_SEL); p; p = p.parentElement && p.parentElement.closest(MSG_SEL)) {
      if (validId(p.getAttribute('data-id'))) top = p;
    }
    return top;
  }
  function validId(id) {
    return !!id && id.length > 8 && !/^(chat|list|pane)/i.test(id);
  }

  /** the row = highest ancestor of the message that holds no other message */
  function rowOf(msg) {
    const m = mainPane();
    let row = msg;
    for (let n = msg.parentElement, i = 0; n && n !== m && i < 10; n = n.parentElement, i++) {
      const cnt = [...n.querySelectorAll(MSG_SEL)].filter((e) => validId(e.getAttribute('data-id')) && !e.parentElement.closest(MSG_SEL)).length;
      if (cnt > 1) break;
      row = n;
    }
    return row;
  }

  const BOX_SEL = '[role="checkbox"], input[type="checkbox"], [aria-checked], [data-testid*="checkbox" i], [data-icon*="checkbox" i], [data-icon*="check" i]';

  /** checkbox element of a row (selection mode), or null */
  function checkboxOf(row, msg) {
    const bubble = msg.querySelector('.message-in, .message-out, [data-testid="msg-container"]') || msg;
    let boxes = [...row.querySelectorAll(BOX_SEL)].filter((b) => !bubble.contains(b) || b.matches('[role="checkbox"], input[type="checkbox"]'));
    if (!boxes.length) {
      // markup unknown: a small visible square outside the bubble
      boxes = [...row.querySelectorAll('div, span, svg')].filter((el) => {
        if (bubble.contains(el)) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 14 && r.width <= 30 && Math.abs(r.width - r.height) <= 3;
      });
    }
    return boxes[0] || null;
  }

  function isOpaque(color) {
    const m = /rgba?\(([^)]+)\)/.exec(color || '');
    if (!m) return false;
    const p = m[1].split(',').map((x) => parseFloat(x));
    return p.length < 4 || p[3] > 0.5;
  }

  /** true / false / null (unknown) */
  function boxState(box) {
    if (!box) return null;
    const own = box.getAttribute('aria-checked');
    if (own === 'true') return true;
    if (own === 'false') return false;
    if (box.tagName === 'INPUT') return box.checked;
    const inner = box.querySelector('[aria-checked]');
    if (inner) return inner.getAttribute('aria-checked') === 'true';
    const icons = [box, ...box.querySelectorAll('[data-icon], [data-testid]')].map((e) => ((e.getAttribute('data-icon') || '') + ' ' + (e.getAttribute('data-testid') || '')).toLowerCase()).join(' ');
    if (/unchecked|checkbox-empty|-off\b/.test(icons)) return false;
    if (/checked|check\b|checkmark/.test(icons)) return true;
    if (box.querySelector('svg path, svg polyline')) return true;  // a tick is drawn
    const cs = getComputedStyle(box);
    if (isOpaque(cs.backgroundColor)) return true;               // filled box
    return false;
  }

  /** number shown in the selection bar ("٢ محددتان", "3 selected"), or null */
  function selectionCount() {
    const scope = document.querySelector('#app') || document.body;
    const rx = /^\s*(\d+)\s*(محدد|محددة|محددتان|محددان|رسالة محددة|رسائل محددة|selected)/i;
    const els = scope.querySelectorAll('span, div');
    for (const el of els) {
      if (el.childElementCount > 2) continue;
      const t = (el.textContent || '');
      if (t.length > 30) continue;
      const n = root.WINV.parser.normalizeText(t);
      const m = rx.exec(n);
      if (m) return Number(m[1]);
    }
    return null;
  }

  /** all messages currently selected (checked) in WhatsApp's selection mode */
  function selectedMessages() {
    const m = mainPane();
    if (!m) return [];
    const out = new Map();
    const add = (msg) => { if (msg) out.set(msg.getAttribute('data-id'), msg); };
    m.querySelectorAll(CHECKED_SEL).forEach((box) => add(messageFromNode(box)));
    m.querySelectorAll('[role="row"][aria-selected="true"]').forEach((row) => add(messageFromNode(row.querySelector(MSG_SEL) || row)));
    if (out.size) return [...out.values()];
    // generic: inspect each row's checkbox
    if (!inSelectMode()) return [];
    allMessages().forEach((msg) => {
      const box = checkboxOf(rowOf(msg), msg);
      if (boxState(box) === true) add(msg);
    });
    const n = selectionCount();
    if (n != null && out.size > n) return []; // heuristic disagrees with WhatsApp: don't guess
    return [...out.values()];
  }

  function inSelectMode() {
    const m = mainPane();
    if (!m) return false;
    if (m.querySelector('[role="checkbox"], input[type="checkbox"], [data-testid^="visual-checkbox"], [data-icon*="checkbox" i]')) return true;
    return selectionCount() != null;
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

  /** structure of the selection UI without any message text (for support) */
  function diagnose() {
    const skel = (el, depth) => {
      if (!el || depth > 9) return '';
      const attrs = [];
      for (const a of el.attributes) {
        if (/^(role|aria-checked|aria-selected|data-icon|data-testid|type|tabindex)$/.test(a.name)) attrs.push(a.name + '="' + a.value.slice(0, 40) + '"');
        if (a.name === 'data-id') attrs.push('data-id="' + a.value.slice(0, 6) + '…"');
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const extra = r.width <= 30 && r.width >= 12 ? ` {${Math.round(r.width)}x${Math.round(r.height)} bg:${cs.backgroundColor}}` : '';
      const pad = '  '.repeat(depth);
      const kids = [...el.children].map((c) => skel(c, depth + 1)).join('');
      return `${pad}<${el.tagName.toLowerCase()}${attrs.length ? ' ' + attrs.join(' ') : ''}>${extra}\n${kids}`;
    };
    const m = mainPane();
    const out = ['winv-diag v1', 'selectMode=' + inSelectMode(), 'count=' + selectionCount(), 'msgs=' + allMessages().length,
      'checkedSel=' + (m ? m.querySelectorAll(CHECKED_SEL).length : 0), 'detected=' + selectedMessages().length];
    allMessages().slice(-3).forEach((msg, i) => {
      const row = rowOf(msg);
      const box = checkboxOf(row, msg);
      out.push(`--- row ${i} state=${boxState(box)} box=${box ? box.tagName + '.' + (box.getAttribute('role') || '') : 'none'}`);
      out.push(skel(row, 0).split('\n').slice(0, 60).join('\n'));
    });
    return out.join('\n');
  }

  root.WINV = root.WINV || {};
  root.WINV.wa = { diagnose, isReady, mainPane, chatTitle, selectedMessages, allMessages, inSelectMode, selectionCount, rowOf, checkboxOf, boxState, messageFromNode, extract, messageText, MSG_SEL };
})(typeof globalThis !== 'undefined' ? globalThis : this);
