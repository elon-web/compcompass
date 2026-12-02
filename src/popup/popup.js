(async function () {
  const { store, calc, fmt } = CCX;
  const [ws, settings, deals] = await Promise.all([store.getWorkspace(), store.getSettings(), store.getDeals()]);
  const c = document.getElementById('c');
  const a = calc.computeArv(ws.subject, ws.comps, settings);
  const dd = (v) => (fmt.isNum(v) ? Math.round(v) + ' d' : '—');
  c.innerHTML = ws.subject
    ? `<div class="muted">Current subject</div>
       <div style="font-weight:700">${fmt.esc(ws.subject.address || 'Subject')}</div>
       <div class="big" style="margin-top:6px">${fmt.money(a.arv)}</div>
       <div class="muted">ARV · ${a.used} comps · ${a.confidence.label} confidence</div>
       <div style="margin-top:8px">
         <div class="kv"><span>Range</span><b>${fmt.money(a.low, { short: true })} – ${fmt.money(a.high, { short: true })}</b></div>
         <div class="kv"><span>List price vs ARV</span><b>${fmt.pct(a.listPct, 0)}</b></div>
         <div class="kv"><span>Avg DOM (comps)</span><b>${dd(a.dom.avgDom)}</b></div>
         <div class="kv"><span>Avg days to pending</span><b>${dd(a.dom.avgDaysToPending)}</b></div>
       </div>`
    : `<div style="font-weight:700">No subject yet</div><div class="muted">Open a property on Zillow and click “Set as Subject” in the CompCompass panel.</div>`;
  c.innerHTML += `<div class="muted" style="margin-top:10px">${deals.length} saved report${deals.length === 1 ? '' : 's'}</div>
    <div class="row"><button class="p" id="dash">Open saved reports</button></div>
    <div class="row"><button id="zil">Open Zillow</button><button id="panel">Show panel</button></div>`;
  const open = (url) => chrome.tabs.create({ url });
  document.getElementById('dash').onclick = () => open(chrome.runtime.getURL('src/dashboard/dashboard.html'));
  document.getElementById('zil').onclick = () => open(ws.subject && ws.subject.url ? ws.subject.url : 'https://www.zillow.com/homes/');
  document.getElementById('panel').onclick = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && /zillow\.com/.test(tab.url || '')) { chrome.tabs.sendMessage(tab.id, { type: 'showPanel' }); window.close(); }
    else open('https://www.zillow.com/homes/');
  };
})();
