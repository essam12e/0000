/*
 * Excel engine (ExcelJS): detects the header row and the key columns,
 * then writes the inventory entries into a fresh copy of the ORIGINAL file.
 * The stored original bytes are never modified.
 */
(function (root) {
  'use strict';

  const FIELDS = ['code', 'name', 'count', 'image', 'serial'];
  const FIELD_LABELS = { code: 'رقم الصنف', name: 'اسم الصنف', count: 'الجرد الفعلي', image: 'الصورة', serial: 'التسلسل' };

  const SYNONYMS = {
    code: ['رقم الصنف', 'كود الصنف', 'رمز الصنف', 'رقم القطعه', 'رقم الماده', 'كود الماده', 'الكود', 'كود', 'الرمز', 'رمز', 'الباركود', 'باركود', 'رقم المنتج', 'item code', 'item no', 'item number', 'part no', 'part number', 'sku', 'code', 'barcode', 'ref'],
    name: ['اسم الصنف', 'اسم الماده', 'اسم المنتج', 'الصنف', 'الوصف', 'البيان', 'وصف الصنف', 'الاسم', 'اسم', 'item name', 'item description', 'description', 'product', 'name', 'item'],
    count: ['الجرد الفعلي', 'الكميه الفعليه', 'العدد الفعلي', 'الرصيد الفعلي', 'الفعلي', 'الجرد', 'الكميه', 'العدد', 'الموجود', 'actual count', 'physical count', 'actual qty', 'actual', 'physical', 'counted', 'qty', 'quantity', 'count', 'stock'],
    image: ['الصوره', 'صوره', 'صور', 'الصور', 'image', 'photo', 'picture', 'pic', 'img'],
    serial: ['م', 'مسلسل', 'تسلسل', 'التسلسل', 'الرقم التسلسلي', 'ت', 'no', 'no.', '#', 's/n', 'sn', 'serial']
  };

  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[ً-ٰٟـ]/g, '') // diacritics + tatweel
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[​-‏‪-‮⁦-⁩ ]/g, ' ')
      .replace(/[_:*()\[\]]/g, ' ')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function cellText(cell) {
    const v = cell && cell.value;
    if (v == null) return '';
    if (typeof v === 'object') {
      if (v.richText) return v.richText.map((r) => r.text).join('');
      if (v.text != null) return String(v.text);
      if (v.result != null) return String(v.result);
      if (v instanceof Date) return v.toISOString();
      return '';
    }
    return String(v);
  }

  function hasValue(cell) {
    const v = cell && cell.value;
    if (v == null) return false;
    if (typeof v === 'string') return v.trim() !== '';
    if (typeof v === 'object' && v.formula && (v.result == null || v.result === '')) return false;
    return cellText(cell).trim() !== '';
  }

  function headerScore(text, field) {
    const t = norm(text);
    if (!t || t.length > 40) return 0;
    let best = 0;
    SYNONYMS[field].forEach((syn, i) => {
      const s = norm(syn);
      const rank = 1 - i / 100; // earlier synonym = more specific
      if (t === s) best = Math.max(best, 100 * rank);
      else if (s.length >= 3 && (t.startsWith(s + ' ') || t.endsWith(' ' + s) || t.includes(' ' + s + ' '))) best = Math.max(best, 60 * rank);
      else if (s.length >= 4 && t.includes(s)) best = Math.max(best, 40 * rank);
    });
    return best;
  }

  /** Detect header row + columns for one worksheet. */
  function detectInSheet(ws) {
    const maxRow = Math.min(ws.rowCount || 0, 40);
    const maxCol = Math.min(Math.max(ws.columnCount || 0, 1), 80);
    let best = null;
    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      const scores = [];
      for (let c = 1; c <= maxCol; c++) {
        const txt = cellText(row.getCell(c));
        if (!txt) continue;
        FIELDS.forEach((f) => {
          const s = headerScore(txt, f);
          if (s > 0) scores.push({ f, c, s });
        });
      }
      // greedy unique assignment, best score first
      scores.sort((a, b) => b.s - a.s);
      const map = {}, used = new Set();
      let total = 0;
      for (const { f, c, s } of scores) {
        if (map[f] || used.has(c)) continue;
        map[f] = c; used.add(c); total += s;
      }
      const keyHits = ['code', 'name', 'count', 'image'].filter((f) => map[f]).length;
      if (keyHits >= 2 && (!best || total > best.total)) best = { headerRow: r, map, total };
    }
    return best;
  }

  function detectLayout(wb) {
    let best = null;
    wb.worksheets.forEach((ws) => {
      if (ws.state && ws.state !== 'visible') return;
      const d = detectInSheet(ws);
      if (d && (!best || d.total > best.total)) best = Object.assign({ sheetName: ws.name }, d);
    });
    if (!best) {
      const ws = wb.worksheets.find((w) => !w.state || w.state === 'visible') || wb.worksheets[0];
      best = { sheetName: ws ? ws.name : '', headerRow: 1, map: {}, total: 0 };
    }
    FIELDS.forEach((f) => { if (best.map[f] == null) best.map[f] = 0; });
    delete best.total;
    return best;
  }

  function sheetInfo(wb) {
    return wb.worksheets.map((ws) => {
      const headers = [];
      return { name: ws.name, columnCount: Math.max(ws.columnCount || 0, 1), rowCount: ws.rowCount || 0, state: ws.state, headers };
    });
  }

  function headersOf(ws, headerRow) {
    const out = [];
    const maxCol = Math.min(Math.max(ws.columnCount || 0, 1), 120);
    const row = ws.getRow(headerRow || 1);
    for (let c = 1; c <= maxCol; c++) out.push({ col: c, letter: colLetter(c), text: cellText(row.getCell(c)).trim() });
    return out;
  }

  function colLetter(n) {
    let s = '';
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  // ---- geometry (Excel units -> pixels at 96 DPI) ----
  const EMU_PER_PX = 9525;
  function colWidthPx(ws, c) {
    const col = ws.getColumn(c);
    const w = (col && col.width) || (ws.properties && ws.properties.defaultColWidth) || 9.140625;
    return Math.max(1, Math.trunc(w * 7 + 0.5));
  }
  function rowHeightPx(ws, r) {
    const row = ws.getRow(r);
    const h = (row && row.height) || (ws.properties && ws.properties.defaultRowHeight) || 15;
    return Math.round(h * 96 / 72);
  }
  function mergeRangeAt(ws, r, c) {
    const merges = ws._merges || {};
    for (const key of Object.keys(merges)) {
      const m = merges[key].model || merges[key];
      if (r >= m.top && r <= m.bottom && c >= m.left && c <= m.right) return m;
    }
    return null;
  }

  /** Rows (1-based) that already hold data under the header. */
  /** a real typed value (formulas, zeros of formulas and blanks of a template don't count) */
  function hasData(cell) {
    const v = cell && cell.value;
    if (v == null) return false;
    if (cell.isMerged) return false; // a merged title ("أعمال اليوم ...") is not an item
    if (typeof v === 'object' && (v.formula || v.sharedFormula)) return false;
    return cellText(cell).trim() !== '';
  }

  /**
   * Last row that really holds an item: judged on the item-code and item-name
   * columns only, so a pre-numbered template (serials, borders, formulas,
   * zeros in the count column) is treated as empty.
   */
  function lastUsedRow(ws, layout) {
    let cols = ['code', 'name'].map((f) => layout.map[f]).filter(Boolean);
    if (!cols.length) cols = ['count'].map((f) => layout.map[f]).filter(Boolean);
    const imgCol = layout.map.image;
    let last = layout.headerRow;
    const maxR = ws.rowCount || layout.headerRow;
    for (let r = maxR; r > layout.headerRow; r--) {
      const row = ws.getRow(r);
      if (cols.some((c) => hasData(row.getCell(c)))) { last = r; break; }
    }
    if (imgCol) {
      ws.getImages().forEach((img) => {
        const tl = img.range && img.range.tl;
        if (!tl) return;
        const r = Math.floor(tl.nativeRow != null ? tl.nativeRow : tl.row) + 1;
        const c = Math.floor(tl.nativeCol != null ? tl.nativeCol : tl.col) + 1;
        if (c === imgCol && r > last) last = r;
      });
    }
    return last;
  }

  /** a section/title row: its item columns are part of a horizontal merge */
  function isSectionRow(ws, r, layout) {
    const cols = ['code', 'name', 'count'].map((f) => layout.map[f]).filter(Boolean);
    return cols.some((c) => {
      const m = mergeRangeAt(ws, r, c);
      return m && m.right > m.left;
    });
  }
  /** row free for a new item: not a title row and no item written in it */
  function isFreeRow(ws, r, layout) {
    if (isSectionRow(ws, r, layout)) return false;
    const row = ws.findRow(r); // read only: don't create rows
    if (!row) return true;
    return !['code', 'name'].map((f) => layout.map[f]).filter(Boolean).some((c) => hasData(row.getCell(c)));
  }
  function nextFreeRow(ws, r, layout) {
    const guard = r + 100000;
    while (r < guard && !isFreeRow(ws, r, layout)) r++;
    return r;
  }

  /** first row new items are written to (auto, or the user's choice) */
  function firstFreeRow(ws, layout) {
    const from = layout.startRow && layout.startRow > layout.headerRow ? layout.startRow : lastUsedRow(ws, layout) + 1;
    return nextFreeRow(ws, from, layout);
  }

  /** bold + centered, keeping the cell's own font family/size/color */
  function emphasize(cell) {
    cell.style = cloneStyle(cell.style); // cells can share one style object: detach first
    const font = Object.assign({}, cell.font || {}, { bold: true });
    const alignment = Object.assign({}, cell.alignment || {}, { horizontal: 'center', vertical: 'middle', wrapText: true });
    cell.font = font;
    cell.alignment = alignment;
  }
  function hasOwnStyle(cell) {
    const st = cell.style || {};
    return !!((st.border && Object.keys(st.border).length) || (st.fill && st.fill.type && st.fill.pattern !== 'none') || st.numFmt);
  }

  function cloneStyle(style) {
    return style ? JSON.parse(JSON.stringify(style)) : {};
  }

  // strict key: digits normalized, spaces/invisible chars removed, upper case
  function normCode(s) {
    const t = root.WINV && root.WINV.parser ? root.WINV.parser.normalizeText(s) : String(s == null ? '' : s);
    return t.replace(/[\s​-‏ '"]/g, '').toUpperCase();
  }
  // loose key: also ignores separators (22907-1 == 22907/1 == 229071)
  function looseCode(s) {
    return normCode(s).replace(/[-_/\\.#,،:]/g, '');
  }

  /** Map item code -> row number for the data under the header. */
  function buildCodeIndex(ws, layout) {
    const strict = new Map(), loose = new Map();
    const col = layout.map && layout.map.code;
    if (!ws || !col) return { strict, loose, size: 0, find: () => null };
    const last = ws.rowCount || layout.headerRow;
    for (let r = layout.headerRow + 1; r <= last; r++) {
      const raw = cellText(ws.getRow(r).getCell(col));
      if (!raw) continue;
      const k = normCode(raw);
      if (!k) continue;
      if (!strict.has(k)) strict.set(k, r);
      const l = looseCode(raw);
      if (l) loose.set(l, loose.has(l) && loose.get(l) !== r ? -1 : r); // -1 = ambiguous
    }
    const find = (code) => {
      const k = normCode(code);
      if (!k) return null;
      if (strict.has(k)) return strict.get(k);
      const l = looseCode(code);
      const r = l ? loose.get(l) : undefined;
      return r && r > 0 ? r : null;
    };
    return { strict, loose, size: strict.size, find };
  }

  /** remove pictures already anchored on a given cell (they get replaced) */
  function removeImagesAt(ws, r, c) {
    if (!Array.isArray(ws._media)) return;
    ws._media = ws._media.filter((m) => {
      if (m.type !== 'image' || !m.range || !m.range.tl) return true;
      const tl = m.range.tl;
      const mr = Math.floor(tl.nativeRow != null ? tl.nativeRow : tl.row) + 1;
      const mc = Math.floor(tl.nativeCol != null ? tl.nativeCol : tl.col) + 1;
      return !(mr === r && mc === c);
    });
  }

  function dataUrlInfo(dataUrl) {
    const m = /^data:image\/(png|jpe?g|gif);base64,/i.exec(dataUrl || '');
    if (!m) return null;
    return { extension: m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase(), base64: dataUrl };
  }

  /**
   * Build the output workbook.
   * @param {ArrayBuffer} originalBytes
   * @param {object} layout {sheetName, headerRow, map}
   * @param {Array} entries [{code,name,count,image,imgW,imgH}]
   * @param {object} opts {updateExisting:boolean, imageRowHeightPt:number}
   * @returns {Promise<ArrayBuffer>}
   */
  async function buildWorkbook(originalBytes, layout, entries, opts) {
    opts = opts || {};
    const ExcelJS = root.ExcelJS;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(originalBytes);
    const ws = wb.getWorksheet(layout.sheetName) || wb.worksheets[0];
    const map = layout.map || {};
    const maxCol = Math.max(ws.columnCount || 1, ...FIELDS.map((f) => map[f] || 0));

    // Template row for styles: first data row if it exists, else header row.
    const used = lastUsedRow(ws, layout);
    const templateRowNo = used > layout.headerRow ? used : layout.headerRow + 1;
    const tplRow = ws.getRow(templateRowNo);
    const tplStyles = [];
    for (let c = 1; c <= maxCol; c++) tplStyles[c] = cloneStyle(tplRow.getCell(c).style);
    const tplHeight = tplRow.height;

    // Existing codes: the entry is written into the row of its item
    const index = opts.updateExisting ? buildCodeIndex(ws, layout) : null;

    // Serial continuation
    let serial = 0;
    if (map.serial) {
      for (let r = used; r > layout.headerRow; r--) {
        const n = Number(cellText(ws.getRow(r).getCell(map.serial)));
        if (Number.isFinite(n) && n > 0) { serial = n; break; }
      }
    }

    const minImgHeightPt = opts.imageRowHeightPt || 80;
    let next = firstFreeRow(ws, layout);
    const report = { appended: 0, updated: 0, images: 0, firstNewRow: null, rows: [] };

    for (const e of entries) {
      let r, isNew = true;
      const found = index ? index.find(e.code) : null;
      if (found) { r = found; isNew = false; }
      else {
        next = nextFreeRow(ws, next, layout); // skip day/section title rows
        r = next++;
        if (report.firstNewRow == null) report.firstNewRow = r;
      }
      report.rows.push(r);

      const row = ws.getRow(r);
      if (isNew) {
        for (let c = 1; c <= maxCol; c++) {
          const cell = row.getCell(c);
          if ((!cell.isMerged || cell.master === cell) && !hasOwnStyle(cell)) cell.style = cloneStyle(tplStyles[c]);
        }
        if (tplHeight && !row.height) row.height = tplHeight;
        if (map.serial && !hasValue(row.getCell(map.serial))) { row.getCell(map.serial).value = ++serial; emphasize(row.getCell(map.serial)); }
        if (map.code && e.code) { row.getCell(map.code).value = String(e.code); emphasize(row.getCell(map.code)); }
        if (map.name && e.name) { row.getCell(map.name).value = String(e.name); emphasize(row.getCell(map.name)); }
        report.appended++;
      } else {
        if (map.name && e.name && !hasData(row.getCell(map.name))) { row.getCell(map.name).value = String(e.name); emphasize(row.getCell(map.name)); }
        report.updated++;
      }
      if (map.count && e.count !== '' && e.count != null) {
        const n = Number(e.count);
        row.getCell(map.count).value = Number.isFinite(n) ? n : String(e.count);
        emphasize(row.getCell(map.count));
      }

      // Image fitted inside its cell (or merged block), aspect ratio kept, centered.
      const info = dataUrlInfo(e.image);
      if (map.image && info) {
        const curPt = row.height || (ws.properties && ws.properties.defaultRowHeight) || 15;
        if (curPt < minImgHeightPt) row.height = minImgHeightPt;
        if (!isNew) removeImagesAt(ws, r, map.image);
        const merge = mergeRangeAt(ws, r, map.image);
        const c0 = merge ? merge.left : map.image, c1 = merge ? merge.right : map.image;
        const r0 = merge ? merge.top : r, r1 = merge ? merge.bottom : r;
        let boxW = 0, boxH = 0;
        for (let c = c0; c <= c1; c++) boxW += colWidthPx(ws, c);
        for (let rr = r0; rr <= r1; rr++) boxH += rowHeightPx(ws, rr);
        const pad = 4;
        const iw = e.imgW || 100, ih = e.imgH || 100;
        const scale = Math.min((boxW - pad * 2) / iw, (boxH - pad * 2) / ih);
        const w = Math.max(1, Math.floor(iw * scale));
        const h = Math.max(1, Math.floor(ih * scale));
        let offX = Math.floor((boxW - w) / 2), offY = Math.floor((boxH - h) / 2);
        // walk offsets into the right starting column/row
        let col = c0, rowNo = r0;
        while (col < c1 && offX >= colWidthPx(ws, col)) { offX -= colWidthPx(ws, col); col++; }
        while (rowNo < r1 && offY >= rowHeightPx(ws, rowNo)) { offY -= rowHeightPx(ws, rowNo); rowNo++; }
        const id = wb.addImage({ base64: info.base64, extension: info.extension });
        ws.addImage(id, {
          tl: { nativeCol: col - 1, nativeColOff: offX * EMU_PER_PX, nativeRow: rowNo - 1, nativeRowOff: offY * EMU_PER_PX },
          ext: { width: w, height: h },
          editAs: 'oneCell'
        });
        report.images++;
      }
      row.commit && row.commit();
    }

    const buf = await wb.xlsx.writeBuffer();
    return { buffer: buf, report };
  }

  root.WINV = root.WINV || {};
  root.WINV.excel = { FIELDS, FIELD_LABELS, detectLayout, detectInSheet, buildCodeIndex, firstFreeRow, headersOf, sheetInfo, buildWorkbook, colLetter, cellText, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.WINV.excel;
})(typeof globalThis !== 'undefined' ? globalThis : this);
