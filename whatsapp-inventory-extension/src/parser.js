/*
 * Message parser: pulls the item code, item name and actual count out of a
 * free-form WhatsApp message (Arabic / English, mixed, with or without labels).
 * Pure functions, no DOM: also runs under Node for the tests.
 */
(function (root) {
  'use strict';

  const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const INVISIBLE = /[​-‏‪-‮⁦-⁩﻿]/g;

  function normalizeText(s) {
    if (s == null) return '';
    let out = '';
    for (const ch of String(s)) {
      let i = ARABIC_DIGITS.indexOf(ch);
      if (i < 0) i = PERSIAN_DIGITS.indexOf(ch);
      if (i >= 0) out += String(i);
      else if (ch === '٫') out += '.';
      else if (ch === '＝') out += '=';
      else if (ch === '：') out += ':';
      else out += ch;
    }
    return out
      .replace(INVISIBLE, '')
      .replace(/ /g, ' ')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  const NUM = '(-?\\d+(?:[.,]\\d+)?)';
  const SEP = '\\s*[:\\-=–—]\\s*';
  const SEP_OPT = '\\s*[:\\-=–—]?\\s*';

  const COUNT_LABELS = [
    'الجرد\\s*الفعلي', 'الجرد', 'جرد', 'العدد\\s*الفعلي', 'الكمية\\s*الفعلية', 'الكميه\\s*الفعليه',
    'الفعلي', 'العدد', 'الكمية', 'الكميه', 'كمية', 'كميه', 'عدد', 'الموجود', 'المتوفر', 'الرصيد',
    'qty', 'quantity', 'count', 'stock', 'actual', 'physical'
  ];
  const CODE_LABELS = [
    'رقم\\s*الصنف', 'رقم\\s*القطعة', 'رقم\\s*القطعه', 'رقم\\s*المادة', 'رقم\\s*الماده', 'كود\\s*الصنف',
    'رمز\\s*الصنف', 'صنف\\s*رقم', 'صنف', 'الكود', 'كود', 'الرمز', 'رمز', 'الباركود', 'باركود', 'سيريال',
    'item\\s*(?:no\\.?|number|code|#)', 'part\\s*(?:no\\.?|number)', 'sku', 'code', 'ref', 'barcode'
  ];
  const CODE_LABELS_NEED_SEP = ['رقم', 'no\\.?', '#'];
  const NAME_LABELS = [
    'اسم\\s*الصنف', 'اسم\\s*المادة', 'اسم\\s*الماده', 'الصنف', 'الاسم', 'اسم', 'الوصف', 'وصف', 'البيان',
    'item\\s*name', 'product', 'name', 'description', 'desc', 'item'
  ];
  const UNITS = 'حبات|حبة|حبه|حبتين|قطع|قطعة|قطعه|كراتين|كرتون|كرتونة|كرتونه|علب|علبة|علبه|باكت|بكت|درزن|دزينة|pcs|pc|pieces|piece|units|unit|box|boxes|ctn';

  const rx = (labels, sep) => new RegExp('(?:^|[\\s,،;|(])(?:' + labels.join('|') + ')' + sep, 'i');

  const COUNT_LABEL_RX = new RegExp('(?:^|[\\s,،;|(])(?:' + COUNT_LABELS.join('|') + ')' + SEP_OPT + NUM + '(?![\\w\\-/])', 'i');
  const CODE_LABEL_RX = rx(CODE_LABELS, SEP_OPT);
  const CODE_LABEL_SEP_RX = rx(CODE_LABELS_NEED_SEP, SEP);
  const NAME_LABEL_RX = rx(NAME_LABELS, SEP);
  const ANY_LABEL_RX = new RegExp('(?:^|[\\s,،;|(])(?:' + COUNT_LABELS.concat(CODE_LABELS, NAME_LABELS).join('|') + ')' + SEP_OPT, 'i');

  const toNumber = (s) => {
    const n = Number(String(s).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  };

  // A code token: letters/digits with typical symbols, containing at least one digit,
  // and not a plain number.
  const TOKEN_TRIM = /^[\s,،;:()[\]{}"'«»“”`*]+|[\s,،;:()[\]{}"'«»“”`*]+$/g;
  function codeScore(tok) {
    if (!tok || tok.length > 40) return 0;
    if (!/\d/.test(tok)) {
      // Letters only: accept as a code only when it is clearly a code (CAPS + symbols, e.g. "AB-CD")
      return /^[A-Z]{2,}[\-_/.][A-Z0-9\-_/.]+$/.test(tok) ? 2 : 0;
    }
    if (!/^[A-Za-z0-9#][A-Za-z0-9#\-_/.\\+*]*$/.test(tok)) return 0;
    if (/^-?\d+(?:[.,]\d+)?$/.test(tok)) return 0; // plain number
    if (/[A-Za-z]/.test(tok)) return 5;             // letters + digits
    if (/[#\-_/\\+*]/.test(tok) || /\d\.\d+\./.test(tok)) return 4; // digits + symbols
    return 0;
  }

  function stripLabel(s) {
    return s.replace(ANY_LABEL_RX, ' ').trim();
  }

  function cleanName(s) {
    return s
      .replace(/\s*[=:|\-–—,،;]+\s*$/g, '')
      .replace(/^\s*[=:|\-–—,،;]+\s*/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  /**
   * @param {string} text raw message text
   * @param {{upperCode?: boolean}} [opts]
   * @returns {{code: string, name: string, count: (number|null)}}
   */
  function parseMessage(text, opts) {
    opts = opts || {};
    const result = { code: '', name: '', count: null };
    const src = normalizeText(text);
    if (!src) return result;

    let lines = src.split('\n').map((l) => l.trim()).filter(Boolean);
    let nameFromLabel = '';

    // 1) Labelled values, line by line
    lines = lines.map((line) => {
      let rest = line;
      if (result.count == null) {
        const m = rest.match(COUNT_LABEL_RX);
        if (m) {
          result.count = toNumber(m[1]);
          rest = (rest.slice(0, m.index) + ' ' + rest.slice(m.index + m[0].length)).trim();
        }
      }
      if (!result.code) {
        const m = rest.match(CODE_LABEL_RX) || rest.match(CODE_LABEL_SEP_RX);
        if (m) {
          const after = rest.slice(m.index + m[0].length).trim();
          const tok = (after.split(/\s+/)[0] || '').replace(TOKEN_TRIM, '');
          if (tok && (/\d/.test(tok) || codeScore(tok) > 0 || /^[A-Za-z][A-Za-z\-_/.]*$/.test(tok))) {
            result.code = tok;
            const tail = after.slice(after.indexOf(tok) + tok.length);
            rest = (rest.slice(0, m.index) + ' ' + tail).trim();
          }
        }
      }
      if (!nameFromLabel) {
        const m = rest.match(NAME_LABEL_RX);
        if (m) {
          nameFromLabel = cleanName(stripLabel(rest.slice(m.index + m[0].length)));
          rest = rest.slice(0, m.index).trim();
        }
      }
      return rest;
    }).filter(Boolean);

    let body = lines.join('\n');

    // 2) Count written next to "="  (e.g. "= 12", "=12", "12=")
    if (result.count == null) {
      const all = [...body.matchAll(new RegExp('=\\s*' + NUM + '(?![\\w\\-/])', 'g'))];
      if (all.length) {
        const m = all[all.length - 1];
        result.count = toNumber(m[1]);
        body = body.slice(0, m.index) + ' ' + body.slice(m.index + m[0].length);
      } else {
        const m = body.match(new RegExp('(?:^|\\s)' + NUM + '\\s*=\\s*$', 'm'));
        if (m) {
          result.count = toNumber(m[1]);
          body = body.slice(0, m.index) + ' ' + body.slice(m.index + m[0].length);
        }
      }
    }

    // 3) Count with a unit (e.g. "12 حبة", "5 pcs", "×4")
    if (result.count == null) {
      const m = body.match(new RegExp('(?:^|\\s)' + NUM + '\\s*(?:' + UNITS + ')(?=$|[\\s,،.])', 'i')) ||
        body.match(new RegExp('(?:^|\\s)[x×*]\\s*' + NUM + '(?=$|\\s)', 'i'));
      if (m) {
        result.count = toNumber(m[1]);
        body = body.slice(0, m.index) + ' ' + body.slice(m.index + m[0].length);
      }
    }

    // 4) Code without label: best scoring token
    let tokens = body.split(/\s+/).map((t) => t.replace(TOKEN_TRIM, '')).filter(Boolean);
    if (!result.code) {
      let best = -1, bestScore = 0;
      tokens.forEach((t, i) => {
        const s = codeScore(t);
        if (s > bestScore) { best = i; bestScore = s; }
      });
      if (best >= 0) {
        result.code = tokens[best];
        tokens.splice(best, 1);
      }
    } else {
      const i = tokens.indexOf(result.code);
      if (i >= 0) tokens.splice(i, 1);
    }

    // 5) Remaining plain numbers: count and/or numeric code
    const isNum = (t) => /^-?\d+(?:[.,]\d+)?$/.test(t);
    const numIdx = tokens.map((t, i) => (isNum(t) ? i : -1)).filter((i) => i >= 0);
    const hasWords = tokens.some((t) => !isNum(t) && /[\p{L}]/u.test(t));

    if (numIdx.length) {
      if (result.count == null && !result.code && numIdx.length >= 2) {
        // two numbers: the long one at an edge is the code, the other is the count
        const first = numIdx[0], last = numIdx[numIdx.length - 1];
        const longFirst = tokens[first].replace(/\D/g, '').length >= 4;
        const codeI = longFirst ? first : last;
        const countI = codeI === first ? last : first;
        result.code = tokens[codeI];
        result.count = toNumber(tokens[countI]);
        tokens = tokens.filter((_, i) => i !== codeI && i !== countI);
      } else if (result.count == null) {
        const last = numIdx[numIdx.length - 1];
        const t = tokens[last];
        const digits = t.replace(/\D/g, '').length;
        if (!result.code && digits >= 5 && hasWords) {
          result.code = t; // long number + words, no count: treat as code
        } else if (digits <= 7) {
          result.count = toNumber(t);
        } else if (!result.code) {
          result.code = t;
        }
        tokens.splice(last, 1);
      } else if (!result.code) {
        const first = numIdx[0];
        if (tokens[first].replace(/\D/g, '').length >= 3) {
          result.code = tokens[first];
          tokens.splice(first, 1);
        }
      }
    }

    // 6) Name: labelled name or what is left
    const leftover = cleanName(stripLabel(tokens.join(' ')));
    result.name = nameFromLabel || leftover;
    if (nameFromLabel && leftover && !result.code && codeScore(leftover) > 0) result.code = leftover;

    if (opts.upperCode && result.code) result.code = result.code.toUpperCase();
    return result;
  }

  const api = { parseMessage, normalizeText, codeScore };
  root.WINV = root.WINV || {};
  root.WINV.parser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
