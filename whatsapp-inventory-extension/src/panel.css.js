(function (root) {
  'use strict';
  root.WINV = root.WINV || {};
  root.WINV.PANEL_CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.winv {
  --bg: #0A0F1C; --panel: #0F172A; --surface: #162036; --surface-2: #1C2742; --line: #2A3757; --line-2: #3A4A70;
  --text: #F8FAFC; --muted: #A9B6CE; --faint: #7586A6;
  --accent: #22C55E; --accent-hi: #4ADE80; --accent-ink: #04260F; --accent-soft: rgba(34,197,94,.14);
  --danger: #F87171; --danger-soft: rgba(248,113,113,.14); --warn: #FBBF24; --focus: #60A5FA;
  --r-sm: 6px; --r: 10px; --r-lg: 14px;
  font: 400 13px/1.45 "Segoe UI", "SF Arabic", "Noto Sans Arabic", "Noto Kufi Arabic", Tahoma, Arial, sans-serif;
  color: var(--text); direction: rtl; -webkit-font-smoothing: antialiased;
}
button, input, select { font: inherit; color: inherit; }
button { cursor: pointer; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

/* launcher */
.fab {
  position: fixed; left: 20px; bottom: 20px; z-index: 2147483000;
  width: 56px; height: 56px; border-radius: 50%; border: 2px solid var(--accent-hi);
  background: var(--accent); color: var(--accent-ink); display: grid; place-items: center;
  box-shadow: 0 8px 24px rgba(0,0,0,.45); transition: transform .15s ease;
}
.fab:hover { transform: translateY(-2px); }
.fab svg { width: 26px; height: 26px; }
.fab .badge {
  position: absolute; top: -6px; right: -6px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px;
  background: var(--text); color: var(--bg); font-weight: 700; font-size: 12px; line-height: 22px; text-align: center;
  border: 2px solid var(--accent-ink);
}

/* panel */
.panel {
  position: fixed; left: 16px; top: 16px; bottom: 16px; z-index: 2147483001; width: 420px; max-width: calc(100vw - 32px);
  display: flex; flex-direction: column; background: var(--panel); border: 1px solid var(--line);
  border-radius: var(--r-lg); box-shadow: 0 24px 64px rgba(0,0,0,.55); overflow: hidden;
}
.panel[hidden] { display: none; }
.hdr { display: flex; align-items: center; gap: 12px; padding: 14px 16px; background: var(--bg); border-bottom: 1px solid var(--line); }
.logo { width: 36px; height: 36px; border-radius: var(--r); background: var(--accent); color: var(--accent-ink); display: grid; place-items: center; flex: none; }
.logo svg { width: 20px; height: 20px; }
.ttl { flex: 1; min-width: 0; }
.ttl h1 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: 0; }
.status { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--faint); flex: none; }
.dot.on { background: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.dot.wait { background: var(--warn); }
.iconbtn { width: 32px; height: 32px; border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--surface); display: grid; place-items: center; flex: none; }
.iconbtn:hover { background: var(--surface-2); border-color: var(--line-2); }
.iconbtn svg { width: 16px; height: 16px; }

.body { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 16px; scrollbar-width: thin; scrollbar-color: var(--line-2) transparent; }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); }
.sec-title { display: flex; align-items: center; justify-content: space-between; margin: 0 0 8px; font-size: 12px; font-weight: 700; color: var(--muted); }
.sec-title b { color: var(--text); }

.drop { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 16px; border: 2px dashed var(--line-2); border-radius: var(--r); background: var(--surface); text-align: center; cursor: pointer; }
.drop:hover, .drop.over { border-color: var(--accent); background: var(--accent-soft); }
.drop svg { width: 32px; height: 32px; color: var(--accent); }
.drop strong { font-size: 14px; }
.drop span { color: var(--muted); font-size: 12px; }

.file { display: flex; align-items: center; gap: 12px; padding: 12px; }
.file-ic { width: 40px; height: 40px; border-radius: var(--r-sm); background: #14532D; color: var(--accent-hi); display: grid; place-items: center; flex: none; font-weight: 800; font-size: 11px; }
.file-meta { flex: 1; min-width: 0; }
.file-name { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; direction: ltr; text-align: right; }
.file-sub { color: var(--muted); font-size: 12px; }
.map { border-top: 1px solid var(--line); padding: 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; }
.map label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); min-width: 0; }
.map label.req span::after { content: " *"; color: var(--warn); }
.map select, .map input { height: 32px; padding: 0 8px; border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--bg); color: var(--text); min-width: 0; width: 100%; }
.map select.miss { border-color: var(--warn); }
.map .full { grid-column: 1 / -1; }
.map[hidden] { display: none; }
.mapsum { width: 100%; display: flex; align-items: center; gap: 8px; padding: 8px 12px; border: 0; border-top: 1px solid var(--line); background: transparent; color: var(--muted); font-size: 12px; text-align: right; }
.mapsum:hover { background: var(--surface-2); color: var(--text); }
.mapsum .ok { color: var(--accent-hi); font-weight: 700; }
.mapsum .warn { color: var(--warn); font-weight: 700; }
.mapsum .chips { flex: 1; display: flex; gap: 4px; flex-wrap: wrap; }
.mapsum .chip { padding: 1px 6px; border-radius: 4px; background: var(--bg); border: 1px solid var(--line); color: var(--text); font-size: 11px; }
.mapsum .chev { font-size: 10px; }

.toggle { display: flex; align-items: center; gap: 12px; padding: 12px; }
.toggle .txt { flex: 1; min-width: 0; }
.toggle .txt b { display: block; font-size: 13px; }
.toggle .txt span { display: block; color: var(--muted); font-size: 12px; }
.switch { position: relative; width: 44px; height: 24px; flex: none; }
.switch input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; z-index: 1; }
.switch i { position: absolute; inset: 0; border-radius: 12px; background: var(--line-2); transition: background .15s; }
.switch i::after { content: ""; position: absolute; top: 3px; right: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--text); transition: transform .15s; }
.switch input:checked + i { background: var(--accent); }
.switch input:checked + i::after { transform: translateX(-20px); background: var(--accent-ink); }
.switch input:focus-visible + i { outline: 2px solid var(--focus); outline-offset: 2px; }

.list { display: flex; flex-direction: column; gap: 8px; }
.empty { padding: 24px 16px; text-align: center; color: var(--muted); border: 1px dashed var(--line); border-radius: var(--r); }
.empty b { display: block; color: var(--text); margin-bottom: 4px; }
.item { display: grid; grid-template-columns: 24px 64px 1fr 28px; gap: 8px; align-items: start; padding: 8px; background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); }
.item.new { animation: flash 1.2s ease; }
@keyframes flash { from { border-color: var(--accent); background: var(--accent-soft); } }
.item.loading { opacity: .7; }
.idx { height: 24px; border-radius: var(--r-sm); background: var(--surface-2); color: var(--muted); font-size: 11px; font-weight: 700; display: grid; place-items: center; }
.thumb { width: 64px; height: 64px; border-radius: var(--r-sm); background: var(--bg); border: 1px solid var(--line); display: grid; place-items: center; overflow: hidden; color: var(--faint); font-size: 11px; position: relative; }
.thumb img { width: 100%; height: 100%; object-fit: contain; }
button.thumb { padding: 0; cursor: zoom-in; font: inherit; }
button.thumb:hover { border-color: var(--accent); }
button.thumb:hover::after { content: "⤢"; position: absolute; top: 2px; right: 2px; width: 18px; height: 18px; border-radius: 4px; background: rgba(10,15,28,.8); color: var(--text); font-size: 12px; line-height: 18px; text-align: center; }

.search { display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 10px; margin-bottom: 8px; border: 1px solid var(--line); border-radius: var(--r); background: var(--bg); }
.search[hidden] { display: none; }
.search:focus-within { border-color: var(--focus); }
.search svg { width: 16px; height: 16px; color: var(--muted); flex: none; }
.search input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; color: var(--text); outline: none; }
.search input::placeholder { color: var(--faint); }
.search span { flex: none; font-size: 11px; font-weight: 700; color: var(--accent-hi); }

.lb { position: fixed; inset: 0; z-index: 2147483003; background: rgba(2,6,23,.88); display: grid; place-items: center; padding: 24px; }
.lb[hidden] { display: none; }
.lb-box { width: min(1200px, 100%); height: min(820px, 100%); display: flex; background: var(--panel); border: 1px solid var(--line); border-radius: var(--r-lg); overflow: hidden; box-shadow: 0 32px 80px rgba(0,0,0,.6); }
.lb-side { width: 340px; flex: none; display: flex; flex-direction: column; gap: 12px; padding: 16px; border-left: 1px solid var(--line); background: var(--panel); overflow-y: auto; }
.lb-head { display: flex; align-items: center; gap: 10px; }
.lb-head .idx { width: 32px; height: 28px; font-size: 13px; }
.lb-head b { flex: 1; font-size: 13px; color: var(--muted); }
.lb-f { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.lb-f input { height: 40px; padding: 0 12px; border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--bg); color: var(--text); font-size: 15px; font-weight: 700; }
.lb-f input:focus { border-color: var(--focus); outline: none; }
.lb-f input.code { direction: ltr; text-align: right; font-family: ui-monospace, Consolas, monospace; }
.lb-f input.cnt { color: var(--accent-hi); text-align: center; font-size: 18px; }
.lb-msg { padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--r-sm); background: var(--surface); }
.lb-msg span { font-size: 11px; color: var(--muted); }
.lb-msg p { margin: 4px 0; white-space: pre-wrap; word-break: break-word; font-size: 13px; }
.lb-msg small { color: var(--faint); font-size: 11px; }
.lb-nav { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: auto; }
.lb-hint { margin: 0; color: var(--faint); font-size: 11px; text-align: center; }
.lb-stage { position: relative; flex: 1; min-width: 0; display: grid; place-items: center; overflow: hidden; background: #05080F; background-image: linear-gradient(45deg, #0B1020 25%, transparent 25%), linear-gradient(-45deg, #0B1020 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #0B1020 75%), linear-gradient(-45deg, transparent 75%, #0B1020 75%); background-size: 24px 24px; background-position: 0 0, 0 12px, 12px -12px, -12px 0; }
.lb-stage img { max-width: 100%; max-height: 100%; object-fit: contain; cursor: zoom-in; transition: transform .12s ease; user-select: none; }
.lb-stage.zoomed img { cursor: zoom-out; }
.lb-noimg { color: var(--faint); font-size: 14px; }
.lb-noimg[hidden], .lb-stage img[hidden] { display: none; }
.lb-zoom { position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 6px; padding: 6px; border-radius: var(--r); background: rgba(10,15,28,.9); border: 1px solid var(--line); }
.lb-zoom span { min-width: 48px; text-align: center; font-size: 12px; font-weight: 700; }
.lb-zoom .iconbtn { font-size: 16px; font-weight: 800; }
@media (max-width: 760px) { .lb-box { flex-direction: column; } .lb-side { width: 100%; border-left: 0; border-top: 1px solid var(--line); } }
.thumb .lr { position: absolute; bottom: 2px; left: 2px; right: 2px; background: var(--warn); color: #000; font-size: 9px; font-weight: 700; border-radius: 3px; text-align: center; }
.fields { display: grid; grid-template-columns: 1fr 72px; gap: 4px; min-width: 0; }
.fields input { height: 28px; padding: 0 8px; border-radius: var(--r-sm); border: 1px solid transparent; background: var(--bg); color: var(--text); min-width: 0; width: 100%; }
.fields input:hover { border-color: var(--line); }
.fields input:focus { border-color: var(--focus); outline: none; }
.fields input::placeholder { color: var(--faint); }
.fields .code { direction: ltr; text-align: right; font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 12px; }
.fields .code::placeholder { font-family: "Segoe UI", Tahoma, sans-serif; letter-spacing: 0; direction: rtl; }
.fields .cnt { text-align: center; font-weight: 700; color: var(--accent-hi); }
.fields .cnt.empty-v { color: var(--warn); }
.fields .name { grid-column: 1 / -1; }
.mrow { grid-column: 1 / -1; min-height: 18px; }
.match { display: inline-block; padding: 1px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; line-height: 16px; }
.match.ok { background: var(--accent-soft); color: var(--accent-hi); border: 1px solid rgba(74,222,128,.35); }
.match.new { background: rgba(251,191,36,.12); color: var(--warn); border: 1px solid rgba(251,191,36,.35); }
.acts { display: flex; flex-direction: column; gap: 4px; }
.acts button { width: 28px; height: 20px; border-radius: 4px; border: 1px solid var(--line); background: var(--surface-2); color: var(--muted); display: grid; place-items: center; padding: 0; }
.acts button:hover { color: var(--text); border-color: var(--line-2); }
.acts button.del:hover { color: var(--danger); border-color: var(--danger); background: var(--danger-soft); }
.acts svg { width: 12px; height: 12px; }

.opts { padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.opt { display: flex; align-items: center; gap: 12px; }
.opt span { flex: 1; }
.opt input[type=number] { width: 72px; height: 30px; border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--bg); text-align: center; }

.ftr { border-top: 1px solid var(--line); background: var(--bg); padding: 12px 16px 16px; display: flex; flex-direction: column; gap: 8px; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.stat { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-sm); padding: 6px 8px; text-align: center; }
.stat b { display: block; font-size: 16px; line-height: 1.2; }
.stat span { font-size: 11px; color: var(--muted); }
.saved { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 12px; color: var(--muted); min-height: 18px; }
.saved.ok { color: var(--accent-hi); }
.saved.err { color: var(--danger); }
.btn { height: 40px; border-radius: var(--r); border: 1px solid var(--line); background: var(--surface); color: var(--text); font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 12px; }
.btn:hover { background: var(--surface-2); border-color: var(--line-2); }
.btn svg { width: 16px; height: 16px; }
.btn.primary { background: var(--accent); border-color: var(--accent-hi); color: var(--accent-ink); }
.btn.primary:hover { background: var(--accent-hi); }
.btn[disabled] { opacity: .45; cursor: not-allowed; }
.btn.danger:hover { border-color: var(--danger); color: var(--danger); background: var(--danger-soft); }
.row3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
.row3 .btn { height: 34px; font-size: 12px; font-weight: 600; }

.toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 2147483002; padding: 10px 16px; border-radius: var(--r); background: var(--text); color: var(--bg); font-weight: 700; box-shadow: 0 12px 32px rgba(0,0,0,.4); max-width: 80vw; }
.toast.err { background: var(--danger); color: #1F0606; }
.toast[hidden] { display: none; }

.hover-add {
  position: fixed; z-index: 2147482999; height: 28px; padding: 0 10px; border-radius: 14px; border: 1px solid var(--accent-hi);
  background: var(--accent); color: var(--accent-ink); font-weight: 800; font-size: 12px; display: inline-flex; align-items: center; gap: 4px;
  box-shadow: 0 6px 16px rgba(0,0,0,.35);
}
.hover-add.done { background: var(--surface); color: var(--accent-hi); border-color: var(--accent); cursor: default; }
.hover-add[hidden] { display: none; }
`;
  root.WINV.PAGE_CSS = `
[data-winv-added] { position: relative; }
[data-winv-added]::after {
  content: "✓ جرد " attr(data-winv-added); position: absolute; top: -9px; inset-inline-start: 10px; z-index: 5; border: 2px solid #fff;
  padding: 1px 6px; border-radius: 8px; background: #22C55E; color: #04260F; font: 700 11px/16px Tahoma, sans-serif; pointer-events: none;
}
`;
})(typeof globalThis !== 'undefined' ? globalThis : this);
