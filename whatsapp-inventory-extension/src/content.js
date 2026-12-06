/*
 * Controller: in-page panel on WhatsApp Web, capture of selected messages,
 * auto-save, Excel download.
 */
(function () {
  'use strict';
  if (window.__winvLoaded) return;
  window.__winvLoaded = true;

  const { parser, excel, store, wa, PANEL_CSS, PAGE_CSS } = window.WINV;
  const ext = window.chrome || window.browser;

  // ---------------- state ----------------
  const S = {
    settings: null,
    file: null,        // stored record (meta + b64)
    wb: null,          // ExcelJS workbook of the original (for headers)
    entries: [],       // [{id,msgId,code,name,count,imgW,imgH,lowRes,text,sender,time,chat,addedAt,status}]
    images: {},        // id -> dataURL (memory cache)
    known: new Set(),  // msgIds already captured (or in progress)
    dismissed: new Set(), // deleted by the user while still selected in WhatsApp
    queue: [],
    busy: false,
    savedAt: null,
    saveError: null,
    newIds: new Set(),
    mapOpen: null      // null = auto (open while a key column is missing)
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = (d) => d.toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' م.ب' : Math.max(1, Math.round(n / 1024)) + ' ك.ب';

  const ICON = {
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 20h16"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0-5 5m5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
  };

  // ---------------- DOM ----------------
  const host = document.createElement('div');
  host.id = 'winv-root';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${PANEL_CSS}</style>
  <div class="winv">
    <button class="fab" id="fab" title="جرد واتساب">${ICON.box}<span class="badge" id="fabBadge" hidden>0</span></button>
    <section class="panel" id="panel" hidden aria-label="جرد واتساب">
      <header class="hdr">
        <div class="logo">${ICON.box}</div>
        <div class="ttl"><h1>جرد واتساب</h1><div class="status"><i class="dot" id="dot"></i><span id="statusTxt">جارٍ التعرف على واتساب…</span></div></div>
        <button class="iconbtn" id="btnOpts" title="الخيارات">${ICON.gear}</button>
        <button class="iconbtn" id="btnClose" title="إخفاء">${ICON.close}</button>
      </header>
      <div class="body">
        <div id="fileBox"></div>
        <div class="card" id="optsBox" hidden></div>
        <div class="card toggle">
          <div class="txt"><b>إضافة تلقائية عند التحديد</b><span>حدّد الرسائل في واتساب (تحديد الرسائل) وتنضاف فورًا بالترتيب</span></div>
          <label class="switch"><input type="checkbox" id="capture"><i></i></label>
        </div>
        <div>
          <div class="sec-title"><span>الأصناف المضافة <b id="countTitle">0</b></span><span id="queueTxt"></span></div>
          <div class="search" id="searchBox">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input id="q" type="search" placeholder="ابحث برقم الصنف أو الاسم أو نص الرسالة…" autocomplete="off" spellcheck="false">
            <span id="qCount"></span>
          </div>
          <div class="list" id="list"></div>
        </div>
      </div>
      <footer class="ftr">
        <div class="stats">
          <div class="stat"><b id="stItems">0</b><span>صنف</span></div>
          <div class="stat"><b id="stImgs">0</b><span>صورة</span></div>
          <div class="stat"><b id="stSum">0</b><span>مجموع الجرد</span></div>
        </div>
        <div class="saved" id="saved">—</div>
        <button class="btn primary" id="btnDownload">${ICON.dl}<span>تنزيل ملف الإكسل</span></button>
        <div class="row3">
          <button class="btn" id="btnAddSel" title="إضافة الرسائل المحددة حاليًا">${ICON.plus}<span>إضافة المحدد</span></button>
          <button class="btn" id="btnOriginal" title="تنزيل الملف الأصلي كما رفعته بدون أي تعديل">الملف الأصلي</button>
          <button class="btn danger" id="btnClear">مسح الكل</button>
        </div>
      </footer>
    </section>
    <button class="hover-add" id="hoverAdd" hidden>${ICON.plus}<span>جرد</span></button>
    <div class="lb" id="lb" hidden role="dialog" aria-modal="true" aria-label="معاينة الصنف">
      <div class="lb-box">
        <div class="lb-stage" id="lbStage">
          <img id="lbImg" alt="">
          <div class="lb-noimg" id="lbNoImg">بدون صورة</div>
          <div class="lb-zoom">
            <button class="iconbtn" id="lbZoomIn" title="تكبير (+)">＋</button>
            <span id="lbZoomTxt">100%</span>
            <button class="iconbtn" id="lbZoomOut" title="تصغير (−)">－</button>
            <button class="iconbtn" id="lbRotate" title="تدوير العرض">⟳</button>
          </div>
        </div>
        <aside class="lb-side">
          <div class="lb-head">
            <span class="idx" id="lbIdx">1</span>
            <b id="lbPos">1 / 1</b>
            <button class="iconbtn" id="lbClose" title="إغلاق (Esc)">${ICON.close}</button>
          </div>
          <label class="lb-f"><span>رقم الصنف</span><input id="lbCode" data-k="code" class="code" spellcheck="false"></label>
          <label class="lb-f"><span>اسم الصنف</span><input id="lbName" data-k="name" spellcheck="false"></label>
          <label class="lb-f"><span>الجرد الفعلي</span><input id="lbCount" data-k="count" class="cnt" inputmode="decimal"></label>
          <div id="lbMatch" class="mrow"></div>
          <div class="lb-msg"><span>نص الرسالة</span><p id="lbText"></p><small id="lbMeta"></small></div>
          <div class="lb-nav">
            <button class="btn" id="lbPrev">→ السابق</button>
            <button class="btn primary" id="lbNext">التالي ←</button>
          </div>
          <p class="lb-hint">Enter: التالي · الأسهم: تنقّل · Esc: إغلاق · اضغط الصورة للتكبير</p>
        </aside>
      </div>
    </div>
    <div class="toast" id="toast" hidden></div>
    <input type="file" id="fileInput" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
  </div>`;
  const $ = (id) => shadow.getElementById(id);

  function mount() {
    if (!document.body) return setTimeout(mount, 100);
    document.body.appendChild(host);
    const st = document.createElement('style');
    st.id = 'winv-page-style';
    st.textContent = PAGE_CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  // ---------------- toast ----------------
  let toastT;
  function toast(msg, isErr) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, isErr ? 5000 : 2600);
  }

  // ---------------- persistence ----------------
  let saveT;
  function scheduleSave() {
    clearTimeout(saveT);
    saveT = setTimeout(saveNow, 150);
  }
  async function saveNow() {
    clearTimeout(saveT);
    try {
      await store.saveEntries(S.entries.filter((e) => e.status !== 'loading'));
      S.savedAt = new Date(); S.saveError = null;
    } catch (e) {
      S.saveError = e.message || String(e);
    }
    renderSaved();
  }

  // ---------------- file handling ----------------
  async function loadWorkbook(bytes) {
    const wb = new window.ExcelJS.Workbook();
    await wb.xlsx.load(bytes);
    return wb;
  }

  async function handleFile(file) {
    if (!file) return;
    if (!/\.(xlsx|xlsm)$/i.test(file.name)) { toast('الملف لازم يكون بصيغة ‎.xlsx', true); return; }
    try {
      const bytes = await file.arrayBuffer();
      const wb = await loadWorkbook(bytes);
      const layout = excel.detectLayout(wb);
      S.wb = wb; S.codeIndex = null;
      S.file = await store.saveFile({ name: file.name, size: file.size, type: file.type, uploadedAt: Date.now(), layout }, bytes);
      const miss = ['code', 'name', 'count', 'image'].filter((f) => !layout.map[f]).map((f) => excel.FIELD_LABELS[f]);
      toast(miss.length ? 'تم رفع الملف — حدّد يدويًا: ' + miss.join('، ') : 'تم رفع الملف وتعرّفت على الأعمدة ✓', miss.length > 0);
      renderFile();
    } catch (e) {
      console.error('[winv]', e);
      toast('تعذّر قراءة الملف: ' + (e.message || e), true);
    }
  }

  function matchHtml(e) {
    if (e.status === 'loading' || !S.file || !S.codeIndex) return '';
    if (!S.settings.updateExisting) return '<span class="match new">صف جديد</span>';
    if (!e.code) return '<span class="match new">بدون رقم صنف — صف جديد</span>';
    const r = S.codeIndex.find(e.code);
    return r ? `<span class="match ok">✓ موجود في الملف — صف ${r}</span>` : '<span class="match new">صف جديد</span>';
  }

  async function ensureWb() {
    if (S.wb || !S.file) return S.wb;
    S.wb = await loadWorkbook(store.fileBytes(S.file));
    return S.wb;
  }

  async function updateLayout(patch) {
    const layout = Object.assign({}, S.file.layout, patch);
    layout.map = Object.assign({}, S.file.layout.map, patch.map || {});
    S.file.layout = layout;
    const meta = Object.assign({}, S.file); delete meta.b64;
    S.file = await store.saveFile(meta, null);
    renderFile();
  }

  // ---------------- capture ----------------
  function enqueue(msgEls, manual) {
    if (!S.file && !manual) { /* still capture: the file can be uploaded later */ }
    const fresh = msgEls.filter((el) => {
      const id = el.getAttribute('data-id');
      return id && !S.known.has(id);
    });
    if (!fresh.length) return 0;
    // DOM order == chat order
    fresh.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    fresh.forEach((el) => {
      const msgId = el.getAttribute('data-id');
      S.known.add(msgId);
      const entry = { id: uid(), msgId, code: '', name: '', count: null, status: 'loading', addedAt: Date.now() };
      S.entries.push(entry);
      S.queue.push({ entry, el });
    });
    renderList();
    pump();
    return fresh.length;
  }

  async function pump() {
    if (S.busy) return;
    S.busy = true;
    try {
      while (S.queue.length) {
        $('queueTxt').textContent = 'جارٍ المعالجة… ' + S.queue.length;
        const { entry, el } = S.queue.shift();
        try {
          const data = await wa.extract(el);
          const p = parser.parseMessage(data.text, { upperCode: S.settings.upperCode });
          Object.assign(entry, { code: p.code, name: p.name, count: p.count, text: data.text, sender: data.sender, time: data.time, chat: data.chat, lowRes: !!data.lowRes });
          if (data.image) {
            entry.imgW = data.image.w; entry.imgH = data.image.h;
            S.images[entry.id] = data.image.dataUrl;
            await store.saveImage(entry.id, data.image.dataUrl);
          }
        } catch (e) {
          console.error('[winv] extract failed', e);
          entry.text = entry.text || '';
        }
        entry.status = 'ok';
        S.newIds.add(entry.id);
        markAdded();
        await saveNow();
        renderList();
      }
    } finally {
      S.busy = false;
      $('queueTxt').textContent = '';
    }
  }

  // ---- selection tracking ----
  // Layer 1: read WhatsApp's checkboxes (wa.selectedMessages).
  // Layer 2: WhatsApp's selection counter ("٢ محددتان"): when it goes up, the
  //          message the user just clicked (or opened the menu on) was selected.
  const T = { count: 0, clickMsg: null, clickAt: 0, menuMsg: null, menuAt: 0, picks: [] };

  function trackPointer(ev) {
    if (host.contains(ev.target)) return;
    const pane = wa.mainPane();
    if (!pane || !pane.contains(ev.target)) return;
    const msg = wa.messageFromNode(ev.target);
    if (!msg) return;
    if (wa.inSelectMode()) { T.clickMsg = msg; T.clickAt = Date.now(); }
    else { T.menuMsg = msg; T.menuAt = Date.now(); }
  }

  function selectionDelta() {
    const n = wa.selectionCount();
    const prev = T.count;
    if (n == null) { T.count = 0; T.picks = []; return []; }
    T.count = n;
    if (n <= prev) {
      if (n < prev && T.clickMsg) T.picks = T.picks.filter((m) => m !== T.clickMsg);
      return [];
    }
    let msg = null;
    if (prev === 0 && T.menuMsg && Date.now() - T.menuAt < 60000) msg = T.menuMsg;   // entered via "إعادة توجيه"
    if (T.clickMsg && Date.now() - T.clickAt < 4000) msg = T.clickMsg;               // clicked a row in select mode
    T.clickMsg = null;
    if (prev === 0) T.menuMsg = null;
    if (!msg || !msg.isConnected) return [];
    if (!T.picks.includes(msg)) T.picks.push(msg);
    return [msg];
  }

  function scanSelection() {
    if (!S.settings) return;
    const delta = selectionDelta();
    if (!S.settings.capture) return;
    const read = wa.selectedMessages();
    const ids = new Set(read.map((el) => el.getAttribute('data-id')));
    S.dismissed.forEach((id) => { if (!ids.has(id) && !delta.some((m) => m.getAttribute('data-id') === id)) S.dismissed.delete(id); });
    const all = read.concat(delta.filter((m) => !ids.has(m.getAttribute('data-id'))));
    const sel = all.filter((el) => !S.dismissed.has(el.getAttribute('data-id')));
    if (sel.length) {
      const n = enqueue(sel, false);
      if (n) toast(n === 1 ? 'تمت إضافة رسالة للجرد ✓' : `تمت إضافة ${n} رسائل للجرد ✓`);
    }
  }

  function currentSelection() {
    const read = wa.selectedMessages();
    const ids = new Set(read.map((el) => el.getAttribute('data-id')));
    return read.concat(T.picks.filter((m) => m.isConnected && !ids.has(m.getAttribute('data-id'))));
  }

  // number badge on messages that are already in the inventory
  let markT;
  function markAdded() {
    clearTimeout(markT);
    markT = setTimeout(() => {
      const pos = new Map();
      S.entries.forEach((e, i) => pos.set(e.msgId, i + 1));
      wa.allMessages().forEach((el) => {
        const n = pos.get(el.getAttribute('data-id'));
        if (n) { if (el.getAttribute('data-winv-added') !== String(n)) el.setAttribute('data-winv-added', String(n)); }
        else if (el.hasAttribute('data-winv-added')) el.removeAttribute('data-winv-added');
      });
    }, 60);
  }

  // hover "+ جرد" button for one-click add without select mode
  let hoverMsg = null;
  function onHover(ev) {
    const btn = $('hoverAdd');
    const msg = wa.mainPane() && wa.mainPane().contains(ev.target) ? wa.messageFromNode(ev.target) : null;
    if (!msg) { if (ev.target !== host) { btn.hidden = true; hoverMsg = null; } return; }
    if (msg === hoverMsg) return;
    // WhatsApp select mode is active: selection already adds, keep the checkboxes free
    if (wa.inSelectMode()) { btn.hidden = true; hoverMsg = null; return; }
    hoverMsg = msg;
    const bubble = msg.querySelector('.message-in, .message-out, [data-testid="msg-container"]') || msg;
    const r = bubble.getBoundingClientRect();
    const added = S.known.has(msg.getAttribute('data-id'));
    btn.classList.toggle('done', added);
    btn.querySelector('span').textContent = added ? 'مضاف' : 'جرد';
    btn.hidden = false;
    const bw = btn.offsetWidth || 64;
    // outside the bubble, on the side facing the middle of the chat
    // (never over WhatsApp's menu arrow or the selection checkbox)
    const pane = wa.mainPane().getBoundingClientRect();
    const towardsLeft = (r.left + r.right) / 2 > (pane.left + pane.right) / 2;
    let left = towardsLeft ? r.left - bw - 8 : r.right + 8;
    left = Math.max(8, Math.min(window.innerWidth - bw - 8, left));
    btn.style.left = left + 'px';
    btn.style.top = Math.max(8, r.top + Math.min(r.height / 2 - 14, 40)) + 'px';
  }

  // ---------------- rendering ----------------
  function renderStatus() {
    const dot = $('dot'), txt = $('statusTxt');
    if (!wa.isReady()) { dot.className = 'dot wait'; txt.textContent = 'بانتظار تحميل واتساب ويب…'; return; }
    const chat = wa.chatTitle();
    if (!wa.mainPane()) { dot.className = 'dot wait'; txt.textContent = 'متصل بواتساب — افتح محادثة'; return; }
    dot.className = 'dot on';
    txt.textContent = 'متصل' + (chat ? ' — ' + chat : '');
  }

  function renderSaved() {
    const el = $('saved');
    if (S.saveError) { el.className = 'saved err'; el.textContent = '✕ فشل الحفظ: ' + S.saveError; return; }
    if (S.savedAt) { el.className = 'saved ok'; el.textContent = '✓ محفوظ تلقائيًا ' + fmtTime(S.savedAt); return; }
    el.className = 'saved'; el.textContent = 'الحفظ تلقائي';
  }

  async function renderFile() {
    const box = $('fileBox');
    if (!S.file) {
      box.innerHTML = `<div class="drop" id="drop" tabindex="0" role="button">${ICON.upload}<strong>ارفع ملف الإكسل</strong><span>اسحب الملف هنا أو اضغط للاختيار (‎.xlsx)</span></div>`;
      const d = shadow.getElementById('drop');
      d.onclick = () => $('fileInput').click();
      d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('fileInput').click(); } };
      d.ondragover = (e) => { e.preventDefault(); d.classList.add('over'); };
      d.ondragleave = () => d.classList.remove('over');
      d.ondrop = (e) => { e.preventDefault(); d.classList.remove('over'); handleFile(e.dataTransfer.files[0]); };
      renderFooter();
      return;
    }
    const L = S.file.layout;
    let wb;
    try { wb = await ensureWb(); } catch (e) { box.innerHTML = '<div class="empty">تعذّر فتح الملف المحفوظ</div>'; return; }
    const ws = wb.getWorksheet(L.sheetName) || wb.worksheets[0];
    S.autoStart = excel.firstFreeRow(ws, Object.assign({}, L, { startRow: 0 }));
    const key = ws.name + '|' + L.headerRow + '|' + L.map.code;
    if (!S.codeIndex || S.codeIndexKey !== key) {
      S.codeIndex = excel.buildCodeIndex(ws, L);
      S.codeIndexKey = key;
      renderList();
    }
    const headers = excel.headersOf(ws, L.headerRow);
    const opt = (sel) => '<option value="0">— غير محدد —</option>' + headers.map((h) =>
      `<option value="${h.col}" ${h.col === sel ? 'selected' : ''}>${h.letter}${h.text ? ' · ' + esc(h.text.slice(0, 28)) : ''}</option>`).join('');
    const sheets = wb.worksheets.map((w) => `<option ${w.name === ws.name ? 'selected' : ''}>${esc(w.name)}</option>`).join('');
    const fieldSel = (f, req) => `<label class="${req ? 'req' : ''}"><span>${excel.FIELD_LABELS[f]}</span><select data-field="${f}" class="${req && !L.map[f] ? 'miss' : ''}">${opt(L.map[f])}</select></label>`;
    box.innerHTML = `<div class="card">
      <div class="file">
        <div class="file-ic">XLSX</div>
        <div class="file-meta"><div class="file-name" title="${esc(S.file.name)}">${esc(S.file.name)}</div>
          <div class="file-sub">${fmtSize(S.file.size || 0)} · ورقة «${esc(ws.name)}» · العناوين في الصف ${L.headerRow}</div></div>
        <button class="btn" id="btnChange" style="height:32px">تغيير</button>
      </div>
      ${mapSummary(L, headers)}
      <div class="map" id="mapGrid" ${mapIsOpen(L) ? '' : 'hidden'}>
        ${fieldSel('code', true)}${fieldSel('name', true)}${fieldSel('count', true)}${fieldSel('image', true)}
        ${fieldSel('serial', false)}
        <label><span>صف العناوين</span><input type="number" min="1" max="200" id="hdrRow" value="${L.headerRow}"></label>
        <label><span>تبدأ الإضافة من الصف</span><input type="number" min="${L.headerRow + 1}" id="startRow" value="${L.startRow || ''}" placeholder="تلقائي: ${S.autoStart}"></label>
        ${wb.worksheets.length > 1 ? `<label class="full"><span>الورقة</span><select id="sheetSel">${sheets}</select></label>` : ''}
      </div></div>`;
    shadow.getElementById('btnChange').onclick = () => $('fileInput').click();
    shadow.getElementById('mapSum').onclick = () => { S.mapOpen = !mapIsOpen(L); renderFile(); };
    box.querySelectorAll('select[data-field]').forEach((s) => {
      s.onchange = () => updateLayout({ map: { [s.dataset.field]: Number(s.value) } });
    });
    shadow.getElementById('startRow').onchange = (e) => {
      const v = Number(e.target.value);
      updateLayout({ startRow: v > L.headerRow ? Math.floor(v) : 0 });
    };
    shadow.getElementById('hdrRow').onchange = (e) => {
      const v = Math.max(1, Math.min(200, Number(e.target.value) || 1));
      updateLayout({ headerRow: v });
    };
    const ss = shadow.getElementById('sheetSel');
    if (ss) ss.onchange = () => {
      const w = wb.getWorksheet(ss.value);
      const d = excel.detectInSheet(w);
      updateLayout(d ? { sheetName: w.name, headerRow: d.headerRow, map: Object.assign({ code: 0, name: 0, count: 0, image: 0, serial: 0 }, d.map) } : { sheetName: w.name });
    };
    renderFooter();
  }

  const missingKeys = (L) => ['code', 'name', 'count', 'image'].filter((f) => !L.map[f]);
  const mapIsOpen = (L) => (S.mapOpen == null ? missingKeys(L).length > 0 : S.mapOpen);
  function mapSummary(L, headers) {
    const miss = missingKeys(L);
    const chips = ['code', 'name', 'count', 'image'].filter((f) => L.map[f]).map((f) =>
      `<span class="chip">${excel.FIELD_LABELS[f]}: ${excel.colLetter(L.map[f])}</span>`).join('');
    const state = miss.length ? `<span class="warn">ناقص: ${miss.map((f) => excel.FIELD_LABELS[f]).join('، ')}</span>` : '<span class="ok">✓ الأعمدة مربوطة</span>';
    const start = L.startRow && L.startRow > L.headerRow ? L.startRow : S.autoStart;
    const startTxt = start ? `<span class="chip">تبدأ الإضافة من الصف ${start}</span>` : '';
    return `<button class="mapsum" id="mapSum" aria-expanded="${mapIsOpen(L)}">${state}<span class="chips">${startTxt}${chips}</span><span class="chev">${mapIsOpen(L) ? '▲' : '▼'}</span></button>`;
  }

  function renderOpts() {
    const b = $('optsBox');
    b.innerHTML = `<div class="opts">
      <div class="sec-title" style="margin:0"><b>الخيارات</b></div>
      <label class="opt"><span>تحويل حروف رقم الصنف إلى كبيرة (CAPITAL)</span><span class="switch" style="flex:none"><input type="checkbox" id="oUpper" ${S.settings.upperCode ? 'checked' : ''}><i></i></span></label>
      <label class="opt"><span>مطابقة رقم الصنف مع الملف: يعبّي الجرد الفعلي والصورة في صف الصنف نفسه (الأصناف غير الموجودة تنضاف في الآخر)</span><span class="switch" style="flex:none"><input type="checkbox" id="oUpdate" ${S.settings.updateExisting ? 'checked' : ''}><i></i></span></label>
      <label class="opt"><span>أقل ارتفاع لصف الصورة (نقطة)</span><input type="number" id="oRowH" min="30" max="400" value="${S.settings.imageRowHeightPt}"></label>
      <div class="opt"><span>تشخيص: إذا ما انضاف التحديد، حدّد رسالة ثم اضغط «نسخ التشخيص» وأرسله للمطوّر (بدون نصوص الرسائل)</span><button class="btn" id="oDiag" style="height:32px;flex:none">نسخ التشخيص</button></div>
    </div>`;
    const save = () => store.saveSettings(S.settings);
    shadow.getElementById('oUpper').onchange = (e) => { S.settings.upperCode = e.target.checked; save(); };
    shadow.getElementById('oUpdate').onchange = (e) => { S.settings.updateExisting = e.target.checked; save(); renderList(); };
    shadow.getElementById('oDiag').onclick = async () => {
      const txt = wa.diagnose();
      try { await navigator.clipboard.writeText(txt); toast('تم نسخ التشخيص ✓ الصقه في المحادثة'); }
      catch (_) { prompt('انسخ النص التالي:', txt); }
    };
    shadow.getElementById('oRowH').onchange = (e) => { S.settings.imageRowHeightPt = Math.max(30, Math.min(400, Number(e.target.value) || 80)); save(); };
  }

  function itemHtml(e, i) {
    const img = S.images[e.id];
    const thumb = e.status === 'loading' ? '…' : img ? `<img src="${img}" alt="">${e.lowRes ? '<span class="lr">دقة منخفضة</span>' : ''}` : 'بدون صورة';
    const cntEmpty = e.count === null || e.count === '' || e.count === undefined;
    return `<div class="item ${e.status === 'loading' ? 'loading' : ''} ${S.newIds.has(e.id) ? 'new' : ''}" data-id="${e.id}" title="${esc(e.text || '')}">
      <div class="idx">${i + 1}</div>
      <button class="thumb" data-a="view" title="تكبير الصورة وتعديل البيانات">${thumb}</button>
      <div class="fields">
        <input class="code" data-k="code" value="${esc(e.code)}" placeholder="رقم الصنف" spellcheck="false">
        <input class="cnt ${cntEmpty ? 'empty-v' : ''}" data-k="count" value="${cntEmpty ? '' : esc(e.count)}" placeholder="الجرد" inputmode="decimal">
        <input class="name" data-k="name" value="${esc(e.name)}" placeholder="اسم الصنف">
        <div class="mrow">${matchHtml(e)}</div>
      </div>
      <div class="acts">
        <button data-a="up" title="لأعلى">${ICON.up}</button>
        <button data-a="down" title="لأسفل">${ICON.down}</button>
        <button data-a="del" class="del" title="حذف">${ICON.trash}</button>
      </div></div>`;
  }

  // ---------------- search ----------------
  const qNorm = (v) => excel.norm(parser.normalizeText(v == null ? '' : String(v)));
  function matches(e, q) {
    if (!q) return true;
    const hay = qNorm([e.code, e.name, e.count, e.text, e.sender].join(' '));
    const hayLoose = hay.replace(/[-_/.\s#]/g, '');
    return q.split(' ').every((t) => hay.includes(t) || hayLoose.includes(t.replace(/[-_/.#]/g, '')));
  }
  function visibleEntries() {
    const q = qNorm($('q').value);
    return S.entries.map((e, i) => ({ e, i })).filter(({ e }) => matches(e, q));
  }

  // ---------------- lightbox ----------------
  const LB = { id: null, zoom: 1, rot: 0 };
  function openLb(id) {
    LB.id = id; LB.zoom = 1; LB.rot = 0;
    $('lb').hidden = false;
    fillLb();
    setTimeout(() => $('lbName').focus(), 30);
  }
  function closeLb() { $('lb').hidden = true; LB.id = null; renderList(); }
  function lbList() { return visibleEntries().filter(({ e }) => e.status !== 'loading'); }
  function fillLb() {
    const list = lbList();
    let pos = list.findIndex(({ e }) => e.id === LB.id);
    if (pos < 0) { if (!list.length) return closeLb(); pos = 0; LB.id = list[0].e.id; }
    const { e, i } = list[pos];
    const img = S.images[e.id];
    $('lbImg').hidden = !img; $('lbNoImg').hidden = !!img;
    if (img) $('lbImg').src = img;
    applyZoom();
    $('lbIdx').textContent = i + 1;
    $("lbPos").textContent = `${pos + 1} من ${list.length}`;
    $('lbCode').value = e.code || '';
    $('lbName').value = e.name || '';
    $('lbCount').value = e.count == null ? '' : e.count;
    $('lbMatch').innerHTML = matchHtml(e);
    $('lbText').textContent = e.text || '—';
    $('lbMeta').textContent = [e.sender, e.time, e.chat].filter(Boolean).join(' · ');
    $('lbPrev').disabled = pos === 0;
    $('lbNext').disabled = pos === list.length - 1;
  }
  function stepLb(d) {
    const list = lbList();
    const pos = list.findIndex(({ e }) => e.id === LB.id);
    const n = list[pos + d];
    if (!n) return false;
    LB.id = n.e.id; LB.zoom = 1; LB.rot = 0;
    fillLb();
    return true;
  }
  function applyZoom() {
    const img = $('lbImg');
    img.style.transform = `rotate(${LB.rot}deg) scale(${LB.zoom})`;
    $('lbStage').classList.toggle('zoomed', LB.zoom > 1);
    $('lbZoomTxt').textContent = Math.round(LB.zoom * 100) + '%';
  }
  function setZoom(z, ev) {
    const stage = $('lbStage');
    const img = $('lbImg');
    LB.zoom = Math.max(1, Math.min(6, z));
    if (ev && LB.zoom > 1) {
      const r = img.getBoundingClientRect();
      img.style.transformOrigin = `${((ev.clientX - r.left) / r.width) * 100}% ${((ev.clientY - r.top) / r.height) * 100}%`;
    } else if (LB.zoom === 1) img.style.transformOrigin = '50% 50%';
    applyZoom();
    void stage;
  }
  function lbEdit(inp) {
    const e = S.entries.find((x) => x.id === LB.id);
    if (!e) return;
    const k = inp.dataset.k;
    if (k === 'count') {
      const v = parser.normalizeText(inp.value).replace(',', '.');
      e.count = v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : v);
    } else e[k] = inp.value;
    if (k === 'code') $('lbMatch').innerHTML = matchHtml(e);
    scheduleSave();
    renderFooter();
  }
  function wireLb() {
    ['lbCode', 'lbName', 'lbCount'].forEach((id) => {
      $(id).addEventListener('input', (ev) => lbEdit(ev.target));
      $(id).addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); if (stepLb(1)) $(id).focus(); else toast('هذا آخر صنف'); }
      });
    });
    $('lbClose').onclick = closeLb;
    $('lbPrev').onclick = () => stepLb(-1);
    $('lbNext').onclick = () => stepLb(1);
    $('lbZoomIn').onclick = () => setZoom(LB.zoom + 0.5);
    $('lbZoomOut').onclick = () => setZoom(LB.zoom - 0.5);
    $('lbRotate').onclick = () => { LB.rot = (LB.rot + 90) % 360; applyZoom(); };
    $('lbImg').onclick = (ev) => setZoom(LB.zoom > 1 ? 1 : 2.5, ev);
    $('lbStage').addEventListener('wheel', (ev) => { ev.preventDefault(); setZoom(LB.zoom + (ev.deltaY < 0 ? 0.25 : -0.25), ev); }, { passive: false });
    $('lbStage').addEventListener('mousemove', (ev) => {
      if (LB.zoom <= 1) return;
      const img = $('lbImg'), r = $('lbStage').getBoundingClientRect();
      img.style.transformOrigin = `${((ev.clientX - r.left) / r.width) * 100}% ${((ev.clientY - r.top) / r.height) * 100}%`;
    });
    $('lb').addEventListener('mousedown', (ev) => { if (ev.target === $('lb')) closeLb(); });
    document.addEventListener('keydown', (ev) => {
      if ($('lb').hidden) return;
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeLb(); return; }
      const a = shadow.activeElement;
      if (a && a.tagName === 'INPUT') return;
      const acts = {
        ArrowRight: () => stepLb(-1), // RTL: right = previous
        ArrowLeft: () => stepLb(1),
        '+': () => setZoom(LB.zoom + 0.5), '=': () => setZoom(LB.zoom + 0.5),
        '-': () => setZoom(LB.zoom - 0.5)
      };
      if (!acts[ev.key]) return;
      ev.preventDefault(); ev.stopPropagation();
      acts[ev.key]();
    }, true);
  }

  function renderList() {
    const list = $('list');
    const active = shadow.activeElement;
    const item = active && active.closest && active.closest('.item');
    const focusKey = item && active.dataset && active.dataset.k ? [item.dataset.id, active.dataset.k, active.selectionStart] : null;
    const vis = visibleEntries();
    const q = $('q').value.trim();
    $('searchBox').hidden = !S.entries.length;
    $('qCount').textContent = q ? `${vis.length} من ${S.entries.length}` : '';
    list.innerHTML = !S.entries.length
      ? '<div class="empty"><b>لا توجد أصناف بعد</b>افتح محادثة في واتساب، ثم اختر «تحديد الرسائل» وحدّد الرسائل — أو مرّر على الرسالة واضغط «جرد».</div>'
      : vis.length ? vis.map(({ e, i }) => itemHtml(e, i)).join('')
      : `<div class="empty"><b>لا توجد نتائج</b>ما فيه صنف يطابق «${esc(q)}»</div>`;
    S.newIds.clear();
    if (focusKey) {
      const inp = list.querySelector(`.item[data-id="${focusKey[0]}"] input[data-k="${focusKey[1]}"]`);
      if (inp) { inp.focus(); try { inp.setSelectionRange(focusKey[2], focusKey[2]); } catch (_) {} }
    }
    renderFooter();
  }

  function renderFooter() {
    const done = S.entries.filter((e) => e.status !== 'loading');
    const imgs = done.filter((e) => S.images[e.id]).length;
    const sum = done.reduce((a, e) => a + (Number(e.count) || 0), 0);
    $('stItems').textContent = done.length;
    $('stImgs').textContent = imgs;
    $('stSum').textContent = Number.isInteger(sum) ? sum : sum.toFixed(2);
    $('countTitle').textContent = S.entries.length;
    const badge = $('fabBadge');
    badge.hidden = !S.entries.length;
    badge.textContent = S.entries.length;
    $('btnDownload').disabled = !S.file;
    $('btnOriginal').disabled = !S.file;
    $('btnClear').disabled = !S.entries.length;
  }

  // ---------------- list events ----------------
  function wireList() {
    const list = $('list');
    list.addEventListener('input', (ev) => {
      const inp = ev.target;
      if (!inp.dataset.k) return;
      const e = S.entries.find((x) => x.id === inp.closest('.item').dataset.id);
      if (!e) return;
      if (inp.dataset.k === 'count') {
        const v = parser.normalizeText(inp.value).replace(',', '.');
        e.count = v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : v);
        inp.classList.toggle('empty-v', v === '');
      } else e[inp.dataset.k] = inp.value;
      if (inp.dataset.k === 'code') { const mr = inp.closest('.item').querySelector('.mrow'); if (mr) mr.innerHTML = matchHtml(e); }
      scheduleSave();
      renderFooter();
    });
    list.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button[data-a]');
      if (!b) return;
      const id = b.closest('.item').dataset.id;
      if (b.dataset.a === 'view') { const it = S.entries.find((x) => x.id === id); if (it && it.status !== 'loading') openLb(id); return; }
      const i = S.entries.findIndex((x) => x.id === id);
      if (i < 0) return;
      const a = b.dataset.a;
      if (a === 'up' && i > 0) [S.entries[i - 1], S.entries[i]] = [S.entries[i], S.entries[i - 1]];
      else if (a === 'down' && i < S.entries.length - 1) [S.entries[i + 1], S.entries[i]] = [S.entries[i], S.entries[i + 1]];
      else if (a === 'del') {
        if (S.entries[i].status === 'loading') return;
        const [rm] = S.entries.splice(i, 1);
        S.known.delete(rm.msgId);
        S.dismissed.add(rm.msgId);
        delete S.images[rm.id];
        await store.removeImages([rm.id]);
        toast('تم حذف الصنف');
      } else return;
      markAdded();
      await saveNow();
      renderList();
    });
  }

  // ---------------- download ----------------
  function saveBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  }

  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  async function download() {
    if (!S.file) { toast('ارفع ملف الإكسل أولًا', true); return; }
    if (S.queue.length || S.busy) { toast('انتظر حتى تنتهي معالجة الرسائل…', true); return; }
    const L = S.file.layout;
    const btn = $('btnDownload');
    btn.disabled = true;
    btn.querySelector('span').textContent = 'جارٍ تجهيز الملف…';
    try {
      const entries = S.entries.filter((e) => e.status !== 'loading').map((e) => Object.assign({}, e, { image: S.images[e.id] || null }));
      const { buffer, report } = await excel.buildWorkbook(store.fileBytes(S.file), L, entries, {
        updateExisting: S.settings.updateExisting, imageRowHeightPt: S.settings.imageRowHeightPt
      });
      saveBlob(new Blob([buffer], { type: XLSX_MIME }), S.file.name);
      const parts = [];
      if (report.updated) parts.push(`${report.updated} صنف تعبّى في صفه`);
      if (report.appended) parts.push(`${report.appended} صنف جديد في آخر الملف من الصف ${report.firstNewRow}`);
      if (report.images) parts.push(`${report.images} صورة`);
      toast('تم التنزيل ✓ — ' + (parts.join('، ') || 'بدون أصناف'));
    } catch (e) {
      console.error('[winv]', e);
      toast('فشل إنشاء الملف: ' + (e.message || e), true);
    } finally {
      btn.querySelector('span').textContent = 'تنزيل ملف الإكسل';
      renderFooter();
    }
  }

  function downloadOriginal() {
    if (!S.file) return;
    saveBlob(new Blob([store.fileBytes(S.file)], { type: S.file.type || XLSX_MIME }), S.file.name);
  }

  // ---------------- panel ----------------
  function setOpen(open) {
    $('panel').hidden = !open;
    $('fab').hidden = open;
    S.settings.panelOpen = open;
    store.saveSettings(S.settings);
  }

  function wire() {
    $('fab').onclick = () => setOpen(true);
    $('btnClose').onclick = () => setOpen(false);
    $('btnOpts').onclick = () => { const b = $('optsBox'); b.hidden = !b.hidden; if (!b.hidden) renderOpts(); };
    $('fileInput').onchange = (e) => { handleFile(e.target.files[0]); e.target.value = ''; };
    $('capture').onchange = (e) => {
      S.settings.capture = e.target.checked; store.saveSettings(S.settings);
      toast(e.target.checked ? 'الإضافة التلقائية مفعّلة' : 'الإضافة التلقائية متوقفة');
      if (e.target.checked) scanSelection();
    };
    $('btnDownload').onclick = download;
    $('btnOriginal').onclick = downloadOriginal;
    $('btnAddSel').onclick = () => {
      const sel = currentSelection();
      if (!sel.length) { toast('ما قدرت أقرأ التحديد — جرّب «تشخيص» من الخيارات وأرسل النتيجة', true); return; }
      const n = enqueue(sel, true);
      toast(n ? `تمت إضافة ${n} ✓` : 'الرسائل المحددة مضافة مسبقًا');
    };
    $('btnClear').onclick = async () => {
      if (!S.entries.length) return;
      if (!confirm(`حذف كل الأصناف (${S.entries.length})؟ لا يمكن التراجع.`)) return;
      S.entries = S.entries.filter((e) => e.status === 'loading');
      currentSelection().forEach((el) => S.dismissed.add(el.getAttribute('data-id')));
      S.known = new Set(S.entries.map((e) => e.msgId));
      S.images = {};
      await store.clearEntries();
      await saveNow();
      markAdded(); renderList();
      toast('تم مسح الكل');
    };
    $('hoverAdd').onclick = () => {
      if (!hoverMsg) return;
      if (S.known.has(hoverMsg.getAttribute('data-id'))) return;
      enqueue([hoverMsg], true);
      $('hoverAdd').classList.add('done');
      $('hoverAdd').querySelector('span').textContent = 'مضاف';
    };
    wireList();
    wireLb();
    let qT;
    $('q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(renderList, 120); });
    $('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('q').value = ''; renderList(); } });

    // keep the panel's keystrokes away from WhatsApp shortcuts
    ['keydown', 'keyup', 'keypress', 'paste'].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));

    // selection detection: clicks, attribute changes and a slow safety poll
    let scanT;
    const soon = () => { clearTimeout(scanT); scanT = setTimeout(scanSelection, 80); };
    document.addEventListener('pointerdown', trackPointer, true);
    document.addEventListener('contextmenu', trackPointer, true);
    document.addEventListener('click', (e) => { if (!host.contains(e.target)) { soon(); setTimeout(scanSelection, 400); } }, true);
    const mo = new MutationObserver((muts) => {
      let sel = false, added = false;
      for (const m of muts) {
        if (m.type === 'attributes') { if (!host.contains(m.target) && (m.attributeName !== 'class' || wa.mainPane() && wa.mainPane().contains(m.target))) sel = true; }
        else if (m.addedNodes.length) added = true;
      }
      if (sel) soon();
      if (added) { markAdded(); renderStatusThrottled(); soon(); }
    });
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked', 'aria-selected', 'checked', 'data-icon', 'class'] });
    setInterval(() => { scanSelection(); renderStatus(); }, 1200);
    document.addEventListener('mouseover', onHover, { passive: true });
    window.addEventListener('scroll', () => { $('hoverAdd').hidden = true; hoverMsg = null; }, true);

    // live sync between tabs / popup
    store.onChanged((ch) => {
      if (ch[store.keys.K_SETTINGS] && ch[store.keys.K_SETTINGS].newValue) {
        const nv = ch[store.keys.K_SETTINGS].newValue;
        S.settings = Object.assign(S.settings, nv);
        $('capture').checked = !!S.settings.capture;
      }
    });

    ext.runtime.onMessage.addListener((msg, _sender, reply) => {
      if (!msg || !msg.type) return;
      if (msg.type === 'winv:status') reply({ ready: wa.isReady(), chat: wa.chatTitle(), entries: S.entries.length, file: S.file ? S.file.name : null });
      else if (msg.type === 'winv:open') { setOpen(true); reply({ ok: true }); }
      else if (msg.type === 'winv:download') { download(); reply({ ok: true }); }
    });
  }
  let stT;
  function renderStatusThrottled() { if (stT) return; stT = setTimeout(() => { stT = null; renderStatus(); }, 500); }

  // ---------------- boot ----------------
  async function boot() {
    mount();
    S.settings = await store.getSettings();
    S.file = await store.getFile();
    S.entries = (await store.getEntries()).map((e) => Object.assign(e, { status: 'ok' }));
    S.known = new Set(S.entries.map((e) => e.msgId));
    S.images = await store.getImages(S.entries.map((e) => e.id));
    $('capture').checked = !!S.settings.capture;
    wire();
    setOpen(S.settings.panelOpen !== false);
    renderStatus(); renderSaved(); renderList();
    await renderFile();
    markAdded();
  }
  boot().catch((e) => console.error('[winv] boot failed', e));
})();
