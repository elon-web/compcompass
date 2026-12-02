// End-to-end test: loads the unpacked extension in Chromium and serves mock
// Zillow pages (routed on https://www.zillow.com) with a stub google.maps.
// Run: node test/e2e.js [screenshotDir]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert/strict');

const EXT = path.resolve(__dirname, '..');
const SHOTS = process.argv[2] || path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const day = (iso) => Date.parse(iso);
const homes = [
  { zpid: 555, addr: ['9 Elm St', 'Orlando', 'FL', '32801'], lat: 28.5400, lng: -81.3800, price: 185000, beds: 3, baths: 2, sqft: 1500, status: 'FOR_SALE', text: 'House for sale', year: 1978 },
  { zpid: 1001, addr: ['1 Oak St', 'Orlando', 'FL', '32801'], lat: 28.5445, lng: -81.3790, price: 300000, beds: 3, baths: 2, sqft: 1500, status: 'RECENTLY_SOLD', text: 'Sold', sold: day('2026-10-01'), year: 1980 },
  { zpid: 1004, addr: ['4 Pine Ave', 'Orlando', 'FL', '32801'], lat: 28.5355, lng: -81.3850, price: 320000, beds: 3, baths: 2, sqft: 1600, status: 'RECENTLY_SOLD', text: 'Sold', sold: day('2026-09-12'), year: 1985 },
  { zpid: 1005, addr: ['5 Birch Ln', 'Orlando', 'FL', '32803'], lat: 28.5480, lng: -81.3720, price: 272000, beds: 2, baths: 2, sqft: 1400, status: 'RECENTLY_SOLD', text: 'Sold', sold: day('2026-08-20'), year: 1975, dom: 160, dtp: 120 },
  { zpid: 1006, addr: ['6 Maple Dr', 'Orlando', 'FL', '32803'], lat: 28.5330, lng: -81.3760, price: 305000, beds: 3, baths: 2.5, sqft: 1550, status: 'RECENTLY_SOLD', text: 'Sold', sold: day('2026-07-15'), year: 1990 },
  { zpid: 1002, addr: ['2 Cedar Ct', 'Orlando', 'FL', '32801'], lat: 28.5420, lng: -81.3830, price: 289000, beds: 3, baths: 2, sqft: 1450, status: 'FOR_SALE', text: 'Pending' },
  { zpid: 1003, addr: ['3 Palm Way', 'Orlando', 'FL', '32801'], lat: 28.5390, lng: -81.3740, price: 315000, beds: 4, baths: 2, sqft: 1700, status: 'FOR_SALE', text: 'House for sale' },
];
const url = (h) => `/homedetails/${h.addr[0].replace(/ /g, '-')}-${h.addr[1]}-${h.addr[2]}-${h.addr[3]}/${h.zpid}_zpid/`;
const listResult = (h) => ({
  zpid: String(h.zpid), statusType: h.status === 'RECENTLY_SOLD' ? 'SOLD' : 'FOR_SALE', statusText: h.text,
  unformattedPrice: h.price, price: '$' + h.price.toLocaleString(), address: h.addr[0] + ', ' + h.addr.slice(1, 3).join(', ') + ' ' + h.addr[3],
  beds: h.beds, baths: h.baths, area: h.sqft, latLong: { latitude: h.lat, longitude: h.lng }, detailUrl: url(h),
  hdpData: { homeInfo: { zpid: h.zpid, homeStatus: h.status, dateSold: h.sold || null, yearBuilt: h.year, livingArea: h.sqft, daysOnZillow: 12 } },
});

const FAKE_MAPS = `
(function(){
  window.google = window.google || {};
  setTimeout(function(){
    const gm = window.google.maps = {};
    class MVC { set(k,v){ this['_'+k]=v; } get(k){ return this['_'+k]; } }
    gm.LatLng = class { constructor(a,b){ this.a=a; this.b=b; } lat(){ return this.a; } lng(){ return this.b; } };
    gm.LatLngBounds = class { constructor(){ this.p=[]; } extend(x){ this.p.push(x); } getCenter(){ const n=this.p.length; return { lat:this.p.reduce((s,x)=>s+x.lat,0)/n, lng:this.p.reduce((s,x)=>s+x.lng,0)/n }; } };
    gm.Map = class extends MVC {
      constructor(div, o){ super(); this.div=div; this.c=o.center; this.z=o.zoom; this.ovs=[];
        const pane=document.createElement('div'); pane.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%'; div.appendChild(pane); this.pane=pane; }
      getDiv(){ return this.div; } getZoom(){ return this.z; } setZoom(z){ this.z=z; this.r(); }
      getCenter(){ return new gm.LatLng(this.c.lat,this.c.lng); } panTo(c){ this.c=c; window.__panned=c; this.r(); }
      fitBounds(b){ this.c=b.getCenter(); window.__fit=true; this.r(); } getBounds(){ return null; }
      r(){ this.ovs.forEach(o=>o.draw()); }
    };
    gm.OverlayView = class extends MVC {
      setMap(m){ this.m=m; m.ovs.push(this); this.onAdd(); this.draw(); }
      getPanes(){ return { overlayMouseTarget:this.m.pane, floatPane:this.m.pane }; }
      getProjection(){ const m=this.m, k=Math.pow(2,m.z)*256/360, W=m.div.clientWidth, H=m.div.clientHeight;
        return { fromLatLngToDivPixel:(ll)=>({ x:(ll.lng()-m.c.lng)*k+W/2, y:-(ll.lat()-m.c.lat)*k*1.14+H/2 }) }; }
    };
    gm.OverlayView.preventMapHitsAndGesturesFrom=function(){};
    window.__circles=0;
    gm.Circle = class { constructor(o){ this.o=o; window.__circles++; this.on=true; } setMap(m){ if(!m && this.on){ this.on=false; window.__circles--; } } };
    gm.event = { addListener(){ return {remove(){}}; }, addListenerOnce(){ return {remove(){}}; } };
    // "Zillow" creates its map and queries it on idle
    const map = new gm.Map(document.getElementById('map'), { center:{lat:28.541,lng:-81.379}, zoom:15 });
    setInterval(()=>map.getBounds(), 400);
  }, 300);
})();`;

const page = (title, body, nextData) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{margin:0;font-family:Arial} header{height:60px;background:#006aff;color:#fff;display:flex;align-items:center;padding:0 20px;font-weight:bold}
.wrap{display:flex;height:calc(100vh - 60px)} #map{flex:1;position:relative;overflow:hidden;background:linear-gradient(135deg,#e8eef3 25%,#dfe7ee 25%,#dfe7ee 50%,#e8eef3 50%,#e8eef3 75%,#dfe7ee 75%);background-size:40px 40px}
.list{width:440px;overflow:auto;padding:10px;background:#fff} article{border:1px solid #ddd;border-radius:8px;margin-bottom:10px;padding:10px;height:120px}
article a{color:#006aff;font-weight:bold}</style>
${nextData ? `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script>` : ''}
</head><body><header>Mock real-estate site (test fixture)</header>${body}</body></html>`;

const searchHtml = () =>
  page('Search', `<div class="wrap"><div id="map"></div><div class="list">${homes.slice(1).map((h) => `
    <article data-test="property-card"><a data-test="property-card-link" href="${url(h)}"><address>${h.addr[0]}, ${h.addr[1]}, ${h.addr[2]} ${h.addr[3]}</address></a>
    <div>$${h.price.toLocaleString()}</div><div>${h.beds} bds | ${h.baths} ba | ${h.sqft.toLocaleString()} sqft - ${h.text}</div></article>`).join('')}</div></div>
    <script>${FAKE_MAPS}</script>
    <script>setTimeout(()=>fetch('/async-create-search-page-state',{method:'PUT'}).then(r=>r.json()),800);</script>`);

const detailHtml = (h) => {
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const listed = h.sold ? h.sold - (h.dom || 45) * 864e5 : null;
  const priceHistory = h.sold ? [
    { event: 'Sold', date: iso(h.sold), price: h.price },
    { event: 'Pending sale', date: iso(listed + (h.dtp || 14) * 864e5), price: h.price + 5000 },
    { event: 'Listed for sale', date: iso(listed), price: h.price + 5000 },
  ] : [];
  const property = { priceHistory, zpid: h.zpid, address: { streetAddress: h.addr[0], city: h.addr[1], state: h.addr[2], zipcode: h.addr[3] }, price: h.price, bedrooms: h.beds, bathrooms: h.baths, livingArea: h.sqft, latitude: h.lat, longitude: h.lng, homeStatus: h.status, dateSold: h.sold || null, yearBuilt: h.year, zestimate: h.price + 5000, rentZestimate: 1950, hdpUrl: url(h), lotAreaValue: 6500, lotAreaUnit: 'sqft' };
  const next = { props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify({ [`Q{"zpid":${h.zpid}}`]: { property } }) } } } };
  return page(h.addr[0], `<div class="wrap"><div class="list" style="width:100%"><h1>${h.addr.join(', ')}</h1><div data-testid="price">$${h.price.toLocaleString()}</div></div></div>`, next);
};

(async () => {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccx-'));
  const ctx = await chromium.launchPersistentContext(userDir, {
    headless: true,
    channel: 'chromium',
    viewport: { width: 1400, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const errors = [];
  await ctx.route('https://www.zillow.com/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/async-create-search-page-state'))
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ cat1: { searchResults: { listResults: homes.slice(1).map(listResult) } } }) });
    const z = (u.pathname.match(/(\d+)_zpid/) || [])[1];
    if (z) return route.fulfill({ contentType: 'text/html', body: detailHtml(homes.find((h) => String(h.zpid) === z)) });
    return route.fulfill({ contentType: 'text/html', body: searchHtml() });
  });

  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const extId = new URL(sw.url()).host;
  console.log('extension id', extId);

  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // 1) Subject from a listing page
  await p.goto('https://www.zillow.com' + url(homes[0]));
  await p.locator('#ccx-panel-host .cur').waitFor();
  assert.match(await p.locator('#ccx-panel-host .cur').innerText(), /9 Elm St/);
  await p.locator('#ccx-panel-host [data-act="setSubjectCurrent"]').click();
  await p.locator('#ccx-panel-host .card >> text=Zestimate').waitFor();
  console.log('✓ subject set from listing page');

  // 2) Search/map page: marker, rings, card buttons, fetch capture
  await p.goto('https://www.zillow.com/orlando-fl/sold/');
  await p.locator('#ccx-panel-host .dot.on').waitFor({ timeout: 8000 });
  await p.locator('.ccx-subj').waitFor();
  assert.equal(await p.evaluate(() => window.__circles), 2);
  console.log('✓ map linked, subject pin + 2 radius rings drawn');

  await p.locator('article:has-text("1 Oak St") .ccx-cardbar button[data-k="c"]').click();
  await p.locator('.ccx-comp').first().waitFor();
  console.log('✓ comp added from search card, numbered marker on map');

  await p.locator('#ccx-panel-host .tab[data-tab="comps"]').click();
  await p.locator('#ccx-panel-host [data-act="pick"]').click();
  await p.waitForFunction(() => document.querySelectorAll('.ccx-pool').length >= 3);
  const poolCount = await p.locator('.ccx-pool').count();
  console.log(`✓ pick mode shows ${poolCount} sold homes captured from the intercepted search API`);
  await p.locator('.ccx-pool').first().click();
  await p.waitForFunction(() => document.querySelectorAll('.ccx-comp').length === 2);
  console.log('✓ clicking a map dot adds it as a comp');

  await p.locator('#ccx-panel-host [data-act="suggest"]').click();
  await p.waitForFunction(() => document.querySelectorAll('.ccx-comp').length === 4);
  console.log('✓ auto-suggest filled remaining comps');

  // Market snapshot (pending ratio)
  await p.locator('#ccx-panel-host .tab[data-tab="subject"]').click();
  const snap = (await p.locator('#ccx-panel-host .card:has-text("Market snapshot")').innerText()).replace(/\s+/g, ' ');
  assert.match(snap, /1 Pending/); assert.match(snap, /50% Pending ratio/);
  console.log('✓ market snapshot:', snap.replace(/\s+/g, ' ').slice(0, 140));

  await p.locator('#ccx-panel-host [data-act="recenter"]').click();
  await p.waitForFunction(() => window.__panned && Math.abs(window.__panned.lat - 28.54) < 1e-6);
  console.log('✓ recenter pans map to the subject');

  await p.locator('#ccx-panel-host .tab[data-tab="comps"]').click();
  await p.locator('#ccx-panel-host [data-act="pick"]').click(); // pick off for a clean shot
  await p.screenshot({ path: path.join(SHOTS, '1-map-comps.png') });

  // DOM / days to pending fetched in the background from each comp's listing history
  await p.waitForFunction(() => {
    const root = document.getElementById('ccx-panel-host').shadowRoot;
    return [...root.querySelectorAll('.comp')].filter((el) => /DOM \d+d · to pending \d+d/.test(el.innerText)).length === 4;
  }, null, { timeout: 20000 });
  const compsText = await p.locator('#ccx-panel-host .body').innerText();
  assert.match(compsText, /long time to pending: 120d/);
  console.log('✓ DOM + days to pending loaded for all 4 comps; long-DOM comp flagged');
  await p.screenshot({ path: path.join(SHOTS, '1b-comps-dom.png') });

  // 3) ARV
  await p.locator('#ccx-panel-host .tab[data-tab="arv"]').click();
  const arvText = await p.locator('#ccx-panel-host .big').innerText();
  assert.match(arvText, /^\$\d{3},\d{3}$/);
  const arvBody = (await p.locator('#ccx-panel-host .body').innerText()).replace(/\s+/g, ' ');
  assert.match(arvBody, /\d+d Avg DOM \(list → sold\) · 4 of 4/);
  assert.match(arvBody, /List price \$185,000 = \d+% of ARV/);
  assert.doesNotMatch(arvBody, /MAO|Rehab|BRRRR/);
  console.log('✓ ARV', arvText, '— DOM stats + list vs ARV shown, no deal math');
  await p.screenshot({ path: path.join(SHOTS, '2-arv.png') });

  // 4) Save deal
  await p.locator('#ccx-panel-host .tab[data-tab="deals"]').click();
  await p.locator('#ccx-panel-host [data-save="notes"]').fill('Comp 4 sat 120 days — likely overpriced; weight it lightly.');
  await p.locator('#ccx-panel-host [data-save="status"]').selectOption('Offered');
  await p.locator('#ccx-panel-host [data-act="saveDeal"]').click();
  await p.locator('#ccx-panel-host .deal').first().waitFor();
  await p.screenshot({ path: path.join(SHOTS, '3-saved-deals.png') });
  console.log('✓ report saved as Offered');

  // 5) Dashboard + report
  const d = await ctx.newPage();
  d.on('pageerror', (e) => errors.push('dashboard: ' + e.message));
  await d.goto(`chrome-extension://${extId}/src/dashboard/dashboard.html#deals`);
  await d.locator('table.list tbody tr').first().waitFor();
  await d.screenshot({ path: path.join(SHOTS, '4-dashboard.png'), fullPage: true });
  await d.locator('table.list a.btn:has-text("Report")').first().click();
  await d.locator('.report .arv').waitFor();
  const reportArv = await d.locator('.report .arv').innerText();
  assert.equal(reportArv, arvText);
  assert.equal(await d.locator('.report table.grid').first().locator('tbody tr').count(), 4);
  const rep = (await d.locator('.report').innerText()).replace(/\s+/g, ' ');
  assert.match(rep, /Average days to pending \(list → pending\) \d+ d/);
  assert.match(rep, /Status: Offered/);
  assert.doesNotMatch(rep, /MAO|Rehab|BRRRR|Flip/);
  await d.screenshot({ path: path.join(SHOTS, '5-report.png'), fullPage: true });
  console.log('✓ report renders with matching ARV', reportArv);
  await d.goto(`chrome-extension://${extId}/src/dashboard/dashboard.html#settings`);
  await d.locator('#save').waitFor();

  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 320, height: 330 });
  await pop.goto(`chrome-extension://${extId}/src/popup/popup.html`);
  await pop.locator('.big').waitFor();
  await pop.screenshot({ path: path.join(SHOTS, '6-popup.png') });

  const real = errors.filter((e) => !/favicon|ERR_FAILED/.test(e));
  if (real.length) { console.log('Page errors:\n' + real.join('\n')); process.exitCode = 1; }
  else console.log('✓ no page errors');
  await ctx.close();
})().catch((e) => { console.error(e); process.exit(1); });
