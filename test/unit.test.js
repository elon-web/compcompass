// Run: node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/shared/format.js');
require('../src/shared/normalize.js');
require('../src/shared/calc.js');
const { CCX } = globalThis;

const searchPayload = {
  cat1: {
    searchResults: {
      listResults: [
        {
          zpid: '1001', statusType: 'SOLD', statusText: 'Sold', unformattedPrice: 300000, price: '$300,000',
          address: '1 Oak St, Orlando, FL 32801', beds: 3, baths: 2, area: 1500,
          latLong: { latitude: 28.54, longitude: -81.38 }, detailUrl: '/homedetails/1-Oak-St/1001_zpid/',
          hdpData: { homeInfo: { zpid: 1001, dateSold: 1756684800000, homeStatus: 'RECENTLY_SOLD', yearBuilt: 1990, livingArea: 1500, lotAreaValue: 0.2, lotAreaUnit: 'acres' } },
        },
        { zpid: '1002', statusType: 'FOR_SALE', statusText: 'Pending', unformattedPrice: 280000, beds: 3, baths: 2, area: 1400, latLong: { latitude: 28.55, longitude: -81.38 },
          hdpData: { homeInfo: { zpid: 1002, homeStatus: 'FOR_SALE', price: 280000 } } },
        { zpid: '1003', statusType: 'FOR_SALE', statusText: 'House for sale', unformattedPrice: 320000, beds: 4, baths: 2, area: 1700, latLong: { latitude: 28.53, longitude: -81.37 } },
      ],
    },
  },
};

test('extractProperties normalizes Zillow search results', () => {
  const props = CCX.extractProperties(searchPayload);
  assert.equal(props.length, 3);
  const sold = props.find((p) => p.zpid === '1001');
  assert.equal(sold.status, 'sold');
  assert.equal(sold.soldPrice, 300000);
  assert.equal(sold.soldDate, '2025-09-01');
  assert.equal(sold.sqft, 1500);
  assert.equal(sold.lotSqft, 8712);
  assert.equal(sold.lat, 28.54);
  assert.equal(sold.url, 'https://www.zillow.com/homedetails/1-Oak-St/1001_zpid/');
  assert.equal(props.find((p) => p.zpid === '1002').status, 'pending');
  assert.equal(props.find((p) => p.zpid === '1003').status, 'active');
});

test('extractProperties reads JSON-encoded gdpClientCache strings', () => {
  const cache = { 'ForSaleQuery{"zpid":555}': { property: { zpid: 555, address: { streetAddress: '9 Elm', city: 'Tampa', state: 'FL', zipcode: '33601' }, price: 250000, bedrooms: 3, bathrooms: 2, livingArea: 1300, latitude: 27.9, longitude: -82.4, homeStatus: 'FOR_SALE', zestimate: 260000, rentZestimate: 1900, yearBuilt: 1975 } } };
  const next = { props: { pageProps: { componentProps: { gdpClientCache: JSON.stringify(cache) } } } };
  const [p] = CCX.extractProperties(next);
  assert.equal(p.zpid, '555');
  assert.equal(p.address, '9 Elm, Tampa, FL 33601');
  assert.equal(p.rentZestimate, 1900);
  assert.equal(p.status, 'active');
});

test('zpidFromUrl', () => {
  assert.equal(CCX.zpidFromUrl('https://www.zillow.com/homedetails/1-Oak-St-Orlando-FL/44011_zpid/'), '44011');
  assert.equal(CCX.zpidFromUrl('https://www.zillow.com/homes/'), null);
});

const subject = { zpid: 's', lat: 28.54, lng: -81.38, sqft: 1500, beds: 3, baths: 2, yearBuilt: 1990, price: 180000 };
const now = Date.parse('2026-12-01');
const comps = [
  { id: 'a', zpid: 'a', lat: 28.545, lng: -81.38, sqft: 1500, beds: 3, baths: 2, soldPrice: 300000, status: 'sold', soldDate: '2026-10-01' },
  { id: 'b', zpid: 'b', lat: 28.535, lng: -81.385, sqft: 1600, beds: 3, baths: 2, soldPrice: 320000, status: 'sold', soldDate: '2026-09-01' },
  { id: 'c', zpid: 'c', lat: 28.55, lng: -81.37, sqft: 1400, beds: 2, baths: 2, soldPrice: 270000, status: 'sold', soldDate: '2026-08-01' },
];

test('computeArv: identical comp needs no adjustment', () => {
  const r = CCX.calc.computeArv(subject, [comps[0]], {}, now);
  assert.equal(r.comps[0].net, 0);
  assert.equal(r.arv, 300000);
  assert.ok(r.warnings.some((w) => /Only 1 comp/.test(w)));
});

test('computeArv: size and bedroom adjustments', () => {
  const r = CCX.calc.computeArv(subject, comps, { arvMethod: 'adjusted' }, now);
  // median $/sqft = median(200, 200, 192.86) = 200 → 40% = $80/sqft
  assert.equal(Math.round(r.sqftRate), 80);
  const b = r.comps[1];
  assert.equal(Math.round(b.adj.sqft), -8000); // subject 100 sqft smaller
  const c = r.comps[2];
  assert.equal(Math.round(c.adj.sqft), 8000);
  assert.equal(c.adj.beds, 10000);
  // adjusted: 300000, 312000, 288000 → mean 300000
  assert.equal(r.byMethod.adjusted, 300000);
  assert.equal(r.arv, 300000);
  assert.equal(r.used, 3);
  assert.equal(r.confidence.label, 'High');
  const wsum = r.comps.reduce((s, x) => s + x.weight, 0);
  assert.ok(Math.abs(wsum - 1) < 1e-9);
});

test('computeArv: excluded comps and condition uplift', () => {
  const cs = comps.map((c) => ({ ...c }));
  cs[2].include = false;
  cs[1].condition = 'distressed';
  const r = CCX.calc.computeArv(subject, cs, { arvMethod: 'adjusted' }, now);
  assert.equal(r.used, 2);
  assert.equal(r.comps[1].adj.condition, 48000); // 15% of 320k
  assert.ok(r.comps[1].flags.includes('distressed sale'));
});

test('computeArv: $/sqft methods honor sqft override', () => {
  const r = CCX.calc.computeArv({ ...subject, sqftOverride: 1600 }, comps, { arvMethod: 'ppsfMedian' }, now);
  assert.equal(r.arv, 320000);
});

test('analyzeDeal: MAO, profit and BRRRR', () => {
  const d = CCX.calc.analyzeDeal(subject, 300000, { rehabTier: 'moderate', rent: 2200 }, {});
  assert.equal(d.rehab, 52500); // 1500 * 35
  assert.equal(d.mao, 300000 * 0.7 - 52500);
  assert.equal(d.maoAfterFee, d.mao - 10000);
  assert.equal(d.buyClosing, 3600);
  assert.equal(d.holding, 9000);
  assert.equal(d.selling, 21000);
  assert.equal(d.profit, 300000 - (180000 + 52500 + 3600 + 9000) - 21000);
  assert.equal(d.noi, Math.round(2200 * 12 * 0.55));
  assert.equal(d.refiLoan, 225000);
  assert.equal(d.cashLeftIn, 180000 + 52500 + 3600 - 225000);
});

test('analyzeDeal: manual rehab', () => {
  const d = CCX.calc.analyzeDeal(subject, 300000, { rehabMode: 'manual', rehabManual: 40000 }, {});
  assert.equal(d.rehab, 40000);
});

test('marketSnapshot pending ratio', () => {
  const props = CCX.extractProperties(searchPayload);
  const m = CCX.calc.marketSnapshot(props, subject, 5);
  assert.equal(m.active, 1);
  assert.equal(m.pending, 1);
  assert.equal(m.sold, 1);
  assert.equal(m.pendingRatio, 0.5);
  assert.equal(m.medianSoldPpsf, 200);
});

test('distanceMi', () => {
  const d = CCX.calc.distanceMi({ lat: 28.54, lng: -81.38 }, { lat: 28.555, lng: -81.38 });
  assert.ok(Math.abs(d - 1.036) < 0.01);
});
