(function () {
  'use strict';
  const api = window.chrome || window.browser;
  const $ = (id) => document.getElementById(id);
  const WA = 'https://web.whatsapp.com/';
  let tab = null;

  function findTab() {
    return new Promise((res) => api.tabs.query({ url: WA + '*' }, (tabs) => res((tabs && tabs[0]) || null)));
  }
  function send(msg) {
    return new Promise((res) => {
      if (!tab) return res(null);
      api.tabs.sendMessage(tab.id, msg, (r) => { void api.runtime.lastError; res(r || null); });
    });
  }
  function setStatus(cls, txt) { $('dot').className = 'dot ' + cls; $('statusTxt').textContent = txt; }

  async function refresh() {
    api.storage.local.get(['winv:entries', 'winv:file'], (v) => {
      $('items').textContent = (v['winv:entries'] || []).length;
      const f = v['winv:file'];
      $('file').textContent = f ? f.name : '—';
      $('file').title = f ? f.name : '';
    });
    tab = await findTab();
    if (!tab) {
      setStatus('', 'واتساب ويب غير مفتوح');
      $('open').textContent = 'فتح واتساب ويب';
      $('panel').disabled = $('download').disabled = true;
      return;
    }
    $('open').textContent = 'الانتقال إلى واتساب';
    const st = await send({ type: 'winv:status' });
    if (!st) { setStatus('wait', 'أعد تحميل صفحة واتساب لتفعيل الإضافة'); return; }
    setStatus(st.ready ? 'on' : 'wait', st.ready ? ('متصل' + (st.chat ? ' — ' + st.chat : '')) : 'واتساب يتحمّل…');
    $('panel').disabled = false;
    $('download').disabled = !st.file;
  }

  $('open').onclick = async () => {
    tab = await findTab();
    if (tab) {
      api.tabs.update(tab.id, { active: true });
      api.windows && api.windows.update(tab.windowId, { focused: true });
    } else api.tabs.create({ url: WA });
    window.close();
  };
  $('panel').onclick = async () => { await send({ type: 'winv:open' }); api.tabs.update(tab.id, { active: true }); window.close(); };
  $('download').onclick = async () => { await send({ type: 'winv:download' }); api.tabs.update(tab.id, { active: true }); window.close(); };
  refresh();
})();
