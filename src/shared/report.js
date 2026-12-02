/* CompCompass — comp report HTML (used by the dashboard; printable to PDF). */
(function (root) {
  const CCX = (root.CCX = root.CCX || {});
  const { money, num, pct, date, esc, isNum } = CCX.fmt;
  const { calc } = CCX;

  /** SVG plot of comps around the subject (true relative positions, north up). */
  function locationPlot(subject, comps, radiiMi = [0.5, 1]) {
    const W = 420, H = 320, PAD = 26;
    if (!subject || !isNum(subject.lat)) return '<div class="muted">No subject coordinates — location plot unavailable.</div>';
    const pts = comps.map((c, i) => ({ c, i })).filter(({ c }) => isNum(c.lat) && isNum(c.lng));
    const kx = 69.17 * Math.cos((subject.lat * Math.PI) / 180); // miles per degree lng
    const ky = 69.0; // miles per degree lat
    const xy = (r) => ({ x: (r.lng - subject.lng) * kx, y: (r.lat - subject.lat) * ky });
    const maxMi = Math.max(radiiMi[radiiMi.length - 1] || 1, ...pts.map(({ c }) => Math.max(Math.abs(xy(c).x), Math.abs(xy(c).y)))) * 1.08;
    const scale = Math.min(W - 2 * PAD, H - 2 * PAD) / 2 / maxMi;
    const cx = W / 2, cy = H / 2;
    const P = (r) => { const p = xy(r); return { x: cx + p.x * scale, y: cy - p.y * scale }; };
    const rings = radiiMi
      .map((mi) => `<circle cx="${cx}" cy="${cy}" r="${mi * scale}" fill="none" stroke="#fca5a5" stroke-dasharray="4 4"/><text x="${cx + mi * scale * 0.707 + 3}" y="${cy - mi * scale * 0.707 - 3}" font-size="10" fill="#b91c1c">${mi} mi</text>`)
      .join('');
    const dots = pts
      .map(({ c, i }) => {
        const p = P(c);
        const fill = c.include === false ? '#94a3b8' : '#1d4ed8';
        return `<g><line x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" stroke="#cbd5e1"/><circle cx="${p.x}" cy="${p.y}" r="10" fill="${fill}" stroke="#fff" stroke-width="2"/><text x="${p.x}" y="${p.y + 3.5}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">${i + 1}</text></g>`;
      })
      .join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0" font-family="system-ui,sans-serif">
      ${rings}
      <text x="${W - 14}" y="20" text-anchor="middle" font-size="11" fill="#64748b">N ↑</text>
      ${dots}
      <path transform="translate(${cx - 12},${cy - 24})" d="M12 1C7.6 1 4 4.6 4 9c0 6 8 14 8 14s8-8 8-14c0-4.4-3.6-8-8-8z" fill="#dc2626" stroke="#fff" stroke-width="1.5"/>
      <text x="${cx}" y="${cy - 11}" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">S</text>
    </svg>`;
  }

  function render(deal) {
    const s = deal.subject || {};
    const comps = deal.comps || [];
    const settings = { ...calc.DEFAULT_SETTINGS, ...(deal.settings || {}) };
    const a = calc.computeArv(s, comps, settings, deal.updatedAt || Date.now());
    const d = calc.analyzeDeal(s, a.arv, deal.deal || {}, settings);
    const inp = d.inputs || {};
    const sSq = calc.subjSqft(s);
    const methodName = { weighted: 'Weighted adjusted comps', adjusted: 'Average adjusted comps', ppsfMedian: 'Median $/sqft', ppsfAvg: 'Average $/sqft' };

    const compRows = comps
      .map((c, i) => {
        const x = a.comps[i] || {};
        return `<tr class="${c.include === false ? 'excl' : ''}">
          <td><span class="n">${i + 1}</span></td>
          <td class="l">${c.url ? `<a href="${esc(c.url)}">${esc(c.address || 'Comp')}</a>` : esc(c.address || 'Comp')}${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ''}${x.flags && x.flags.length ? `<div class="flags">${x.flags.map(esc).join(' · ')}</div>` : ''}</td>
          <td>${money(x.price)}</td><td>${date(c.soldDate)}</td>
          <td>${num(c.sqft)}</td><td>${c.beds ?? '—'}/${c.baths ?? '—'}</td><td>${c.yearBuilt ?? '—'}</td>
          <td>${isNum(x.ppsf) ? '$' + Math.round(x.ppsf) : '—'}</td>
          <td>${isNum(x.dist) ? x.dist.toFixed(2) : '—'}</td>
          <td>${esc(c.condition || 'renovated')}</td>
          <td>${money(x.net)}</td><td><b>${money(x.adjusted)}</b></td>
          <td>${c.include === false ? 'excl.' : pct(x.weight, 0)}</td>
        </tr>`;
      })
      .join('');

    const adjRows = comps
      .map((c, i) => {
        const x = a.comps[i] || { adj: {} };
        const A = x.adj || {};
        return `<tr class="${c.include === false ? 'excl' : ''}"><td><span class="n">${i + 1}</span></td><td>${money(x.price)}</td>
          <td>${money(A.sqft)}</td><td>${money(A.beds)}</td><td>${money(A.baths)}</td><td>${money(A.age)}</td><td>${money(A.lot)}</td><td>${money(A.condition)}</td>
          <td>${money(x.net)}</td><td>${pct(x.grossPct, 0)}</td><td><b>${money(x.adjusted)}</b></td></tr>`;
      })
      .join('');

    return `
    <article class="report">
      <header class="rh">
        <div>
          <div class="kicker">Comparable Sales & ARV Report</div>
          <h1>${esc(deal.name || s.address || 'Deal')}</h1>
          <div class="muted">${esc(s.address || '')} · Prepared ${date(deal.updatedAt || Date.now())} · Status: ${esc(deal.status || 'Lead')}</div>
        </div>
        <div class="arvbox">
          <div class="muted">After Repair Value</div>
          <div class="arv">${money(a.arv)}</div>
          <div class="muted">${money(a.low, { short: true })} – ${money(a.high, { short: true })} · <span class="badge ${a.confidence.label}">${a.confidence.label} (${a.confidence.score})</span></div>
        </div>
      </header>

      <section class="two">
        <div>
          <h2>Subject property</h2>
          <table class="kv">
            <tr><td>Address</td><td>${s.url ? `<a href="${esc(s.url)}">${esc(s.address || '—')}</a>` : esc(s.address || '—')}</td></tr>
            <tr><td>Beds / Baths</td><td>${s.beds ?? '—'} / ${s.baths ?? '—'}</td></tr>
            <tr><td>Living area</td><td>${num(sSq)} sqft${isNum(s.sqftOverride) ? ` <span class="muted">(override; Zillow ${num(s.sqft)})</span>` : ''}</td></tr>
            <tr><td>Year built · Lot</td><td>${s.yearBuilt ?? '—'} · ${num(s.lotSqft)} sqft</td></tr>
            <tr><td>List price</td><td>${money(s.price)}</td></tr>
            <tr><td>Zestimate · Rent Zestimate</td><td>${money(s.zestimate)} · ${money(s.rentZestimate)}</td></tr>
          </table>
          <h2 style="margin-top:18px">Valuation</h2>
          <table class="kv">
            ${Object.entries(methodName).map(([k, l]) => `<tr${settings.arvMethod === k ? ' class="sel"' : ''}><td>${l}${settings.arvMethod === k ? ' ✓' : ''}</td><td>${money(a.byMethod[k])}</td></tr>`).join('')}
            <tr><td>Median comp $/sqft</td><td>${isNum(a.medianPpsf) ? '$' + Math.round(a.medianPpsf) : '—'}</td></tr>
            <tr><td>ARV $/sqft</td><td>${isNum(a.arv) && isNum(sSq) ? '$' + Math.round(a.arv / sSq) : '—'}</td></tr>
          </table>
          ${a.warnings.length ? `<ul class="warn">${a.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
        </div>
        <div>
          <h2>Location of comps</h2>
          ${locationPlot(s, comps, settings.radiiMi)}
        </div>
      </section>

      <section>
        <h2>Comparable sales (${a.used} used of ${comps.length})</h2>
        <table class="grid">
          <thead><tr><th>#</th><th class="l">Address</th><th>Sale price</th><th>Sold</th><th>Sqft</th><th>Bd/Ba</th><th>Built</th><th>$/sf</th><th>Mi</th><th>Cond.</th><th>Net adj.</th><th>Adjusted</th><th>Weight</th></tr></thead>
          <tbody>${compRows || '<tr><td colspan="13" class="muted">No comps.</td></tr>'}</tbody>
        </table>
      </section>

      <section>
        <h2>Adjustment grid</h2>
        <table class="grid">
          <thead><tr><th>#</th><th>Sale</th><th>Size</th><th>Beds</th><th>Baths</th><th>Age</th><th>Lot</th><th>Condition</th><th>Net</th><th>Gross %</th><th>Adjusted</th></tr></thead>
          <tbody>${adjRows}</tbody>
        </table>
        <p class="muted small">Adjustments: size ${money(a.sqftRate)}/sqft (${settings.sqftAdjMode === 'fixed' ? 'fixed' : settings.sqftAdjPct + '% of median $/sqft'}), bedroom ${money(settings.bedAdj)}, bathroom ${money(settings.bathAdj)}, age ${money(settings.ageAdjPerYear)}/yr, lot ${money(settings.lotAdjPerSqft)}/sqft;
        condition: average +${settings.conditionAdj.average}%, distressed +${settings.conditionAdj.distressed}%. Weighted method favours closer, more recent, similar-size comps with smaller adjustments.</p>
      </section>

      <section class="two">
        <div>
          <h2>Flip / wholesale analysis</h2>
          <table class="kv">
            <tr><td>Purchase / offer price</td><td>${money(d.purchase)}</td></tr>
            <tr><td>Rehab estimate</td><td>${money(d.rehab)} <span class="muted">${inp.rehabMode === 'manual' ? '(manual)' : `(${esc(((settings.rehabTiers || []).find((t) => t.id === inp.rehabTier) || {}).label || '')})`}</span></td></tr>
            <tr class="sel"><td>MAO (${inp.maoPct}% × ARV − rehab)</td><td>${money(d.mao)}</td></tr>
            <tr><td>MAO after ${money(inp.wholesaleFee)} assignment fee</td><td>${money(d.maoAfterFee)}</td></tr>
            <tr><td>Offer vs MAO</td><td>${money(d.spreadToMao)}</td></tr>
            <tr><td>Closing (buy) · Holding · Selling</td><td>${money(d.buyClosing)} · ${money(d.holding)} · ${money(d.selling)}</td></tr>
            <tr class="sel"><td>Projected profit · ROI</td><td>${money(d.profit)} · ${pct(d.roi)}</td></tr>
          </table>
        </div>
        <div>
          <h2>Rental / BRRRR</h2>
          <table class="kv">
            <tr><td>Rent / month · Expenses</td><td>${money(inp.rent)} · ${inp.expensePct}%</td></tr>
            <tr><td>NOI / year</td><td>${money(d.noi)}</td></tr>
            <tr><td>Cap rate (all-in)</td><td>${pct(d.capRate)}</td></tr>
            <tr><td>Refi @ ${inp.refiLtvPct}% of ARV</td><td>${money(d.refiLoan)}</td></tr>
            <tr><td>Cash left in deal</td><td>${money(d.cashLeftIn)}</td></tr>
            <tr><td>Cash-on-cash (pre-debt)</td><td>${d.allCashOut ? '∞ (≈ all cash out)' : pct(d.cashOnCash)}</td></tr>
          </table>
        </div>
      </section>
      ${deal.notes ? `<section><h2>Notes</h2><p style="white-space:pre-wrap">${esc(deal.notes)}</p></section>` : ''}
      <footer class="muted small">Generated by CompCompass from listing data viewed on Zillow. Estimates only — verify comps against MLS/county records before making an offer.</footer>
    </article>`;
  }

  function compsCsv(deal) {
    const a = calc.computeArv(deal.subject, deal.comps || [], deal.settings || {}, deal.updatedAt || Date.now());
    const head = ['#', 'Address', 'Status', 'Sale price', 'Sold date', 'Beds', 'Baths', 'Sqft', 'Year built', '$/sqft', 'Distance mi', 'Condition', 'Included', 'Net adjustment', 'Adjusted value', 'Weight', 'Zillow URL'];
    const rows = (deal.comps || []).map((c, i) => {
      const x = a.comps[i] || {};
      return [i + 1, c.address, c.status, x.price, c.soldDate, c.beds, c.baths, c.sqft, c.yearBuilt, x.ppsf && Math.round(x.ppsf), x.dist && x.dist.toFixed(2), c.condition, c.include !== false, x.net && Math.round(x.net), x.adjusted && Math.round(x.adjusted), x.weight && x.weight.toFixed(3), c.url];
    });
    return toCsv([head, ...rows]);
  }

  function dealsCsv(deals) {
    const head = ['Name', 'Status', 'Address', 'List price', 'ARV', 'ARV low', 'ARV high', 'Confidence', 'Comps', 'Rehab', 'MAO', 'MAO after fee', 'Offer', 'Profit', 'ROI', 'Updated', 'Zillow URL', 'Notes'];
    const rows = deals.map((d) => {
      const s = d.summary || {};
      return [d.name, d.status, d.subject && d.subject.address, d.subject && d.subject.price, s.arv, s.low, s.high, s.confidence && s.confidence.score, s.compCount, s.rehab, s.mao, s.maoAfterFee, s.purchase, s.profit, isNum(s.roi) ? (s.roi * 100).toFixed(1) + '%' : '', new Date(d.updatedAt).toISOString(), d.subject && d.subject.url, d.notes];
    });
    return toCsv([head, ...rows]);
  }

  const toCsv = (rows) =>
    rows.map((r) => r.map((v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');

  CCX.report = { render, locationPlot, compsCsv, dealsCsv };
})(globalThis);
