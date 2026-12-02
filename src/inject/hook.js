/*
 * CompCompass — runs in the page's MAIN world at document_start.
 *
 * 1. Wraps fetch/XHR so every JSON response Zillow loads (search results,
 *    home details, GraphQL) is scanned for property records, which are
 *    forwarded to the content script.
 * 2. Finds Zillow's Google Map instance by wrapping google.maps.Map prototype
 *    methods, then draws our markers (subject, comps, pickable sold homes)
 *    and radius rings with a native OverlayView so they pan/zoom in sync.
 *
 * Talks to the content script with window.postMessage:
 *   out: {source:'ccx-hook', type:'properties'|'mapStatus'|'markerClick', payload}
 *   in : {source:'ccx-content', type:'state'|'recenter'|'fit', payload}
 */
(function () {
  if (window.__ccxHook) return;
  window.__ccxHook = true;

  const OUT = 'ccx-hook';
  const IN = 'ccx-content';
  const post = (type, payload) => {
    try { window.postMessage({ source: OUT, type, payload }, location.origin); } catch (_) {}
  };

  /* ------------------------------------------------------------------ */
  /* 1. Network capture                                                  */
  /* ------------------------------------------------------------------ */
  const sameOrigin = (url) => {
    try { return new URL(url, location.href).origin === location.origin; } catch (_) { return false; }
  };
  const scan = (data, url) => {
    try {
      const props = window.CCX.extractProperties(data);
      if (props.length) post('properties', { props, url: String(url || '').slice(0, 200) });
    } catch (_) {}
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function (...args) {
      const p = origFetch.apply(this, args);
      p.then((res) => {
        try {
          const url = res.url || (typeof args[0] === 'string' ? args[0] : args[0] && args[0].url);
          const ct = res.headers.get('content-type') || '';
          if (sameOrigin(url) && ct.includes('json')) res.clone().json().then((d) => scan(d, url)).catch(() => {});
        } catch (_) {}
      }).catch(() => {});
      return p;
    };
  }

  const XO = XMLHttpRequest.prototype.open;
  const XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ccxUrl = url;
    return XO.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    if (sameOrigin(this.__ccxUrl)) {
      this.addEventListener('load', () => {
        try {
          const ct = this.getResponseHeader('content-type') || '';
          if (!ct.includes('json')) return;
          if (this.responseType === 'json') scan(this.response, this.__ccxUrl);
          else if (this.responseType === '' || this.responseType === 'text') scan(JSON.parse(this.responseText), this.__ccxUrl);
        } catch (_) {}
      });
    }
    return XS.apply(this, args);
  };

  /* ------------------------------------------------------------------ */
  /* 2. Google Maps overlay                                              */
  /* ------------------------------------------------------------------ */
  const maps = new Set();
  const overlays = new Map(); // map -> {overlay, circles: []}
  let state = { subject: null, comps: [], pool: [], pickMode: false, radiiMi: [], showRadius: true };
  let OverlayClass = null;
  let patched = false;

  const css = `
  .ccx-layer{position:absolute;left:0;top:0;width:0;height:0}
  .ccx-m{position:absolute;transform:translate(-50%,-50%);font:600 11px/1 -apple-system,Segoe UI,Roboto,sans-serif;cursor:pointer;user-select:none;z-index:1}
  .ccx-m:hover{z-index:5}
  .ccx-subj{width:30px;height:30px;transform:translate(-50%,-100%);z-index:4}
  .ccx-subj svg{display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
  .ccx-comp{min-width:22px;height:22px;padding:0 4px;box-sizing:border-box;border-radius:11px;background:#1d4ed8;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.5);z-index:3}
  .ccx-comp.ccx-off{background:#94a3b8}
  .ccx-pool{width:12px;height:12px;border-radius:50%;background:#16a34a;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.35);z-index:2}
  .ccx-pool.ccx-other{background:#f59e0b}
  .ccx-pool:hover{transform:translate(-50%,-50%) scale(1.5)}
  .ccx-tip{display:none;position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);background:#0f172a;color:#fff;padding:6px 8px;border-radius:6px;white-space:nowrap;font-weight:500;font-size:11px;line-height:1.35;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.35)}
  .ccx-m:hover .ccx-tip{display:block}
  .ccx-tip b{font-weight:700}`;
  const injectCss = () => {
    if (document.getElementById('ccx-hook-css')) return;
    const s = document.createElement('style');
    s.id = 'ccx-hook-css';
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  };

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const money = (v) => (typeof v === 'number' && isFinite(v) ? '$' + Math.round(v).toLocaleString('en-US') : '—');
  const tipHtml = (r, extra) =>
    `<div class="ccx-tip">${extra ? `<b>${esc(extra)}</b><br>` : ''}${esc(r.address || 'zpid ' + r.zpid)}<br>` +
    `${money(r.soldPrice || r.price)}${r.soldDate ? ' · sold ' + esc(r.soldDate) : ''}<br>` +
    `${r.beds ?? '—'} bd · ${r.baths ?? '—'} ba · ${r.sqft ? r.sqft.toLocaleString('en-US') + ' sqft' : '— sqft'}</div>`;

  const SUBJ_SVG =
    '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M12 1C7.6 1 4 4.6 4 9c0 6 8 14 8 14s8-8 8-14c0-4.4-3.6-8-8-8z" fill="#dc2626" stroke="#fff" stroke-width="1.5"/><path d="M12 5.2l3.9 3.2v4.4h-2.6v-2.6h-2.6v2.6H8.1V8.4z" fill="#fff"/></svg>';

  function makeOverlayClass(g) {
    return class CcxOverlay extends g.OverlayView {
      constructor(map) {
        super();
        this.layer = document.createElement('div');
        this.layer.className = 'ccx-layer';
        if (g.OverlayView.preventMapHitsAndGesturesFrom) g.OverlayView.preventMapHitsAndGesturesFrom(this.layer);
        this.setMap(map);
      }
      onAdd() {
        const panes = this.getPanes();
        (panes.overlayMouseTarget || panes.floatPane).appendChild(this.layer);
      }
      onRemove() { this.layer.remove(); }
      draw() { renderLayer(this); }
    };
  }

  function renderLayer(ov) {
    const g = window.google && window.google.maps;
    const proj = ov.getProjection && ov.getProjection();
    if (!g || !proj) return;
    const frag = document.createDocumentFragment();
    const place = (rec, cls, html, kind) => {
      if (typeof rec.lat !== 'number' || typeof rec.lng !== 'number') return;
      const pt = proj.fromLatLngToDivPixel(new g.LatLng(rec.lat, rec.lng));
      if (!pt) return;
      const el = document.createElement('div');
      el.className = 'ccx-m ' + cls;
      el.style.left = pt.x + 'px';
      el.style.top = pt.y + 'px';
      el.innerHTML = html;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        post('markerClick', { kind, zpid: rec.zpid, id: rec.id });
      });
      frag.appendChild(el);
    };

    const compZpids = new Set(state.comps.map((c) => c.zpid));
    const subjZ = state.subject && state.subject.zpid;
    if (state.pickMode) {
      state.pool.forEach((r) => {
        if (compZpids.has(r.zpid) || r.zpid === subjZ) return;
        place(r, 'ccx-pool' + (r.status === 'sold' ? '' : ' ccx-other'), tipHtml(r, 'Click to add as comp'), 'pool');
      });
    }
    state.comps.forEach((c, i) =>
      place(c, 'ccx-comp' + (c.include === false ? ' ccx-off' : ''), `${i + 1}${tipHtml(c, `Comp #${i + 1} — click to remove`)}`, 'comp')
    );
    if (state.subject) place(state.subject, 'ccx-subj', SUBJ_SVG + tipHtml(state.subject, 'Subject property'), 'subject');
    ov.layer.replaceChildren(frag);
  }

  function syncCircles(map, entry) {
    const g = window.google.maps;
    entry.circles.forEach((c) => c.setMap(null));
    entry.circles = [];
    const s = state.subject;
    if (!s || !state.showRadius || typeof s.lat !== 'number' || !g.Circle) return;
    (state.radiiMi || []).forEach((mi, i) => {
      entry.circles.push(
        new g.Circle({
          map,
          center: { lat: s.lat, lng: s.lng },
          radius: mi * 1609.344,
          clickable: false,
          strokeColor: '#dc2626',
          strokeOpacity: 0.8 - i * 0.2,
          strokeWeight: 2,
          fillColor: '#dc2626',
          fillOpacity: i === 0 ? 0.06 : 0.02,
        })
      );
    });
  }

  function attach(map) {
    const g = window.google && window.google.maps;
    if (!g || !g.OverlayView || overlays.has(map)) return;
    injectCss();
    OverlayClass = OverlayClass || makeOverlayClass(g);
    const entry = { overlay: new OverlayClass(map), circles: [] };
    overlays.set(map, entry);
    syncCircles(map, entry);
    post('mapStatus', { connected: true, count: overlays.size });
  }

  function registerMap(m) {
    if (!m || maps.has(m)) return;
    maps.add(m);
    setTimeout(() => attach(m), 0);
  }

  function primaryMap() {
    let best = null;
    let bestArea = 0;
    maps.forEach((m) => {
      try {
        const d = m.getDiv();
        if (!d || !d.isConnected) return;
        const r = d.getBoundingClientRect();
        const a = r.width * r.height;
        if (a > bestArea) { bestArea = a; best = m; }
      } catch (_) {}
    });
    return best;
  }

  function patchMaps() {
    const g = window.google && window.google.maps;
    if (!g || !g.Map || !g.Map.prototype || patched) return !!patched;
    patched = true;
    const P = g.Map.prototype;
    ['getBounds', 'getZoom', 'getCenter', 'setCenter', 'setZoom', 'fitBounds', 'panTo', 'panBy', 'setOptions', 'getDiv', 'getProjection', 'setValues', 'get', 'set'].forEach((name) => {
      const orig = P[name];
      if (typeof orig !== 'function' || orig.__ccx) return;
      const wrapped = function (...a) {
        registerMap(this);
        return orig.apply(this, a);
      };
      wrapped.__ccx = true;
      P[name] = wrapped;
    });
    const ev = g.event;
    if (ev) {
      ['addListener', 'addListenerOnce'].forEach((name) => {
        const orig = ev[name];
        if (typeof orig !== 'function' || orig.__ccx) return;
        const wrapped = function (inst, ...a) {
          try { if (inst instanceof g.Map) registerMap(inst); } catch (_) {}
          return orig.call(this, inst, ...a);
        };
        wrapped.__ccx = true;
        ev[name] = wrapped;
      });
    }
    return true;
  }

  // google.maps loads asynchronously; poll briefly then slowly forever (SPA nav).
  let tries = 0;
  const poll = () => {
    if (patchMaps()) return;
    tries++;
    setTimeout(poll, tries < 120 ? 250 : 2000);
  };
  poll();

  function redraw() {
    overlays.forEach((entry, map) => {
      try {
        entry.overlay.draw();
        syncCircles(map, entry);
      } catch (_) {}
    });
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== IN) return;
    const { type, payload } = e.data;
    const g = window.google && window.google.maps;
    if (type === 'state') {
      state = { ...state, ...payload };
      redraw();
    } else if (type === 'ping') {
      post('mapStatus', { connected: overlays.size > 0, count: overlays.size });
    } else if (type === 'recenter' && g) {
      const m = primaryMap();
      const s = state.subject;
      if (m && s && typeof s.lat === 'number') {
        m.panTo({ lat: s.lat, lng: s.lng });
        if ((m.getZoom() || 0) < 15) m.setZoom(15);
      }
    } else if (type === 'fit' && g) {
      const m = primaryMap();
      const pts = [state.subject, ...state.comps].filter((r) => r && typeof r.lat === 'number');
      if (m && pts.length) {
        const b = new g.LatLngBounds();
        pts.forEach((r) => b.extend({ lat: r.lat, lng: r.lng }));
        if (pts.length === 1) m.panTo(b.getCenter());
        else m.fitBounds(b, 60);
      }
    }
  });
})();
