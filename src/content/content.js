/*
 * CompCompass — content-script controller (isolated world).
 * Collects property data, owns the workspace, drives the panel, the map hook
 * and the "Subject / + Comp" buttons on Zillow search cards.
 */
(async function () {
  if (window.top !== window || window.__ccxContent) return;
  window.__ccxContent = true;
  const CCX = globalThis.CCX;
  const { store, calc, fmt } = CCX;

  /* ---------------- state ---------------- */
  const cache = new Map(); // zpid -> record
  let ws = await store.getWorkspace();
  let settings = await store.getSettings();
  let deals = await store.getDeals();
  let mapConnected = false;
  let pickMode = false;
  const filters = { onlySold: true };
  let currentZpid = CCX.zpidFromUrl(location.href);

  const addRecords = (list) => {
    let changed = false;
    for (const r of list || []) {
      if (!r || !r.zpid) continue;
      cache.set(r.zpid, CCX.mergeRecord(cache.get(r.zpid), r));
      changed = true;
    }
    return changed;
  };

  /* ---------------- data from the page ---------------- */
  function readNextData(doc = document) {
    const el = doc.getElementById('__NEXT_DATA__');
    if (!el) return [];
    try { return CCX.extractProperties(JSON.parse(el.textContent)); } catch (_) { return []; }
  }

  function readJsonLd(doc = document, zpid = currentZpid) {
    const out = [];
    doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      let data;
      try { data = JSON.parse(s.textContent); } catch (_) { return; }
      (Array.isArray(data) ? data : [data]).forEach((d) => {
        if (!d || !d.address || !zpid) return;
        if (!/Residence|House|Apartment|Product|Place/i.test(String(d['@type'] || ''))) return;
        const a = d.address;
        out.push({
          zpid,
          address: [a.streetAddress, a.addressLocality, [a.addressRegion, a.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', '),
          street: a.streetAddress, city: a.addressLocality, state: a.addressRegion, zip: a.postalCode,
          lat: d.geo ? fmt.parseNum(d.geo.latitude) : null,
          lng: d.geo ? fmt.parseNum(d.geo.longitude) : null,
          sqft: d.floorSize ? fmt.parseNum(d.floorSize.value) : null,
          url: d.url || null,
        });
      });
    });
    return out;
  }

  /** Last-resort scrape of the visible home summary. */
  function readDom(zpid) {
    if (!zpid) return null;
    const box = document.querySelector('[data-testid="home-details-summary-container"], [data-testid="home-details-chip-container"], .ds-summary-row, main') || document.body;
    const text = (box.innerText || '').slice(0, 5000);
    const m = (re) => { const x = text.match(re); return x ? fmt.parseNum(x[1]) : null; };
    const priceEl = document.querySelector('[data-testid="price"], .ds-summary-row span');
    const h1 = document.querySelector('h1');
    const rec = {
      zpid,
      address: h1 ? h1.innerText.replace(/\s+/g, ' ').trim() : null,
      price: priceEl ? fmt.parseNum(priceEl.innerText) : m(/\$([\d,]+)/),
      beds: m(/([\d.]+)\s*(?:bd|beds?)\b/i),
      baths: m(/([\d.]+)\s*(?:ba|baths?)\b/i),
      sqft: m(/([\d,]+)\s*(?:sqft|sq\.?\s?ft)/i),
      status: /\bsold\b/i.test(text.slice(0, 400)) ? 'sold' : null,
    };
    return rec.address || rec.price ? rec : null;
  }

  function harvestPage() {
    let changed = addRecords(readNextData());
    changed = addRecords(readJsonLd()) || changed;
    return changed;
  }

  /** Fetch a Zillow listing URL (same-origin) and parse it. */
  async function fetchListing(url, { needHistory = false } = {}) {
    const zpid = CCX.zpidFromUrl(url);
    if (!zpid) throw new Error('That does not look like a Zillow home link (needs “…_zpid”).');
    const c = cache.get(zpid);
    if (c && c.lat != null && c.sqft != null && (!needHistory || c.historyChecked)) return c;
    const res = await fetch(new URL(url, location.href).href, { credentials: 'include' });
    if (!res.ok) throw new Error(`Zillow returned ${res.status}. Open the listing and use “Add as Comp”.`);
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    addRecords(readNextData(doc));
    addRecords(readJsonLd(doc, zpid));
    const rec = cache.get(zpid);
    if (!rec) throw new Error('Zillow did not return listing data (possibly a captcha). Open the listing and use “Add as Comp”.');
    return rec;
  }

  /* ---------------- derived state for the panel ---------------- */
  function currentRecord() {
    if (!currentZpid) return null;
    let r = cache.get(currentZpid);
    if (!r || !r.address) {
      const d = readDom(currentZpid);
      if (d) r = CCX.mergeRecord(d, r || {});
    }
    return r || null;
  }

  function poolRecords() {
    const s = ws.subject;
    const maxMi = Math.max(settings.maxDistanceMi * 2, 1);
    let list = [...cache.values()].filter((r) => typeof r.lat === 'number' && typeof r.lng === 'number');
    if (filters.onlySold) list = list.filter((r) => r.status === 'sold');
    if (s && typeof s.lat === 'number') {
      list = list.filter((r) => { const d = calc.distanceMi(s, r); return d == null || d <= maxMi; });
      if (filters.onlySold && settings.maxMonths) {
        list = list.filter((r) => { const m = fmt.monthsAgo(r.soldDate); return m == null || m <= settings.maxMonths; });
      }
    }
    return list.slice(0, 600);
  }

  function state() {
    const arv = calc.computeArv(ws.subject, ws.comps, settings);
    const market = calc.marketSnapshot([...cache.values()], ws.subject, settings.maxDistanceMi);
    return {
      ws, settings, deals, arv, market, mapConnected, pickMode, filters, historyBusy: historyQueue.size,
      current: currentRecord(),
      poolCount: poolRecords().length,
    };
  }

  /* ---------------- talking to the MAIN-world hook ---------------- */
  const toHook = (type, payload) => window.postMessage({ source: 'ccx-content', type, payload }, location.origin);
  const slim = (r) => r && { zpid: r.zpid, id: r.id, lat: r.lat, lng: r.lng, address: r.address, price: calc.compPrice(r), soldPrice: r.soldPrice, soldDate: r.soldDate, beds: r.beds, baths: r.baths, sqft: r.sqft, status: r.status, include: r.include };
  function pushMapState() {
    toHook('state', {
      subject: slim(ws.subject),
      comps: ws.comps.map(slim),
      pool: pickMode ? poolRecords().map(slim) : [],
      pickMode,
      showRadius: !!settings.showRadius,
      radiiMi: settings.radiiMi,
    });
  }

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'ccx-hook') return;
    const { type, payload } = e.data;
    if (type === 'properties') {
      if (addRecords(payload.props)) { syncCompHistory(); scheduleRender(); }
    } else if (type === 'mapStatus') {
      mapConnected = !!payload.connected;
      pushMapState();
      scheduleRender();
    } else if (type === 'markerClick') {
      if (payload.kind === 'pool') {
        const r = cache.get(payload.zpid);
        if (r) { await ctrl.addComp(r); panel.toast(`Comp added: ${r.address || r.zpid}`); }
      } else if (payload.kind === 'comp') {
        const c = ws.comps.find((x) => x.id === payload.id || x.zpid === payload.zpid);
        if (c) { const undo = await ctrl.removeComp(c.id); panel.toast('Comp removed', undo); }
      } else if (payload.kind === 'subject') {
        panel.setTab('subject');
      }
    }
  });

  /* ---------------- actions ---------------- */
  const save = async (mut) => {
    ws = await store.updateWorkspace(mut);
    afterChange();
    return ws;
  };

  const ctrl = {
    state,
    updateWs: save,
    async setSubject(rec) {
      if (!rec) throw new Error('No property data on this page yet — wait for it to load.');
      await save((w) => {
        w.subject = { ...rec, sqftOverride: null };
        w.comps = w.comps.filter((c) => c.zpid !== rec.zpid);
      });
      ctrl.recenter();
    },
    async addComp(rec) {
      if (!rec) throw new Error('No property data on this page yet.');
      if (ws.subject && ws.subject.zpid === rec.zpid) throw new Error('That is the subject property.');
      if (ws.comps.some((c) => c.zpid === rec.zpid)) throw new Error('Already in your comps.');
      await save((w) => { w.comps.push({ ...rec, id: fmt.uid(), include: true, condition: 'renovated', compPrice: null, notes: '', addedAt: Date.now() }); });
      queueHistory();
    },
    async removeComp(id) {
      const idx = ws.comps.findIndex((c) => c.id === id);
      if (idx < 0) return null;
      const removed = ws.comps[idx];
      await save((w) => { w.comps = w.comps.filter((c) => c.id !== id); });
      return () => save((w) => { w.comps.splice(Math.min(idx, w.comps.length), 0, removed); });
    },
    async addByLink(url) {
      const rec = await fetchListing(url);
      await ctrl.addComp(rec);
    },
    async addManual(rec, kind) {
      const r = { ...rec, zpid: 'manual-' + fmt.uid(), status: kind === 'subject' ? 'active' : 'sold', manual: true };
      if (kind === 'subject') return ctrl.setSubject(r);
      r.soldPrice = r.price;
      return ctrl.addComp(r);
    },
    async autoSuggest(limit = 5) {
      const s = ws.subject;
      if (!s) return 0;
      const sSq = calc.subjSqft(s);
      const have = new Set([s.zpid, ...ws.comps.map((c) => c.zpid)]);
      const cands = [...cache.values()]
        .filter((r) => r.status === 'sold' && !have.has(r.zpid) && calc.compPrice(r) > 0)
        .map((r) => {
          const d = calc.distanceMi(s, r);
          const m = fmt.monthsAgo(r.soldDate);
          const sz = fmt.isNum(sSq) && fmt.isNum(r.sqft) ? Math.abs(r.sqft - sSq) / sSq : null;
          return { r, d, m, sz };
        })
        .filter((x) => (x.d == null || x.d <= settings.maxDistanceMi) && (x.m == null || x.m <= settings.maxMonths) && (x.sz == null || x.sz <= settings.sqftTolerancePct / 100))
        .map((x) => ({ ...x, score: (x.d ?? 0.75) / settings.maxDistanceMi + (x.m ?? 4) / settings.maxMonths + (x.sz ?? 0.15) * 3 + Math.abs((x.r.beds ?? s.beds ?? 0) - (s.beds ?? 0)) * 0.3 }))
        .sort((a, b) => a.score - b.score)
        .slice(0, Math.max(3, limit - ws.comps.filter((c) => c.include !== false).length));
      if (!cands.length) return 0;
      await save((w) => {
        cands.forEach(({ r }) => w.comps.push({ ...r, id: fmt.uid(), include: true, condition: 'renovated', compPrice: null, notes: 'auto-suggested', addedAt: Date.now() }));
      });
      queueHistory();
      return cands.length;
    },
    async bind(path, val) {
      if (path.startsWith('settings.')) {
        const k = path.slice(9);
        settings = { ...settings, [k]: val };
        await store.saveSettings(settings);
        afterChange();
      } else if (path.startsWith('ui.')) {
        filters[path.slice(3)] = val;
        afterChange();
      } else if (path.startsWith('subject.')) {
        await save((w) => { if (w.subject) w.subject[path.slice(8)] = val; });
      } else if (path.startsWith('comp:')) {
        const [, id, k] = path.match(/^comp:([^.]+)\.(.+)$/);
        await save((w) => { const c = w.comps.find((x) => x.id === id); if (c) c[k] = val; });
      }
    },
    setPickMode(on) {
      pickMode = on;
      if (on && !mapConnected) panel.toast('Open a Zillow search/map page to pick comps on the map.');
      afterChange();
    },
    async retryHistory(id) {
      await save((w) => { const c = w.comps.find((x) => x.id === id); if (c) delete c.historyStatus; });
      queueHistory();
    },
    recenter: () => toHook('recenter'),
    fit: () => toHook('fit'),
    async saveDeal(meta, asNew) {
      const d = await store.saveDealFromWorkspace(meta, asNew);
      deals = await store.getDeals();
      ws = await store.getWorkspace();
      afterChange();
      return d;
    },
    async loadDeal(id) {
      await store.loadDealIntoWorkspace(id);
      ws = await store.getWorkspace();
      afterChange();
      ctrl.fit();
      queueHistory();
    },
    async deleteDeal(id) {
      await store.deleteDeal(id);
      deals = await store.getDeals();
      ws = await store.getWorkspace();
      afterChange();
    },
    async newWorkspace() {
      await store.resetWorkspace();
      ws = await store.getWorkspace();
      afterChange();
    },
    openDashboard: (hash) => chrome.runtime.sendMessage({ type: 'openDashboard', hash }),
  };

  /* ---------------- listing history (DOM / days to pending) ---------------- */
  const HISTORY_FIELDS = ['listedDate', 'pendingDate', 'soldDate', 'historyChecked'];
  const historyQueue = new Set(); // zpids waiting for a background fetch
  let historyRunning = false;

  /** Copy history dates from the cache onto comps that are still missing them. */
  function syncCompHistory() {
    const patches = ws.comps
      .filter((c) => !c.historyChecked && cache.get(c.zpid) && cache.get(c.zpid).historyChecked)
      .map((c) => [c.id, cache.get(c.zpid)]);
    if (!patches.length) return;
    save((w) => {
      patches.forEach(([id, r]) => {
        const c = w.comps.find((x) => x.id === id);
        if (!c) return;
        HISTORY_FIELDS.forEach((k) => { if (r[k] != null && (k !== 'soldDate' || !c.soldDate)) c[k] = r[k]; });
        c.historyStatus = 'ok';
      });
    });
  }

  /** Fetch listing pages, one at a time, for comps without sale-cycle dates. */
  function queueHistory() {
    syncCompHistory();
    ws.comps
      .filter((c) => !c.historyChecked && !c.manual && c.url && c.historyStatus !== 'blocked')
      .forEach((c) => historyQueue.add(c.zpid));
    runHistoryQueue();
  }

  async function runHistoryQueue() {
    if (historyRunning) return;
    historyRunning = true;
    scheduleRender();
    while (historyQueue.size) {
      const zpid = historyQueue.values().next().value;
      historyQueue.delete(zpid);
      const comp = ws.comps.find((c) => c.zpid === zpid);
      if (!comp || comp.historyChecked) continue;
      let status = 'ok';
      try {
        const r = await fetchListing(comp.url, { needHistory: true });
        if (!r.historyChecked) status = 'missing';
      } catch (_) {
        status = 'blocked';
      }
      if (status === 'ok') syncCompHistory();
      else await save((w) => { const c = w.comps.find((x) => x.zpid === zpid); if (c) c.historyStatus = status; });
      await new Promise((res) => setTimeout(res, 1200)); // be gentle with Zillow
    }
    historyRunning = false;
    scheduleRender();
  }

  /* ---------------- rendering ---------------- */
  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      panel.render();
      decorateCards();
      if (pickMode) pushMapState();
    });
  }
  function afterChange() {
    pushMapState();
    scheduleRender();
  }

  /* ---------------- buttons on Zillow search result cards ---------------- */
  const CARD_CSS = `
  .ccx-cardbar{position:absolute;top:8px;right:8px;z-index:20;display:flex;gap:4px}
  .ccx-cardbar button{font:600 11px/1 -apple-system,Segoe UI,Roboto,sans-serif;border:0;border-radius:6px;padding:5px 7px;cursor:pointer;color:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35)}
  .ccx-cardbar .s{background:#dc2626}.ccx-cardbar .c{background:#1d4ed8}
  .ccx-cardbar button.on{background:#16a34a}`;
  const styleEl = document.createElement('style');
  styleEl.textContent = CARD_CSS;
  document.documentElement.appendChild(styleEl);

  function cardRecord(card, zpid) {
    const cached = cache.get(zpid);
    if (cached && cached.lat != null) return cached;
    const text = card.innerText || '';
    const pn = (re) => { const m = text.match(re); return m ? fmt.parseNum(m[1]) : null; };
    const addr = card.querySelector('address');
    const link = card.querySelector('a[href*="_zpid"]');
    return CCX.mergeRecord(
      {
        zpid,
        address: addr ? addr.innerText.trim() : null,
        price: pn(/\$([\d,.]+[KM]?)/),
        beds: pn(/([\d.]+)\s*bds?\b/i),
        baths: pn(/([\d.]+)\s*ba\b/i),
        sqft: pn(/([\d,]+)\s*sqft/i),
        status: /\bsold\b/i.test(text) ? 'sold' : null,
        url: link ? link.href : null,
      },
      cached || {}
    );
  }

  function decorateCards() {
    const links = document.querySelectorAll('article a[href*="_zpid"], li a[data-test="property-card-link"]');
    const seen = new Set();
    links.forEach((a) => {
      const card = a.closest('article') || a.closest('li');
      if (!card || seen.has(card)) return;
      seen.add(card);
      const zpid = CCX.zpidFromUrl(a.getAttribute('href'));
      if (!zpid) return;
      let bar = card.querySelector(':scope .ccx-cardbar');
      const isSubj = ws.subject && ws.subject.zpid === zpid;
      const isComp = ws.comps.some((c) => c.zpid === zpid);
      const sig = `${zpid}|${isSubj}|${isComp}`;
      if (bar && bar.dataset.sig === sig) return;
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'ccx-cardbar';
        if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
        card.appendChild(bar);
        bar.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const b = e.target.closest('button');
          if (!b) return;
          const z = bar.dataset.zpid;
          let rec = cardRecord(card, z);
          try {
            if (rec.lat == null && rec.url) rec = await fetchListing(rec.url).catch(() => rec);
            if (b.dataset.k === 's') { await ctrl.setSubject(rec); panel.toast('Subject set'); }
            else if (isCompNow(z)) { const c = ws.comps.find((x) => x.zpid === z); const undo = await ctrl.removeComp(c.id); panel.toast('Comp removed', undo); }
            else { await ctrl.addComp(rec); panel.toast('Comp added'); }
          } catch (err) { panel.toast(err.message); }
        }, true);
      }
      bar.dataset.zpid = zpid;
      bar.dataset.sig = sig;
      bar.innerHTML = `<button class="s ${isSubj ? 'on' : ''}" data-k="s" title="Set as subject">${isSubj ? '✓ Subject' : '◉ Subject'}</button>` +
        (isSubj ? '' : `<button class="c ${isComp ? 'on' : ''}" data-k="c" title="${isComp ? 'Remove from comps' : 'Add as comp'}">${isComp ? '✓ Comp' : '+ Comp'}</button>`);
    });
  }
  const isCompNow = (z) => ws.comps.some((c) => c.zpid === z);

  /* ---------------- boot ---------------- */
  const panel = CCX.createPanel(ctrl);
  harvestPage();
  panel.render();
  pushMapState();
  toHook('ping');
  queueHistory();

  // Keep in sync with other tabs / the dashboard.
  store.onChange(async (ch) => {
    if (ch.workspace) ws = await store.getWorkspace();
    if (ch.settings) settings = await store.getSettings();
    if (ch.deals) deals = await store.getDeals();
    if (ch.workspace || ch.settings || ch.deals) afterChange();
  });

  // Zillow is a SPA — watch for URL changes and new DOM.
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      currentZpid = CCX.zpidFromUrl(lastUrl);
      harvestPage();
      syncCompHistory();
      scheduleRender();
      // Details often arrive a moment later; if still missing, fetch the page.
      if (currentZpid && !(cache.get(currentZpid) || {}).lat) {
        const z = currentZpid;
        setTimeout(() => {
          if (z === currentZpid && !(cache.get(z) || {}).lat) fetchListing(location.href).then(scheduleRender).catch(() => {});
        }, 2500);
      }
    }
  }, 500);
  let moTimer = null;
  new MutationObserver(() => {
    clearTimeout(moTimer);
    moTimer = setTimeout(decorateCards, 400);
  }).observe(document.body, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'showPanel') panel.setTab(msg.tab || 'subject');
  });
})();
