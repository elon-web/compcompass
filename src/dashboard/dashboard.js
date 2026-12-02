/* CompCompass — dashboard: saved deals pipeline, comp reports, settings. */
(async function () {
  const { store, report, calc, fmt } = CCX;
  const { money, pct, date, esc, parseNum, isNum } = fmt;
  const app = document.getElementById('app');
  const filters = { q: '', status: '' };

  const toast = (msg) => {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  };
  const download = (name, text, type = 'text/plain') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const slug = (s) => String(s || 'deal').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 60);

  function route() {
    const h = location.hash.slice(1);
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', h.startsWith(a.dataset.nav) || (!h && a.dataset.nav === 'deals')));
    if (h.startsWith('report=')) return renderReport(h.slice(7));
    if (h === 'settings') return renderSettings();
    if (h === 'welcome') return renderWelcome();
    return renderDeals();
  }
  window.addEventListener('hashchange', route);
  store.onChange((ch) => { if (ch.deals && !document.activeElement.matches('input,textarea,select')) route(); });

  /* ---------------- deals list ---------------- */
  async function renderDeals() {
    const deals = await store.getDeals();
    const ws = await store.getWorkspace();
    const q = filters.q.toLowerCase();
    const list = deals.filter((d) => (!filters.status || d.status === filters.status) && (!q || `${d.name} ${d.subject && d.subject.address} ${d.notes}`.toLowerCase().includes(q)));
    const arvs = deals.map((d) => d.summary && d.summary.arv).filter(isNum);
    const doms = deals.map((d) => d.summary && d.summary.avgDom).filter(isNum);
    const statusOpts = (sel) => store.DEAL_STATUSES.map((s) => `<option ${s === sel ? 'selected' : ''}>${s}</option>`).join('');

    app.innerHTML = `
      <div class="row" style="margin-bottom:16px"><h1>Saved ARV reports</h1><span class="sp"></span>
        <button class="btn" id="exportCsv">Export CSV</button>
        <button class="btn" id="exportJson">Backup (JSON)</button>
        <label class="btn">Restore<input type="file" id="importJson" accept="application/json" hidden></label>
      </div>
      <div class="stats">
        <div class="stat"><div class="v">${deals.length}</div><div class="k">Saved reports</div></div>
        <div class="stat"><div class="v">${deals.filter((d) => d.status === 'Underwriting').length}</div><div class="k">Underwriting</div></div>
        <div class="stat"><div class="v">${deals.filter((d) => d.status === 'Offered').length}</div><div class="k">Offered</div></div>
        <div class="stat"><div class="v">${doms.length ? Math.round(doms.reduce((a, b) => a + b, 0) / doms.length) + ' d' : '—'}</div><div class="k">Avg comp DOM across reports</div></div>
      </div>
      ${ws.subject ? `<div class="card row"><div><b>Current workspace:</b> ${esc(ws.subject.address || 'Subject')} · ${ws.comps.length} comps ${ws.dealId ? '<span class="badge">saved</span>' : '<span class="badge Low">unsaved</span>'}</div><span class="sp"></span>
        ${ws.subject.url ? `<a class="btn sm" href="${esc(ws.subject.url)}" target="_blank">Open on Zillow ↗</a>` : ''}</div>` : ''}
      <div class="card">
        <div class="row" style="margin-bottom:10px">
          <input id="q" placeholder="Search name, address, notes…" value="${esc(filters.q)}" style="flex:1;min-width:200px">
          <select id="st"><option value="">All statuses</option>${store.DEAL_STATUSES.map((s) => `<option ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
        ${list.length === 0 ? `<div class="empty">${deals.length ? 'No deals match.' : 'No saved reports yet. On Zillow, set a subject, add comps and click <b>Save report</b> in the CompCompass panel.'}</div>` : `
        <table class="list">
          <thead><tr><th>Property</th><th>Status</th><th class="r">List</th><th class="r">ARV</th><th class="r">List/ARV</th><th>Conf.</th><th class="r">Comps</th><th class="r">Avg DOM</th><th class="r">Avg to pend.</th><th>Updated</th><th></th></tr></thead>
          <tbody>${list.map((d) => { const s = d.summary || {}; return `
            <tr data-id="${d.id}">
              <td><a href="#report=${d.id}"><b>${esc(d.name)}</b></a><div class="muted small">${esc((d.subject && d.subject.address) || '')}</div></td>
              <td><select data-status>${statusOpts(d.status)}</select></td>
              <td class="r">${money(d.subject && d.subject.price, { short: true })}</td>
              <td class="r"><b>${money(s.arv, { short: true })}</b><div class="muted small">${money(s.low, { short: true })}–${money(s.high, { short: true })}</div></td>
              <td class="r">${pct(s.listPct, 0)}</td>
              <td>${s.confidence ? `<span class="badge ${s.confidence.label}">${s.confidence.score}</span>` : ''}</td>
              <td class="r">${s.compCount ?? (d.comps || []).length}</td>
              <td class="r">${isNum(s.avgDom) ? Math.round(s.avgDom) + ' d' : '—'}</td>
              <td class="r">${isNum(s.avgDaysToPending) ? Math.round(s.avgDaysToPending) + ' d' : '—'}</td>
              <td class="small muted">${date(d.updatedAt)}</td>
              <td><div class="row" style="gap:4px;flex-wrap:nowrap">
                <a class="btn sm" href="#report=${d.id}">📄 Report</a>
                <button class="btn sm" data-act="load">Load</button>
                <button class="btn sm danger" data-act="del">✕</button>
              </div></td>
            </tr>`; }).join('')}</tbody>
        </table>`}
      </div>`;

    app.querySelector('#q').addEventListener('input', (e) => { filters.q = e.target.value; clearTimeout(renderDeals.t); renderDeals.t = setTimeout(() => { renderDeals().then(() => { const q = app.querySelector('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }); }, 250); });
    app.querySelector('#st').addEventListener('change', (e) => { filters.status = e.target.value; renderDeals(); });
    app.querySelector('#exportCsv').onclick = () => download(`compcompass-deals-${new Date().toISOString().slice(0, 10)}.csv`, report.dealsCsv(deals), 'text/csv');
    app.querySelector('#exportJson').onclick = async () => download(`compcompass-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ version: 1, deals, settings: await store.getSettings() }, null, 2), 'application/json');
    app.querySelector('#importJson').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        const incoming = Array.isArray(data) ? data : data.deals;
        if (!Array.isArray(incoming)) throw new Error('No deals in file');
        const cur = await store.getDeals();
        const ids = new Set(cur.map((d) => d.id));
        const merged = [...incoming.filter((d) => d && d.id && !ids.has(d.id)), ...cur];
        await store.saveDeals(merged);
        if (data.settings && confirm('Also restore settings from the backup?')) await store.saveSettings(data.settings);
        toast(`Imported ${merged.length - cur.length} deals`);
        renderDeals();
      } catch (err) { alert('Import failed: ' + err.message); }
    };
    app.querySelectorAll('tr[data-id]').forEach((tr) => {
      const id = tr.dataset.id;
      tr.querySelector('[data-status]').onchange = async (e) => { await store.updateDeal(id, { status: e.target.value }); toast('Status updated'); };
      tr.querySelector('[data-act="load"]').onclick = () => loadOnZillow(id);
      tr.querySelector('[data-act="del"]').onclick = async () => { if (confirm('Delete this report?')) { await store.deleteDeal(id); renderDeals(); } };
    });
  }

  async function loadOnZillow(id) {
    const d = await store.loadDealIntoWorkspace(id);
    toast('Loaded into the CompCompass panel');
    if (d.subject && d.subject.url) window.open(d.subject.url, '_blank');
  }

  /* ---------------- report ---------------- */
  async function renderReport(id) {
    const deals = await store.getDeals();
    const d = deals.find((x) => x.id === id);
    if (!d) { app.innerHTML = '<div class="card empty">Report not found. <a href="#deals">Back to saved reports</a></div>'; return; }
    app.innerHTML = `
      <div class="row no-print" style="margin-bottom:14px">
        <a class="btn" href="#deals">← Saved reports</a><span class="sp"></span>
        <select id="status">${store.DEAL_STATUSES.map((s) => `<option ${s === d.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <button class="btn" id="load">Load & open on Zillow</button>
        <button class="btn" id="csv">Comps CSV</button>
        <button class="btn" id="json">JSON</button>
        <button class="btn p" id="print">Print / Save PDF</button>
      </div>
      <div class="card no-print"><label class="small muted">Notes (included in the report)</label><textarea id="notes" placeholder="Condition, comp reasoning, offer history…">${esc(d.notes || '')}</textarea></div>
      <div id="rep">${report.render(d)}</div>`;
    app.querySelector('#print').onclick = () => window.print();
    app.querySelector('#csv').onclick = () => download(`${slug(d.name)}-comps.csv`, report.compsCsv(d), 'text/csv');
    app.querySelector('#json').onclick = () => download(`${slug(d.name)}.json`, JSON.stringify(d, null, 2), 'application/json');
    app.querySelector('#load').onclick = () => loadOnZillow(id);
    app.querySelector('#status').onchange = async (e) => { const nd = await store.updateDeal(id, { status: e.target.value }); app.querySelector('#rep').innerHTML = report.render(nd); };
    app.querySelector('#notes').onchange = async (e) => { const nd = await store.updateDeal(id, { notes: e.target.value }); app.querySelector('#rep').innerHTML = report.render(nd); toast('Notes saved'); };
    document.title = `${d.name} — Comp Report`;
  }

  /* ---------------- settings ---------------- */
  async function renderSettings() {
    const s = await store.getSettings();
    const n = (key, label, val, hint = '') => `<label>${label}<input data-k="${key}" value="${esc(val)}">${hint ? `<span class="small">${hint}</span>` : ''}</label>`;
    app.innerHTML = `
      <h1>Settings</h1><p class="muted">These drive the ARV adjustments in the Zillow panel. Saved reports keep a snapshot of the settings they were saved with.</p>
      <div class="card"><h2>ARV method</h2><div class="form">
        <label>Default method<select data-k="arvMethod">
          ${[['weighted', 'Weighted adjusted comps (recommended)'], ['adjusted', 'Average adjusted comps'], ['ppsfMedian', 'Median $/sqft × subject sqft'], ['ppsfAvg', 'Average $/sqft × subject sqft']].map(([k, l]) => `<option value="${k}" ${s.arvMethod === k ? 'selected' : ''}>${l}</option>`).join('')}
        </select></label>
        <label>Size adjustment<select data-k="sqftAdjMode"><option value="auto" ${s.sqftAdjMode === 'auto' ? 'selected' : ''}>% of median comp $/sqft</option><option value="fixed" ${s.sqftAdjMode === 'fixed' ? 'selected' : ''}>Fixed $/sqft</option></select></label>
        ${n('sqftAdjPct', 'Size adj. % of median $/sqft', s.sqftAdjPct)}
        ${n('sqftAdjFixed', 'Size adj. fixed $/sqft', s.sqftAdjFixed)}
        ${n('bedAdj', 'Per bedroom ($)', s.bedAdj)}
        ${n('bathAdj', 'Per bathroom ($)', s.bathAdj)}
        ${n('ageAdjPerYear', 'Per year of age ($)', s.ageAdjPerYear, 'Newer subject → positive adjustment')}
        ${n('lotAdjPerSqft', 'Per lot sqft ($)', s.lotAdjPerSqft)}
        ${n('cond.average', 'Average-condition comp uplift (%)', s.conditionAdj.average)}
        ${n('cond.distressed', 'Distressed comp uplift (%)', s.conditionAdj.distressed)}
        ${n('grossAdjWarnPct', 'Flag gross adjustments above (%)', s.grossAdjWarnPct)}
      </div></div>
      <div class="card"><h2>Comp guide-rails</h2><div class="form">
        ${n('maxDistanceMi', 'Max distance (miles)', s.maxDistanceMi)}
        ${n('maxMonths', 'Sold within (months)', s.maxMonths)}
        ${n('sqftTolerancePct', 'Size tolerance (±%)', s.sqftTolerancePct)}
        ${n('radiiMi', 'Map radius rings (miles, comma separated)', s.radiiMi.join(', '))}
      </div></div>
      <div class="card"><h2>Days on market flags</h2><div class="form">
        ${n('domFlagMultiple', 'Flag comp if days to pending ≥ this × others\' average', s.domFlagMultiple)}
        ${n('domFlagMinDays', '…and at least this many days', s.domFlagMinDays)}
      </div><p class="small muted">Flags only — DOM never changes the ARV weights.</p></div>
      <div class="row"><button class="btn p" id="save">Save settings</button><button class="btn" id="reset">Reset to defaults</button></div>`;

    app.querySelector('#save').onclick = async () => {
      const next = { ...s, conditionAdj: { ...s.conditionAdj } };
      app.querySelectorAll('[data-k]').forEach((el) => {
        const k = el.dataset.k;
        if (k === 'arvMethod' || k === 'sqftAdjMode') next[k] = el.value;
        else if (k === 'radiiMi') next.radiiMi = el.value.split(',').map(parseNum).filter((x) => isNum(x) && x > 0).slice(0, 4);
        else if (k.startsWith('cond.')) next.conditionAdj[k.slice(5)] = parseNum(el.value) ?? 0;
        else { const v = parseNum(el.value); if (isNum(v)) next[k] = v; }
      });
      await store.saveSettings(next);
      toast('Settings saved');
    };
    app.querySelector('#reset').onclick = async () => { if (confirm('Reset all settings to defaults?')) { await store.saveSettings({}); renderSettings(); toast('Defaults restored'); } };
  }

  /* ---------------- welcome ---------------- */
  function renderWelcome() {
    app.innerHTML = `
      <div class="card">
        <h1>Welcome to CompCompass</h1>
        <p class="muted">An ARV tool for Zillow: pin a subject on the map, pick comps, get a weighted ARV with days-on-market context, and save the comp report.</p>
        <ol class="steps">
          <li><b>Open a property on Zillow</b> (search, map pin or listing page). In the CompCompass panel (top-right) click <b>◉ Set as Subject</b>. A red pin with radius rings appears on the Zillow map; <b>⌖ Recenter map</b> brings you back to it.</li>
          <li><b>Pick comps.</b> Switch Zillow's filter to <b>Sold</b>, then click <b>+ Comp</b> on result cards, open a sold home and click <b>+ Add as Comp</b>, or turn on <b>◎ Pick on map</b> and click the green dots. <b>✦ Auto-suggest</b> picks the closest, most similar recent sales.</li>
          <li><b>DOM loads automatically.</b> For each comp, CompCompass reads its Zillow listing history to get days on market (listed → sold) and days to pending (listed → pending). Comps that sat far longer than the others are flagged.</li>
          <li><b>Review the ARV.</b> Mark each comp's condition, untick outliers, and check the weighting table. The confidence score drops for few comps, wide spread, distance or stale sales.</li>
          <li><b>Save the report</b> as <b>Underwriting</b> or <b>Offered</b>, with notes. Print it to PDF or export CSV from here.</li>
        </ol>
      </div>
      <div class="keys">
        <div class="card"><h2>📍 Map markers</h2><p class="small muted">Red pin = subject · blue numbers = comps (grey = excluded) · green dots = sold homes you can pick · amber = other statuses.</p></div>
        <div class="card"><h2>🧮 How ARV is computed</h2><p class="small muted">Each comp's sale price is adjusted for size, beds, baths, age, lot and condition relative to the subject. The weighted method favours closer, newer, similar-size comps with smaller adjustments.</p></div>
        <div class="card"><h2>🔒 Your data</h2><p class="small muted">Everything is stored locally in Chrome. Nothing is sent to any server. Use Backup/Restore to move reports between computers.</p></div>
      </div>`;
  }

  route();
})();
