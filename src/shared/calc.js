/*
 * CompCompass — ARV engine, days-on-market stats and market snapshot.
 * Pure functions, no browser APIs, so they are unit-testable in Node.
 */
(function (root) {
  const CCX = (root.CCX = root.CCX || {});
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const mean = (a) => (a.length ? sum(a) / a.length : null);
  const median = (a) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const stdev = (a) => {
    if (a.length < 2) return 0;
    const m = mean(a);
    return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1));
  };

  const DEFAULT_SETTINGS = {
    arvMethod: 'weighted', // weighted | adjusted | ppsfMedian | ppsfAvg
    sqftAdjMode: 'auto', // auto = % of median comp $/sqft, or 'fixed'
    sqftAdjPct: 40, // % of median $/sqft used per sqft of difference
    sqftAdjFixed: 50, // $/sqft when sqftAdjMode = fixed
    bedAdj: 10000,
    bathAdj: 7500,
    ageAdjPerYear: 0,
    lotAdjPerSqft: 0,
    conditionAdj: { renovated: 0, average: 7.5, distressed: 15 }, // % added to comp price to reach "after repair"
    grossAdjWarnPct: 25,
    // Comp guide-rails (flags + map picker / auto-suggest filters)
    maxDistanceMi: 1,
    maxMonths: 6,
    sqftTolerancePct: 20,
    // Days on market: flag a comp whose days-to-pending (or DOM) is this many
    // times the average of the other comps, and at least domFlagMinDays.
    domFlagMultiple: 2,
    domFlagMinDays: 30,
    showRadius: true,
    radiiMi: [0.5, 1],
  };

  const R_MI = 3958.8;
  function distanceMi(a, b) {
    if (!a || !b || !isNum(a.lat) || !isNum(a.lng) || !isNum(b.lat) || !isNum(b.lng)) return null;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R_MI * Math.asin(Math.sqrt(h));
  }

  const monthsBetween = (iso, now) => {
    if (!iso) return null;
    const t = new Date(iso).getTime();
    return isNaN(t) ? null : Math.max(0, (now - t) / (1000 * 60 * 60 * 24 * 30.4375));
  };

  const daysBetween = (fromIso, toIso) => {
    if (!fromIso || !toIso) return null;
    const a = Date.parse(fromIso);
    const b = Date.parse(toIso);
    if (isNaN(a) || isNaN(b) || b < a) return null;
    return Math.round((b - a) / 86400000);
  };

  /** Days on market (list → sold) and days to pending (list → pending) for one comp. */
  const compDom = (c) => ({
    dom: isNum(c.domOverride) ? c.domOverride : daysBetween(c.listedDate, c.soldDate),
    daysToPending: isNum(c.dtpOverride) ? c.dtpOverride : daysBetween(c.listedDate, c.pendingDate),
  });

  /** The price a comp contributes: sold price if sold, else whatever price the user kept. */
  const compPrice = (c) => (isNum(c.compPrice) ? c.compPrice : isNum(c.soldPrice) && c.status !== 'active' ? c.soldPrice : c.price);

  /** Subject sqft honoring a manual/county override. */
  const subjSqft = (s) => (s && isNum(s.sqftOverride) ? s.sqftOverride : s && s.sqft);

  /**
   * Compute ARV from a subject and comps.
   * Returns { arv, low, high, byMethod, comps:[analysis], confidence, warnings, used, dom, listPct }.
   */
  function computeArv(subject, comps, settings = {}, now = Date.now()) {
    const S = { ...DEFAULT_SETTINGS, ...settings, conditionAdj: { ...DEFAULT_SETTINGS.conditionAdj, ...(settings.conditionAdj || {}) } };
    const sSqft = subjSqft(subject);
    const warnings = [];
    const all = (comps || []).map((c, i) => ({ c, i }));
    const usable = all.filter(({ c }) => c.include !== false && isNum(compPrice(c)) && compPrice(c) > 0);

    const ppsfList = usable.filter(({ c }) => isNum(c.sqft) && c.sqft > 0).map(({ c }) => compPrice(c) / c.sqft);
    const medPpsf = median(ppsfList);
    const sqftRate = S.sqftAdjMode === 'fixed' ? S.sqftAdjFixed : isNum(medPpsf) ? (medPpsf * S.sqftAdjPct) / 100 : 0;

    const analysed = all.map(({ c, i }) => {
      const price = compPrice(c);
      const dist = distanceMi(subject, c);
      const months = monthsBetween(c.soldDate, now);
      const ppsf = isNum(price) && isNum(c.sqft) && c.sqft > 0 ? price / c.sqft : null;
      const adj = { sqft: 0, beds: 0, baths: 0, age: 0, lot: 0, condition: 0 };
      if (subject && isNum(price)) {
        if (isNum(sSqft) && isNum(c.sqft)) adj.sqft = (sSqft - c.sqft) * sqftRate;
        if (isNum(subject.beds) && isNum(c.beds)) adj.beds = (subject.beds - c.beds) * S.bedAdj;
        if (isNum(subject.baths) && isNum(c.baths)) adj.baths = (subject.baths - c.baths) * S.bathAdj;
        if (isNum(subject.yearBuilt) && isNum(c.yearBuilt)) adj.age = (subject.yearBuilt - c.yearBuilt) * S.ageAdjPerYear;
        if (isNum(subject.lotSqft) && isNum(c.lotSqft)) adj.lot = (subject.lotSqft - c.lotSqft) * S.lotAdjPerSqft;
        const condPct = S.conditionAdj[c.condition || 'renovated'] || 0;
        adj.condition = (price * condPct) / 100;
      }
      const net = sum(Object.values(adj));
      const gross = sum(Object.values(adj).map(Math.abs));
      const adjusted = isNum(price) ? price + net : null;
      const grossPct = isNum(price) && price ? gross / price : null;

      // Similarity weight: closer, newer, similar-size comps count more.
      const wDist = isNum(dist) ? 1 / (1 + dist / 0.5) : 0.5;
      const wTime = isNum(months) ? 1 / (1 + months / 6) : 0.5;
      const sizeDiff = isNum(sSqft) && isNum(c.sqft) && sSqft ? Math.abs(sSqft - c.sqft) / sSqft : 0.25;
      const wSize = 1 / (1 + sizeDiff * 4);
      const wAdj = isNum(grossPct) ? 1 / (1 + grossPct * 2) : 1;
      const rawWeight = wDist * wTime * wSize * wAdj;

      const flags = [];
      if (!isNum(price)) flags.push('no price');
      if (c.status && c.status !== 'sold' && !isNum(c.compPrice)) flags.push(`not sold (${c.status})`);
      if (isNum(dist) && dist > S.maxDistanceMi) flags.push(`${dist.toFixed(2)} mi away`);
      if (isNum(months) && months > S.maxMonths) flags.push(`sold ${months.toFixed(0)} mo ago`);
      if (isNum(sSqft) && isNum(c.sqft) && Math.abs(sSqft - c.sqft) / sSqft > S.sqftTolerancePct / 100)
        flags.push(`size ${c.sqft > sSqft ? '+' : ''}${Math.round(((c.sqft - sSqft) / sSqft) * 100)}%`);
      if (isNum(grossPct) && grossPct * 100 > S.grossAdjWarnPct) flags.push(`gross adj ${(grossPct * 100).toFixed(0)}%`);
      if (c.condition === 'distressed') flags.push('distressed sale');

      const { dom, daysToPending } = compDom(c);
      return { index: i, id: c.id, zpid: c.zpid, price, ppsf, dist, months, adj, net, gross, grossPct, adjusted, rawWeight, weight: 0, flags, include: c.include !== false, dom, daysToPending, longDom: false };
    });

    const inc = analysed.filter((a) => a.include && isNum(a.adjusted));
    const wSum = sum(inc.map((a) => a.rawWeight));
    inc.forEach((a) => (a.weight = wSum ? a.rawWeight / wSum : 1 / inc.length));

    // ---- Days on market (chosen comps) ----
    const domVals = inc.map((a) => a.dom).filter(isNum);
    const dtpVals = inc.map((a) => a.daysToPending).filter(isNum);
    const dom = {
      avgDom: mean(domVals),
      medianDom: median(domVals),
      avgDaysToPending: mean(dtpVals),
      medianDaysToPending: median(dtpVals),
      domCount: domVals.length,
      dtpCount: dtpVals.length,
      longDomCount: 0,
    };
    // Flag comps that sat far longer than the rest (likely over-priced or problem listings).
    inc.forEach((a) => {
      const key = isNum(a.daysToPending) ? 'daysToPending' : isNum(a.dom) ? 'dom' : null;
      if (!key) return;
      const others = inc.filter((b) => b !== a && isNum(b[key])).map((b) => b[key]);
      if (others.length < 2) return;
      const avgOthers = mean(others);
      if (a[key] >= S.domFlagMinDays && a[key] >= avgOthers * S.domFlagMultiple) {
        a.longDom = true;
        a.flags.push(`long ${key === 'daysToPending' ? 'time to pending' : 'DOM'}: ${a[key]}d vs ${Math.round(avgOthers)}d avg`);
        dom.longDomCount++;
      }
    });

    const byMethod = {
      ppsfAvg: isNum(sSqft) && ppsfList.length ? mean(ppsfList) * sSqft : null,
      ppsfMedian: isNum(sSqft) && ppsfList.length ? median(ppsfList) * sSqft : null,
      adjusted: inc.length ? mean(inc.map((a) => a.adjusted)) : null,
      weighted: inc.length ? sum(inc.map((a) => a.adjusted * a.weight)) : null,
    };

    let arv = byMethod[S.arvMethod];
    if (!isNum(arv)) arv = byMethod.weighted ?? byMethod.adjusted ?? byMethod.ppsfMedian ?? null;
    const adjVals = inc.map((a) => a.adjusted);
    const low = adjVals.length ? Math.min(...adjVals) : null;
    const high = adjVals.length ? Math.max(...adjVals) : null;
    const cov = adjVals.length > 1 ? stdev(adjVals) / mean(adjVals) : null;

    // Confidence score 0-100.
    let score = 100;
    if (!subject) { score = 0; warnings.push('Set a subject property first.'); }
    if (!isNum(sSqft)) { score -= 15; warnings.push('Subject square footage is missing — $/sqft methods are unavailable.'); }
    if (inc.length === 0) { score = 0; warnings.push('Add at least 3 sold comps.'); }
    else if (inc.length < 3) { score -= 30; warnings.push(`Only ${inc.length} comp${inc.length > 1 ? 's' : ''} — 3 to 6 is recommended.`); }
    if (isNum(cov)) {
      if (cov > 0.2) { score -= 30; warnings.push(`Adjusted values spread widely (±${(cov * 100).toFixed(0)}%). Review outliers.`); }
      else if (cov > 0.1) score -= 15;
    }
    inc.forEach((a) => {
      if (isNum(a.dist) && a.dist > S.maxDistanceMi) score -= 5;
      if (isNum(a.months) && a.months > S.maxMonths) score -= 5;
      if (isNum(a.grossPct) && a.grossPct * 100 > S.grossAdjWarnPct) score -= 5;
      if (a.flags.some((f) => f.startsWith('not sold'))) score -= 5;
    });
    if (dom.longDomCount) warnings.push(`${dom.longDomCount} comp${dom.longDomCount > 1 ? 's' : ''} sat much longer than the others before going pending — check the price wasn't stretched.`);
    score = Math.max(0, Math.min(100, Math.round(score)));
    const confidence = { score, label: score >= 75 ? 'High' : score >= 50 ? 'Medium' : 'Low', cov };

    const listPrice = subject && isNum(subject.price) ? subject.price : null;
    const finalArv = isNum(arv) ? Math.round(arv) : null;

    return {
      arv: finalArv,
      low,
      high,
      byMethod,
      method: S.arvMethod,
      medianPpsf: medPpsf,
      sqftRate,
      comps: analysed,
      used: inc.length,
      confidence,
      warnings,
      dom,
      listPrice,
      listPct: isNum(listPrice) && finalArv ? listPrice / finalArv : null,
    };
  }

  /** Market snapshot from homes captured on the current Zillow search. */
  function marketSnapshot(records, center, radiusMi) {
    let list = records.filter((r) => r && r.status);
    if (center && isNum(radiusMi)) list = list.filter((r) => { const d = distanceMi(center, r); return d == null || d <= radiusMi; });
    const count = (s) => list.filter((r) => r.status === s).length;
    const active = count('active');
    const pending = count('pending');
    const sold = list.filter((r) => r.status === 'sold');
    const soldPpsf = sold.filter((r) => isNum(r.soldPrice || r.price) && isNum(r.sqft) && r.sqft > 0).map((r) => (r.soldPrice || r.price) / r.sqft);
    const activeDom = list.filter((r) => r.status === 'active' && isNum(r.dom)).map((r) => r.dom);
    const soldDom = sold.map((r) => daysBetween(r.listedDate, r.soldDate)).filter(isNum);
    return {
      total: list.length,
      active,
      pending,
      sold: sold.length,
      pendingRatio: active + pending ? pending / (active + pending) : null,
      medianSoldPpsf: median(soldPpsf),
      avgActiveDom: mean(activeDom),
      avgSoldDom: mean(soldDom),
      soldDomCount: soldDom.length,
    };
  }

  CCX.calc = { DEFAULT_SETTINGS, distanceMi, computeArv, marketSnapshot, compPrice, compDom, daysBetween, subjSqft, median, mean };
})(globalThis);
