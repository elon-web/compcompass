/*
 * CompCompass — floating panel UI rendered inside a Shadow DOM on Zillow.
 * Pure view: all data/actions come from the controller passed to createPanel().
 */
(function (root) {
  const CCX = (root.CCX = root.CCX || {});
  const { money, num, pct, date, esc, parseNum, isNum } = CCX.fmt;

  const PANEL_CSS = `
  :host{all:initial}
  *{box-sizing:border-box}
  .wrap{position:fixed;z-index:2147483000;top:84px;right:16px;width:392px;max-height:calc(100vh - 100px);display:flex;flex-direction:column;
    font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#0f172a;background:#fff;border-radius:14px;
    box-shadow:0 12px 40px rgba(15,23,42,.28),0 0 0 1px rgba(15,23,42,.08);overflow:hidden}
  .wrap.min{width:auto;max-height:none;border-radius:999px}
  .hdr{display:flex;align-items:center;gap:8px;padding:10px 12px;background:#0f172a;color:#fff;cursor:move;user-select:none}
  .logo{width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,#ef4444,#f97316);display:grid;place-items:center;font-weight:800;font-size:11px}
  .ttl{font-weight:700;font-size:14px;flex:1}
  .min .ttl,.min .mapst{display:none}
  .mapst{font-size:11px;opacity:.85;display:flex;align-items:center;gap:5px}
  .dot{width:8px;height:8px;border-radius:50%;background:#64748b}.dot.on{background:#22c55e}
  .ib{background:transparent;border:0;color:inherit;cursor:pointer;font-size:16px;padding:2px 6px;border-radius:6px}
  .ib:hover{background:rgba(255,255,255,.12)}
  .tabs{display:flex;border-bottom:1px solid #e2e8f0;background:#f8fafc}
  .tab{flex:1;padding:9px 4px;border:0;background:none;cursor:pointer;font:600 12px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#64748b;border-bottom:2px solid transparent}
  .tab.on{color:#0f172a;border-bottom-color:#ef4444}
  .cur{padding:8px 12px;background:#fff7ed;border-bottom:1px solid #fed7aa;font-size:12px}
  .cur .a{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .body{overflow:auto;padding:12px;flex:1}
  .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  .sp{flex:1}
  .btn{border:1px solid #cbd5e1;background:#fff;color:#0f172a;border-radius:8px;padding:6px 10px;font:600 12px/1.1 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;cursor:pointer;white-space:nowrap}
  .btn:hover{background:#f1f5f9}
  .btn.p{background:#dc2626;border-color:#dc2626;color:#fff}.btn.p:hover{background:#b91c1c}
  .btn.b{background:#1d4ed8;border-color:#1d4ed8;color:#fff}.btn.b:hover{background:#1e40af}
  .btn.g{background:#16a34a;border-color:#16a34a;color:#fff}
  .btn.sm{padding:4px 7px;font-size:11px}
  .btn:disabled{opacity:.45;cursor:default}
  .card{border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-bottom:10px;background:#fff}
  .muted{color:#64748b}.small{font-size:11px}
  .h{font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#475569;margin:4px 0 8px}
  .grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}
  .grid2{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  label.f{display:flex;flex-direction:column;font-size:10.5px;color:#64748b;gap:2px}
  input,select,textarea{font:12px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;border:1px solid #cbd5e1;border-radius:6px;padding:5px 6px;width:100%;color:#0f172a;background:#fff}
  input[type=checkbox]{width:auto}
  textarea{min-height:54px;resize:vertical}
  .stat{display:flex;flex-direction:column;background:#f8fafc;border-radius:8px;padding:7px 8px}
  .stat .v{font-weight:700;font-size:14px}.stat .k{font-size:10.5px;color:#64748b}
  .big{font-size:28px;font-weight:800;letter-spacing:-.02em}
  .badge{display:inline-block;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:700}
  .High{background:#dcfce7;color:#166534}.Medium{background:#fef9c3;color:#854d0e}.Low{background:#fee2e2;color:#991b1b}
  .comp{display:grid;grid-template-columns:26px 1fr;gap:8px;border:1px solid #e2e8f0;border-radius:10px;padding:8px;margin-bottom:8px}
  .comp.off{opacity:.55}
  .num{width:24px;height:24px;border-radius:12px;background:#1d4ed8;color:#fff;display:grid;place-items:center;font-weight:700;font-size:11px}
  .off .num{background:#94a3b8}
  .flag{display:inline-block;background:#fef3c7;color:#92400e;border-radius:4px;padding:1px 5px;font-size:10.5px;margin:2px 3px 0 0}
  a{color:#1d4ed8;text-decoration:none}a:hover{text-decoration:underline}
  table{width:100%;border-collapse:collapse;font-size:11.5px}
  th,td{padding:4px 3px;text-align:right;border-bottom:1px solid #f1f5f9}
  th:first-child,td:first-child{text-align:left}
  th{color:#64748b;font-weight:600}
  .kv{display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dashed #e2e8f0}
  .kv b{font-weight:700}
  .pos{color:#15803d}.neg{color:#b91c1c}
  .warn{background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:8px;padding:6px 8px;font-size:11.5px;margin-bottom:8px}
  .empty{text-align:center;color:#64748b;padding:18px 8px}
  .toast{position:absolute;left:12px;right:12px;bottom:12px;background:#0f172a;color:#fff;padding:8px 10px;border-radius:8px;font-size:12px;display:flex;gap:8px;align-items:center;box-shadow:0 4px 14px rgba(0,0,0,.3)}
  .toast button{background:none;border:0;color:#fca5a5;font-weight:700;cursor:pointer}
  .photo{width:72px;height:56px;border-radius:8px;object-fit:cover;background:#e2e8f0;flex:none}
  .pick-on{background:#16a34a!important;border-color:#16a34a!important;color:#fff!important}
  details summary{cursor:pointer;font-size:11.5px;color:#475569;margin-top:4px}
  .deal{border:1px solid #e2e8f0;border-radius:10px;padding:8px;margin-bottom:8px}
  .deal.cur-deal{border-color:#ef4444}
  `;

  const STATUS_LABEL = { sold: 'Sold', active: 'For sale', pending: 'Pending', off: 'Off market', rental: 'For rent', other: 'Other' };

  function createPanel(ctrl) {
    const host = document.createElement('div');
    host.id = 'ccx-panel-host';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${PANEL_CSS}</style><div class="wrap"></div>`;
    document.documentElement.appendChild(host);
    const wrap = shadow.querySelector('.wrap');

    const ui = {
      tab: 'subject',
      min: false,
      showManual: false,
      showLink: false,
      editing: {},
    };
    try {
      const saved = JSON.parse(localStorage.getItem('ccx-ui') || '{}');
      if (saved.tab) ui.tab = saved.tab;
      if (saved.min) ui.min = true;
      if (saved.pos) Object.assign(wrap.style, { top: saved.pos.top, right: 'auto', left: saved.pos.left });
    } catch (_) {}
    const persistUi = () => {
      try {
        localStorage.setItem('ccx-ui', JSON.stringify({ tab: ui.tab, min: ui.min, pos: wrap.style.left ? { top: wrap.style.top, left: wrap.style.left } : null }));
      } catch (_) {}
    };

    let toastTimer = null;
    let toastData = null;
    function toast(msg, undo) {
      toastData = { msg, undo };
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toastData = null; render(); }, undo ? 6000 : 3200);
      render();
    }

    /* ---------------- rendering ---------------- */
    function render() {
      const active = shadow.activeElement;
      const focusKey = active && active.dataset && active.dataset.bind;
      const body = shadow.querySelector('.body');
      const scroll = body ? body.scrollTop : 0;

      const s = ctrl.state();
      wrap.classList.toggle('min', ui.min);
      if (ui.min) {
        wrap.innerHTML = header(s);
      } else {
        wrap.innerHTML = header(s) + tabs(s) + currentBar(s) + `<div class="body">${tabBody(s)}</div>` + toastHtml();
      }
      const nb = shadow.querySelector('.body');
      if (nb) nb.scrollTop = scroll;
      if (focusKey) {
        const el = shadow.querySelector(`[data-bind="${window.CSS && window.CSS.escape ? window.CSS.escape(focusKey) : focusKey}"]`);
        if (el) el.focus();
      }
    }

    const header = (s) => `
      <div class="hdr" data-drag>
        <div class="logo">CC</div>
        <div class="ttl">CompCompass</div>
        <div class="mapst" title="${s.mapConnected ? 'Markers are drawn on the Zillow map' : 'Open a Zillow search/map page to see markers'}">
          <span class="dot ${s.mapConnected ? 'on' : ''}"></span>${s.mapConnected ? 'Map linked' : 'No map'}</div>
        <button class="ib" data-act="min" title="${ui.min ? 'Expand' : 'Minimize'}">${ui.min ? '▢' : '–'}</button>
      </div>`;

    const tabs = (s) => {
      const t = [
        ['subject', 'Subject'],
        ['comps', `Comps (${s.ws.comps.length})`],
        ['arv', 'ARV'],
        ['deals', `Saved (${s.deals.length})`],
      ];
      return `<div class="tabs">${t.map(([id, l]) => `<button class="tab ${ui.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}">${l}</button>`).join('')}</div>`;
    };

    function currentBar(s) {
      const r = s.current;
      if (!r) return '';
      const isSubj = s.ws.subject && s.ws.subject.zpid === r.zpid;
      const isComp = s.ws.comps.some((c) => c.zpid === r.zpid);
      const p = r.status === 'sold' ? r.soldPrice || r.price : r.price;
      return `<div class="cur">
        <div class="row"><div class="sp" style="min-width:0">
          <div class="a">${esc(r.address || 'This property')}</div>
          <div class="muted small">${STATUS_LABEL[r.status] || ''} ${money(p)} · ${r.beds ?? '—'} bd · ${r.baths ?? '—'} ba · ${num(r.sqft)} sqft${r.soldDate ? ' · sold ' + date(r.soldDate) : ''}</div>
        </div></div>
        <div class="row" style="margin-top:6px">
          <button class="btn sm p" data-act="setSubjectCurrent" ${isSubj ? 'disabled' : ''}>${isSubj ? '✓ Subject' : '◉ Set as Subject'}</button>
          <button class="btn sm b" data-act="addCompCurrent" ${isComp || isSubj ? 'disabled' : ''}>${isComp ? '✓ In comps' : '+ Add as Comp'}</button>
        </div></div>`;
    }

    function tabBody(s) {
      if (ui.tab === 'comps') return compsTab(s);
      if (ui.tab === 'arv') return arvTab(s);
      if (ui.tab === 'deals') return dealsTab(s);
      return subjectTab(s);
    }

    const dd = (v) => (isNum(v) ? Math.round(v) + 'd' : '—');
    const field = (label, bind, value, type = 'num', extra = '') =>
      `<label class="f">${label}<input data-bind="${bind}" data-type="${type}" value="${esc(value ?? '')}" ${extra}></label>`;

    function subjectTab(s) {
      const sub = s.ws.subject;
      if (!sub) {
        return `<div class="empty">
          <div style="font-size:30px">📍</div>
          <b>No subject property yet</b>
          <p class="small">Open any property on Zillow (from search or the map) and click <b>Set as Subject</b>. It gets a red pin and radius rings on the map.</p>
        </div>${manualForm('subject')}`;
      }
      const snap = s.market;
      return `
        <div class="card">
          <div class="row" style="align-items:flex-start;flex-wrap:nowrap">
            ${sub.photo ? `<img class="photo" src="${esc(sub.photo)}">` : ''}
            <div style="min-width:0;flex:1">
              <div style="font-weight:700">${sub.url ? `<a href="${esc(sub.url)}" target="_blank">${esc(sub.address || 'Subject')}</a>` : esc(sub.address || 'Subject')}</div>
              <div class="small muted">${STATUS_LABEL[sub.status] || ''} ${sub.homeType ? '· ' + esc(String(sub.homeType).replace(/_/g, ' ').toLowerCase()) : ''}</div>
              <div class="small">List ${money(sub.price)} · Zestimate ${money(sub.zestimate)}</div>
              ${isNum(s.arv.arv) ? `<div class="small">ARV <b>${money(s.arv.arv)}</b>${isNum(s.arv.listPct) ? ` · list is <b>${pct(s.arv.listPct, 0)}</b> of ARV` : ''}</div>` : ''}
            </div>
          </div>
          <div class="grid" style="margin-top:8px">
            ${field('Price', 'subject.price', sub.price)}
            ${field('Beds', 'subject.beds', sub.beds)}
            ${field('Baths', 'subject.baths', sub.baths)}
            ${field('Sqft (Zillow)', 'subject.sqft', sub.sqft)}
            ${field('Sqft override', 'subject.sqftOverride', sub.sqftOverride, 'num', 'placeholder="county/actual"')}
            ${field('Year built', 'subject.yearBuilt', sub.yearBuilt)}
            ${field('Lot sqft', 'subject.lotSqft', sub.lotSqft)}
            ${field('Latitude', 'subject.lat', sub.lat)}
            ${field('Longitude', 'subject.lng', sub.lng)}
          </div>
          ${!isNum(sub.lat) ? '<div class="warn" style="margin-top:8px">No coordinates — the map pin and distances need latitude/longitude.</div>' : ''}
          <div class="row" style="margin-top:8px">
            <button class="btn sm" data-act="recenter">⌖ Recenter map</button>
            <button class="btn sm" data-act="fit">⤢ Fit subject + comps</button>
            <label class="small row" style="gap:4px"><input type="checkbox" data-bind="settings.showRadius" data-type="bool" ${s.settings.showRadius ? 'checked' : ''}>Radius rings</label>
            <span class="sp"></span>
            <button class="btn sm" data-act="clearSubject">Clear</button>
          </div>
        </div>
        <div class="card">
          <div class="h">Market snapshot <span class="muted" style="text-transform:none;font-weight:400">(homes loaded on Zillow within ${s.settings.maxDistanceMi} mi)</span></div>
          ${snap.total ? `<div class="grid">
            <div class="stat"><span class="v">${snap.active}</span><span class="k">Active</span></div>
            <div class="stat"><span class="v">${snap.pending}</span><span class="k">Pending</span></div>
            <div class="stat"><span class="v">${snap.sold}</span><span class="k">Sold</span></div>
            <div class="stat"><span class="v">${pct(snap.pendingRatio, 0)}</span><span class="k">Pending ratio</span></div>
            <div class="stat"><span class="v">${isNum(snap.medianSoldPpsf) ? '$' + Math.round(snap.medianSoldPpsf) : '—'}</span><span class="k">Median sold $/sqft</span></div>
            <div class="stat"><span class="v">${dd(snap.avgActiveDom)}</span><span class="k">Avg DOM, active</span></div>
            <div class="stat"><span class="v">${dd(snap.avgSoldDom)}</span><span class="k">Avg DOM, sold${snap.soldDomCount ? ` (${snap.soldDomCount})` : ''}</span></div>
            <div class="stat"><span class="v">${dd(s.arv.dom.avgDom)}</span><span class="k">Avg DOM, your comps</span></div>
            <div class="stat"><span class="v">${dd(s.arv.dom.avgDaysToPending)}</span><span class="k">Avg days to pending, comps</span></div>
          </div>
          <div class="small muted" style="margin-top:6px">Tip: pan the Zillow map around the subject with <b>Sold</b> and <b>For sale</b> filters to build this picture.</div>`
          : '<div class="small muted">Browse Zillow search results near the subject to collect market data.</div>'}
        </div>`;
    }

    function manualForm(kind) {
      const open = kind === 'subject' || ui.showManual;
      if (!open) return '';
      return `<div class="card">
        <div class="h">${kind === 'subject' ? 'Or enter the subject manually' : 'Add comp manually'}</div>
        <div class="grid2">
          <label class="f" style="grid-column:1/-1">Address<input data-m="address"></label>
          <label class="f">${kind === 'subject' ? 'List / asking price' : 'Sold price'}<input data-m="price"></label>
          ${kind === 'subject' ? '' : '<label class="f">Sold date<input type="date" data-m="soldDate"></label>'}
          <label class="f">Beds<input data-m="beds"></label>
          <label class="f">Baths<input data-m="baths"></label>
          <label class="f">Sqft<input data-m="sqft"></label>
          <label class="f">Year built<input data-m="yearBuilt"></label>
          <label class="f">Latitude<input data-m="lat"></label>
          <label class="f">Longitude<input data-m="lng"></label>
        </div>
        <div class="row" style="margin-top:8px"><span class="sp"></span>
          <button class="btn sm ${kind === 'subject' ? 'p' : 'b'}" data-act="manualAdd" data-kind="${kind}">${kind === 'subject' ? 'Set subject' : 'Add comp'}</button></div>
      </div>`;
    }

    function compsTab(s) {
      const ws = s.ws;
      const a = s.arv;
      const pool = s.poolCount;
      return `
        <div class="row" style="margin-bottom:8px">
          <button class="btn sm ${s.pickMode ? 'pick-on' : ''}" data-act="pick" title="Show sold homes from this Zillow search as green dots — click a dot to add it">${s.pickMode ? '● Picking…' : '◎ Pick on map'}</button>
          <button class="btn sm" data-act="suggest" ${ws.subject ? '' : 'disabled'} title="Auto-select the closest, most similar recent sales">✦ Auto-suggest</button>
          <button class="btn sm" data-act="toggleLink">🔗 Link</button>
          <button class="btn sm" data-act="toggleManual">✎ Manual</button>
        </div>
        ${s.pickMode ? `<div class="card small">
          <div class="row"><b>Map picker</b><span class="sp"></span><span class="muted">${pool} homes captured</span></div>
          <div class="row" style="margin-top:6px">
            <label class="row" style="gap:4px"><input type="checkbox" data-bind="ui.onlySold" data-type="bool" ${s.filters.onlySold ? 'checked' : ''}>Sold only</label>
            <label class="row" style="gap:4px">≤<input style="width:52px" data-bind="settings.maxDistanceMi" data-type="num" value="${s.settings.maxDistanceMi}">mi</label>
            <label class="row" style="gap:4px">≤<input style="width:44px" data-bind="settings.maxMonths" data-type="num" value="${s.settings.maxMonths}">mo</label>
          </div>
          <div class="muted" style="margin-top:4px">Green = sold, amber = other status. Click a numbered blue comp marker to remove it. Use Zillow's <b>Sold</b> filter to load sales.</div>
        </div>` : ''}
        ${ui.showLink ? `<div class="card"><div class="h">Add comp from Zillow link</div>
          <div class="row" style="flex-wrap:nowrap"><input data-link placeholder="https://www.zillow.com/homedetails/…_zpid/"><button class="btn sm b" data-act="addLink">Add</button></div></div>` : ''}
        ${manualForm('comp')}
        ${!ws.subject ? '<div class="warn">Set a subject property to see distances and adjustments.</div>' : ''}
        ${ws.comps.length === 0 ? `<div class="empty"><div style="font-size:28px">🏘️</div><b>No comps yet</b>
          <p class="small">Open sold homes and click <b>+ Add as Comp</b>, use the <b>+ Comp</b> buttons on search cards, or turn on the map picker.</p></div>` : ''}
        ${ws.comps.map((c, i) => compRow(c, i, a.comps[i], s)).join('')}
        ${ws.comps.length ? `<div class="row"><span class="sp"></span><button class="btn sm" data-act="clearComps">Remove all</button></div>` : ''}
      `;
    }

    function domLine(c, an, s) {
      const d = an ? an.dom : null;
      const p = an ? an.daysToPending : null;
      if (isNum(d) || isNum(p)) {
        return `⏱ DOM <b>${dd(d)}</b> · to pending <b>${dd(p)}</b>${c.listedDate ? ` <span class="muted">(listed ${date(c.listedDate)})</span>` : ''}`;
      }
      if (!c.historyChecked && s.historyBusy && c.url && c.historyStatus !== 'blocked') return '<span class="muted">⏱ Loading listing history…</span>';
      if (c.historyStatus === 'blocked')
        return `<span class="muted">⏱ Zillow blocked the history lookup — <a href="${esc(c.url)}" target="_blank">open listing</a> or </span><a href="#" data-act="retryHistory" data-id="${c.id}">retry</a>`;
      if (c.historyChecked || c.historyStatus) return '<span class="muted">⏱ No list date in history — add dates with ✎</span>';
      return '<span class="muted">⏱ DOM unknown — add list/pending dates with ✎</span>';
    }

    function compRow(c, i, an, s) {
      const cond = s.settings.conditionAdj;
      const editing = ui.editing[c.id];
      const p = an ? an.price : null;
      return `<div class="comp ${c.include === false ? 'off' : ''}">
        <div><div class="num">${i + 1}</div></div>
        <div style="min-width:0">
          <div class="row" style="flex-wrap:nowrap">
            <div style="font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1">${c.url ? `<a href="${esc(c.url)}" target="_blank">${esc(c.address || 'Comp')}</a>` : esc(c.address || 'Comp')}</div>
            <button class="ib" style="color:#64748b;font-size:13px" data-act="editComp" data-id="${c.id}" title="Edit">✎</button>
            <button class="ib" style="color:#b91c1c;font-size:13px" data-act="removeComp" data-id="${c.id}" title="Remove">✕</button>
          </div>
          <div class="small"><b>${money(p)}</b> ${c.soldDate ? '· ' + date(c.soldDate) : `· <span class="muted">${STATUS_LABEL[c.status] || 'no sale date'}</span>`}
            · ${c.beds ?? '—'}/${c.baths ?? '—'} · ${num(c.sqft)} sf · ${an && isNum(an.ppsf) ? '$' + Math.round(an.ppsf) + '/sf' : '—'}
            ${an && isNum(an.dist) ? '· ' + an.dist.toFixed(2) + ' mi' : ''}</div>
          <div class="small muted">Adjusted <b style="color:#0f172a">${money(an && an.adjusted)}</b> (${an && an.net >= 0 ? '+' : ''}${money(an && an.net)}) · weight ${an && an.include ? pct(an.weight, 0) : '—'}</div>
          <div class="small ${an && an.longDom ? 'neg' : ''}">${domLine(c, an, s)}</div>
          <div class="row" style="margin-top:4px">
            <select data-bind="comp:${c.id}.condition" data-type="text" style="width:auto;flex:1">
              <option value="renovated" ${c.condition === 'renovated' || !c.condition ? 'selected' : ''}>Renovated (${cond.renovated}%)</option>
              <option value="average" ${c.condition === 'average' ? 'selected' : ''}>Average (+${cond.average}%)</option>
              <option value="distressed" ${c.condition === 'distressed' ? 'selected' : ''}>Distressed (+${cond.distressed}%)</option>
            </select>
            <label class="small row" style="gap:3px"><input type="checkbox" data-bind="comp:${c.id}.include" data-type="bool" ${c.include !== false ? 'checked' : ''}>Use</label>
          </div>
          ${an && an.flags.length ? `<div>${an.flags.filter((f) => f !== 'excluded').map((f) => `<span class="flag">${esc(f)}</span>`).join('')}</div>` : ''}
          ${editing ? `<div class="grid" style="margin-top:6px">
            ${field('Comp price', `comp:${c.id}.compPrice`, isNum(c.compPrice) ? c.compPrice : p)}
            ${field('Sold date', `comp:${c.id}.soldDate`, c.soldDate, 'date', 'type="date"')}
            ${field('Sqft', `comp:${c.id}.sqft`, c.sqft)}
            ${field('Beds', `comp:${c.id}.beds`, c.beds)}
            ${field('Baths', `comp:${c.id}.baths`, c.baths)}
            ${field('Year', `comp:${c.id}.yearBuilt`, c.yearBuilt)}
            ${field('Listed date', `comp:${c.id}.listedDate`, c.listedDate, 'date', 'type="date"')}
            ${field('Pending date', `comp:${c.id}.pendingDate`, c.pendingDate, 'date', 'type="date"')}
            <label class="f" style="grid-column:1/-1">Notes<input data-bind="comp:${c.id}.notes" data-type="text" value="${esc(c.notes || '')}"></label>
          </div>` : ''}
        </div></div>`;
    }

    function arvTab(s) {
      const a = s.arv;
      const st = s.settings;
      const sub = s.ws.subject;
      if (!sub) return '<div class="empty"><b>Set a subject property first.</b></div>';
      const sq = CCX.calc.subjSqft(sub);
      const methodName = { weighted: 'Weighted adjusted', adjusted: 'Average adjusted', ppsfMedian: 'Median $/sqft', ppsfAvg: 'Average $/sqft' };
      return `
        <div class="card" style="text-align:center">
          <div class="muted small">Estimated ARV</div>
          <div class="big">${money(a.arv)}</div>
          <div class="small muted">Range ${money(a.low, { short: true })} – ${money(a.high, { short: true })} · ${a.used} comp${a.used === 1 ? '' : 's'}
            ${isNum(sq) && isNum(a.arv) ? ' · $' + Math.round(a.arv / sq) + '/sf' : ''}</div>
          <div style="margin-top:6px"><span class="badge ${a.confidence.label}">${a.confidence.label} confidence · ${a.confidence.score}</span></div>
          <div class="row" style="justify-content:center;margin-top:8px">
            <select data-bind="settings.arvMethod" data-type="text" style="width:auto">
              ${Object.entries(methodName).map(([k, l]) => `<option value="${k}" ${st.arvMethod === k ? 'selected' : ''}>${l}${isNum(a.byMethod[k]) ? ' — ' + money(a.byMethod[k], { short: true }) : ''}</option>`).join('')}
            </select>
          </div>
          ${isNum(a.listPrice) && isNum(a.arv) ? `<div class="small" style="margin-top:8px">List price ${money(a.listPrice)} = <b>${pct(a.listPct, 0)}</b> of ARV</div>` : ''}
        </div>
        ${a.warnings.map((w) => `<div class="warn">${esc(w)}</div>`).join('')}
        ${a.used ? `<div class="card">
          <div class="h">Days on market — chosen comps</div>
          <div class="grid2">
            <div class="stat"><span class="v">${dd(a.dom.avgDom)}</span><span class="k">Avg DOM (list → sold)${a.dom.domCount ? ` · ${a.dom.domCount} of ${a.used}` : ''}</span></div>
            <div class="stat"><span class="v">${dd(a.dom.avgDaysToPending)}</span><span class="k">Avg days to pending${a.dom.dtpCount ? ` · ${a.dom.dtpCount} of ${a.used}` : ''}</span></div>
          </div>
          ${s.historyBusy ? '<div class="small muted" style="margin-top:6px">Loading listing history for comps…</div>' : ''}
        </div>
        <div class="card"><div class="h">Comp weighting</div>
          <table><tr><th>#</th><th>Sale</th><th>Net adj</th><th>Adjusted</th><th>DOM</th><th>Pend</th><th>Wt</th></tr>
          ${a.comps.map((x, i) => `<tr style="${x.include ? '' : 'opacity:.45'}"><td>${i + 1}</td><td>${money(x.price, { short: true })}</td>
            <td>${money(x.net, { short: true })}</td><td><b>${money(x.adjusted, { short: true })}</b></td>
            <td class="${x.longDom ? 'neg' : ''}">${dd(x.dom)}</td><td class="${x.longDom ? 'neg' : ''}">${dd(x.daysToPending)}</td>
            <td>${x.include ? pct(x.weight, 0) : '—'}</td></tr>`).join('')}
          </table>
          <details><summary>Adjustment detail</summary>
            <table style="margin-top:6px"><tr><th>#</th><th>Sqft</th><th>Beds</th><th>Baths</th><th>Cond.</th><th>Gross</th></tr>
            ${a.comps.map((x, i) => `<tr style="${x.include ? '' : 'opacity:.45'}"><td>${i + 1}</td><td>${money(x.adj.sqft, { short: true })}</td><td>${money(x.adj.beds, { short: true })}</td>
              <td>${money(x.adj.baths, { short: true })}</td><td>${money(x.adj.condition, { short: true })}</td><td>${pct(x.grossPct, 0)}</td></tr>`).join('')}
            </table>
            <div class="small muted" style="margin-top:4px">Sqft adj ${money(a.sqftRate)}/sf · bed ${money(st.bedAdj)} · bath ${money(st.bathAdj)}. Change in Dashboard → Settings.</div>
          </details>
        </div>` : ''}
        <div class="row"><span class="sp"></span><button class="btn p" data-act="tab" data-tab="deals">Save report →</button></div>`;
    }

    function dealsTab(s) {
      const cur = s.deals.find((d) => d.id === s.ws.dealId);
      const statusOpts = (sel) => CCX.store.DEAL_STATUSES.map((x) => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
      const list = ui.statusFilter ? s.deals.filter((d) => d.status === ui.statusFilter) : s.deals;
      return `
        <div class="card">
          <div class="h">${cur ? 'Update saved report' : 'Save ARV report'}</div>
          ${!s.ws.subject ? '<div class="warn">Set a subject property first.</div>' : `
          <label class="f">Name<input data-save="name" value="${esc((cur && cur.name) || s.ws.subject.address || '')}"></label>
          <div class="grid2" style="margin-top:6px">
            <label class="f">Status<select data-save="status">${statusOpts((cur && cur.status) || 'Underwriting')}</select></label>
            <label class="f">ARV<input disabled value="${money(s.arv.arv)} · ${s.arv.used} comps"></label>
          </div>
          <label class="f" style="margin-top:6px">Notes<textarea data-save="notes" placeholder="Condition, comp reasoning, seller info…">${esc((cur && cur.notes) || '')}</textarea></label>
          <div class="row" style="margin-top:8px">
            <button class="btn p" data-act="saveDeal">${cur ? 'Update report' : 'Save report'}</button>
            ${cur ? '<button class="btn" data-act="saveDealNew">Save as new</button>' : ''}
            <span class="sp"></span>
            ${cur ? `<button class="btn sm" data-act="report" data-id="${cur.id}">📄 Comp report</button>` : ''}
          </div>`}
        </div>
        <div class="row" style="margin-bottom:8px"><div class="h" style="margin:0">Saved</div>
          <select data-act-change="statusFilter" style="width:auto;padding:3px 4px"><option value="">All</option>${CCX.store.DEAL_STATUSES.map((x) => `<option ${ui.statusFilter === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
          <span class="sp"></span>
          <button class="btn sm" data-act="newWorkspace">＋ New</button>
          <button class="btn sm b" data-act="dashboard">Dashboard ↗</button></div>
        ${list.length === 0 ? '<div class="empty small">No saved reports yet.</div>' : ''}
        ${list.slice(0, 20).map((d) => { const m = d.summary || {}; return `
          <div class="deal ${d.id === s.ws.dealId ? 'cur-deal' : ''}">
            <div class="row" style="flex-wrap:nowrap"><b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.name)}</b><span class="badge ${d.status === 'Offered' ? 'High' : ''}" style="${d.status === 'Offered' ? '' : 'background:#f1f5f9'}">${esc(d.status)}</span></div>
            <div class="small muted">ARV ${money(m.arv, { short: true })}${isNum(m.listPct) ? ` · list ${pct(m.listPct, 0)} of ARV` : ''} · ${(d.comps || []).length} comps${isNum(m.avgDom) ? ` · avg DOM ${Math.round(m.avgDom)}d` : ''} · ${date(d.updatedAt)}</div>
            <div class="row" style="margin-top:4px">
              <button class="btn sm" data-act="loadDeal" data-id="${d.id}" ${d.id === s.ws.dealId ? 'disabled' : ''}>${d.id === s.ws.dealId ? 'Loaded' : 'Load'}</button>
              <button class="btn sm" data-act="report" data-id="${d.id}">📄 Report</button>
              <span class="sp"></span>
              <button class="btn sm" data-act="deleteDeal" data-id="${d.id}" style="color:#b91c1c">Delete</button>
            </div>
          </div>`; }).join('')}`;
    }

    const toastHtml = () =>
      toastData ? `<div class="toast"><span class="sp">${esc(toastData.msg)}</span>${toastData.undo ? '<button data-act="undo">Undo</button>' : ''}</div>` : '';

    /* ---------------- events ---------------- */
    shadow.addEventListener('click', async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const id = el.dataset.id;
      try {
        switch (act) {
          case 'min': ui.min = !ui.min; persistUi(); render(); break;
          case 'tab': ui.tab = el.dataset.tab; persistUi(); render(); break;
          case 'setSubjectCurrent': await ctrl.setSubject(ctrl.state().current); toast('Subject set — pinned on the map'); break;
          case 'addCompCurrent': await ctrl.addComp(ctrl.state().current); toast('Comp added'); break;
          case 'recenter': ctrl.recenter(); break;
          case 'fit': ctrl.fit(); break;
          case 'clearSubject': if (confirm('Clear the subject property?')) await ctrl.updateWs((w) => { w.subject = null; }); break;
          case 'pick': ctrl.setPickMode(!ctrl.state().pickMode); break;
          case 'suggest': { const n = await ctrl.autoSuggest(); toast(n ? `Added ${n} suggested comp${n > 1 ? 's' : ''}` : 'No matching sold homes captured yet — browse Zillow with the Sold filter near the subject.'); break; }
          case 'toggleLink': ui.showLink = !ui.showLink; render(); break;
          case 'toggleManual': ui.showManual = !ui.showManual; render(); break;
          case 'addLink': {
            const inp = shadow.querySelector('[data-link]');
            el.disabled = true; el.textContent = '…';
            await ctrl.addByLink(inp.value.trim());
            ui.showLink = false; toast('Comp added from link');
            break;
          }
          case 'manualAdd': {
            const rec = {};
            shadow.querySelectorAll('[data-m]').forEach((i) => {
              const k = i.dataset.m;
              rec[k] = k === 'address' || k === 'soldDate' ? i.value.trim() || null : parseNum(i.value);
            });
            if (!rec.address) throw new Error('Address is required');
            await ctrl.addManual(rec, el.dataset.kind);
            ui.showManual = false; toast(el.dataset.kind === 'subject' ? 'Subject set' : 'Comp added');
            break;
          }
          case 'editComp': ui.editing[id] = !ui.editing[id]; render(); break;
          case 'removeComp': { const undo = await ctrl.removeComp(id); toast('Comp removed', undo); break; }
          case 'clearComps': if (confirm('Remove all comps?')) await ctrl.updateWs((w) => { w.comps = []; }); break;
          case 'undo': if (toastData && toastData.undo) await toastData.undo(); toastData = null; render(); break;
          case 'saveDeal':
          case 'saveDealNew': {
            const meta = {};
            shadow.querySelectorAll('[data-save]').forEach((i) => (meta[i.dataset.save] = i.value));
            const d = await ctrl.saveDeal(meta, act === 'saveDealNew');
            toast(`Saved “${d.name}”`);
            break;
          }
          case 'loadDeal': await ctrl.loadDeal(id); ui.tab = 'arv'; toast('Report loaded'); break;
          case 'retryHistory': e.preventDefault(); ctrl.retryHistory(id); break;
          case 'deleteDeal': if (confirm('Delete this saved report?')) { await ctrl.deleteDeal(id); toast('Report deleted'); } break;
          case 'report': ctrl.openDashboard(`report=${id}`); break;
          case 'dashboard': ctrl.openDashboard(''); break;
          case 'newWorkspace': if (confirm('Start a new blank ARV analysis? (Unsaved changes are lost.)')) await ctrl.newWorkspace(); ui.tab = 'subject'; render(); break;
        }
      } catch (err) {
        toast(err.message || String(err));
        if (act === 'addLink') render();
      }
    });

    shadow.addEventListener('change', async (e) => {
      const el = e.target;
      if (el.dataset && el.dataset.actChange === 'statusFilter') { ui.statusFilter = el.value || null; render(); return; }
      const bind = el.dataset && el.dataset.bind;
      if (!bind) return;
      const type = el.dataset.type;
      let val = type === 'bool' ? el.checked : type === 'num' ? parseNum(el.value) : el.value || null;
      if (type === 'date' && val) val = CCX.toISODate(val);
      try { await ctrl.bind(bind, val); } catch (err) { toast(err.message); }
    });

    // Drag by header
    shadow.addEventListener('mousedown', (e) => {
      const hdr = e.target.closest('[data-drag]');
      if (!hdr || e.target.closest('button')) return;
      const r = wrap.getBoundingClientRect();
      const ox = e.clientX - r.left;
      const oy = e.clientY - r.top;
      const move = (ev) => {
        wrap.style.left = Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - ox)) + 'px';
        wrap.style.top = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - oy)) + 'px';
        wrap.style.right = 'auto';
      };
      const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); persistUi(); };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
      e.preventDefault();
    });

    return { render, toast, host, setTab: (t) => { ui.tab = t; ui.min = false; persistUi(); render(); } };
  }

  CCX.createPanel = createPanel;
})(globalThis);
