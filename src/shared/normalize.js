/*
 * CompCompass — turns any Zillow JSON payload (search results, home-detail
 * page data, GraphQL responses) into flat property records keyed by zpid.
 *
 * Loaded in BOTH the page's MAIN world (to read intercepted API responses)
 * and the extension's isolated world (to read __NEXT_DATA__ on page load),
 * so it must have no dependencies.
 */
(function (root) {
  const CCX = (root.CCX = root.CCX || {});

  const toNum = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') {
      const s = v.replace(/[$,\s]/g, '');
      const m = s.match(/^-?\d*\.?\d+/);
      if (!m) return null;
      let n = parseFloat(m[0]);
      if (/^-?\d*\.?\d+[kK]/.test(s)) n *= 1e3;
      if (/^-?\d*\.?\d+[mM]/.test(s)) n *= 1e6;
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };

  const first = (...vals) => {
    for (const v of vals) if (v !== undefined && v !== null && v !== '') return v;
    return null;
  };

  const toISODate = (v) => {
    if (v == null || v === '') return null;
    let d;
    if (typeof v === 'number') d = new Date(v < 1e11 ? v * 1000 : v); // seconds or ms
    else if (/^\d{10,13}$/.test(String(v))) return toISODate(Number(v));
    else d = new Date(v);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  };

  const lotToSqft = (val, unit) => {
    const n = toNum(val);
    if (n == null) return null;
    if (unit && /acre/i.test(unit)) return Math.round(n * 43560);
    return Math.round(n);
  };

  const normStatus = (raw, text, sub) => {
    const t = `${text || ''}`;
    if (sub && (sub.is_pending || sub.isPending)) return 'pending';
    if (/pending|under contract|contingent/i.test(t) || /PENDING|UNDER_CONTRACT|CONTINGENT/.test(raw || '')) return 'pending';
    if (/SOLD/i.test(raw || '') || /^sold/i.test(t)) return 'sold';
    if (/FOR_SALE|ACTIVE|COMING_SOON|NEW_CONSTRUCTION|FORECLOS|AUCTION/i.test(raw || '') || /for sale|coming soon|auction/i.test(t))
      return 'active';
    if (/FOR_RENT/i.test(raw || '')) return 'rental';
    if (/OFF_MARKET|OTHER/i.test(raw || '')) return 'off';
    return raw ? 'other' : null;
  };

  const absUrl = (u) => {
    if (!u || typeof u !== 'string') return null;
    if (/^https?:/i.test(u)) return u;
    if (u.startsWith('/')) return 'https://www.zillow.com' + u;
    return null;
  };

  const soldFromHistory = (hist) => {
    if (!Array.isArray(hist)) return {};
    const ev = hist.find((h) => h && /sold/i.test(h.event || '') && toNum(h.price));
    return ev ? { price: toNum(ev.price), date: toISODate(ev.date || ev.time) } : {};
  };

  const DAY = 86400000;
  /**
   * The most recent sale cycle from Zillow's priceHistory:
   *   listedDate  = when this sale's listing started ("Listed for sale"/"Relisted")
   *   pendingDate = first "Pending sale"/"Contingent"/"Under contract" after listing
   *   soldDate    = the closing date
   * A cycle starts after the previous sale, or after a gap of more than 180 days
   * following a "Listing removed" (a stale listing that was later re-listed).
   */
  function saleCycle(hist) {
    if (!Array.isArray(hist) || !hist.length) return null;
    const evs = hist
      .map((h) => ({ ev: String((h && h.event) || ''), date: toISODate(h && (h.date || h.time)), price: toNum(h && h.price) }))
      .filter((e) => e.date && !/rent/i.test(e.ev))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)); // newest first
    const soldIdx = evs.findIndex((e) => /^sold/i.test(e.ev));
    if (soldIdx < 0) return { checked: true };
    const sold = evs[soldIdx];
    let listedDate = null;
    let pendingDate = null;
    let prevDate = sold.date;
    for (let i = soldIdx + 1; i < evs.length; i++) {
      const e = evs[i];
      if (/^sold/i.test(e.ev)) break;
      if (/listing removed/i.test(e.ev) && listedDate && (Date.parse(prevDate) - Date.parse(e.date)) / DAY > 180) break;
      if (/listed for sale|relisted|coming soon/i.test(e.ev)) listedDate = e.date;
      if (/pending|contingent|under contract/i.test(e.ev)) pendingDate = e.date; // keeps the earliest
      prevDate = e.date;
    }
    if (pendingDate && listedDate && pendingDate < listedDate) pendingDate = null;
    return { checked: true, listedDate, pendingDate, soldDate: sold.date, soldPrice: sold.price };
  }

  /** Normalize one Zillow-shaped object. Returns null when it is not a property. */
  function normalize(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const hi = (o.hdpData && o.hdpData.homeInfo) || {};
    const zpidRaw = first(o.zpid, hi.zpid);
    const zpid = zpidRaw == null ? '' : String(zpidRaw);
    if (!/^\d{3,}$/.test(zpid)) return null;

    const lat = toNum(first(o.latitude, o.latLong && o.latLong.latitude, hi.latitude, o.lat));
    const lng = toNum(first(o.longitude, o.latLong && o.latLong.longitude, hi.longitude, o.lng, o.lon));
    const addrObj = o.address && typeof o.address === 'object' ? o.address : null;
    const street = first(addrObj && addrObj.streetAddress, o.streetAddress, hi.streetAddress, o.addressStreet);
    const city = first(addrObj && addrObj.city, o.city, hi.city, o.addressCity);
    const state = first(addrObj && addrObj.state, o.state, hi.state, o.addressState);
    const zip = first(addrObj && addrObj.zipcode, o.zipcode, hi.zipcode, o.addressZipcode);
    const address =
      typeof o.address === 'string' && o.address
        ? o.address
        : [street, city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null;

    const statusRaw = first(o.homeStatus, hi.homeStatus, o.statusType, o.rawHomeStatusCd);
    const statusText = first(o.statusText, hi.statusText);
    const status = normStatus(statusRaw, statusText, hi.listing_sub_type || o.listingSubType);

    const priceRaw = first(o.unformattedPrice, typeof o.price === 'number' ? o.price : null, hi.price, toNum(o.price));
    const price = toNum(priceRaw);
    const hist = soldFromHistory(o.priceHistory);
    const lastSold = toNum(first(o.lastSoldPrice, hi.lastSoldPrice));
    const soldPrice = status === 'sold' ? first(price, lastSold, hist.price) : first(lastSold, hist.price);
    const soldDate = toISODate(first(o.dateSold, hi.dateSold, o.lastSoldDate)) || hist.date || null;
    const cycle = saleCycle(o.priceHistory);
    // Use the history only if it describes the same sale (dates can differ by a day across time zones).
    const cycleOk = !!(cycle && cycle.soldDate && (!soldDate || Math.abs(Date.parse(cycle.soldDate) - Date.parse(soldDate)) <= 5 * DAY));

    const facts = o.resoFacts || {};
    const sqft = toNum(first(o.livingArea, o.livingAreaValue, hi.livingArea, o.area, facts.livingArea));
    const beds = toNum(first(o.bedrooms, o.beds, hi.bedrooms, facts.bedrooms));
    const baths = toNum(first(o.bathrooms, o.baths, hi.bathrooms, facts.bathrooms));
    const yearBuilt = toNum(first(o.yearBuilt, hi.yearBuilt, facts.yearBuilt));
    const lotSqft = lotToSqft(first(o.lotAreaValue, hi.lotAreaValue, o.lotSize, facts.lotSize), first(o.lotAreaUnit, hi.lotAreaUnit, facts.lotSizeUnit));

    // A bare {zpid} reference (e.g. a favourite id) is not useful.
    if (lat == null && price == null && sqft == null && !address) return null;

    const photo = first(
      o.imgSrc,
      o.hiResImageLink,
      o.desktopWebHdpImageLink,
      o.responsivePhotos && o.responsivePhotos[0] && o.responsivePhotos[0].mixedSources &&
        o.responsivePhotos[0].mixedSources.jpeg && o.responsivePhotos[0].mixedSources.jpeg[0] &&
        o.responsivePhotos[0].mixedSources.jpeg[0].url,
      o.miniCardPhotos && o.miniCardPhotos[0] && o.miniCardPhotos[0].url
    );

    return {
      zpid,
      address,
      street,
      city,
      state,
      zip,
      lat,
      lng,
      status,
      statusText,
      price,
      soldPrice: toNum(soldPrice),
      soldDate,
      // Sale-cycle dates from listing history (only present on listing pages).
      historyChecked: cycle ? true : null,
      listedDate: cycleOk ? cycle.listedDate || null : null,
      pendingDate: cycleOk ? cycle.pendingDate || null : null,
      beds,
      baths,
      sqft,
      yearBuilt,
      lotSqft,
      zestimate: toNum(first(o.zestimate, hi.zestimate)),
      rentZestimate: toNum(first(o.rentZestimate, hi.rentZestimate)),
      homeType: first(o.homeType, hi.homeType),
      dom: toNum(first(o.daysOnZillow, hi.daysOnZillow)),
      url: absUrl(first(o.hdpUrl, o.detailUrl, o.url)) || `https://www.zillow.com/homedetails/${zpid}_zpid/`,
      photo: typeof photo === 'string' ? photo : null,
    };
  }

  /** Merge b into a, keeping a's values where b has none. */
  function merge(a, b) {
    if (!a) return { ...b };
    const out = { ...a };
    for (const [k, v] of Object.entries(b || {})) {
      if (v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) continue;
      // Do not let a generic fallback URL overwrite a real slugged one.
      if (k === 'url' && out.url && /\/homedetails\/\d+_zpid\/$/.test(v)) continue;
      out[k] = v;
    }
    return out;
  }

  /** Walk any JSON value and collect property records (deduped by zpid). */
  function extractProperties(data, opts = {}) {
    const maxNodes = opts.maxNodes || 200000;
    const found = new Map();
    const seen = new WeakSet();
    let nodes = 0;
    const stack = [[data, 0]];
    while (stack.length && nodes < maxNodes) {
      const [v, depth] = stack.pop();
      nodes++;
      if (v == null || depth > 25) continue;
      if (typeof v === 'string') {
        // Zillow embeds JSON-as-string (e.g. gdpClientCache).
        if (v.length > 40 && v.length < 5e6 && (v[0] === '{' || v[0] === '[') && v.includes('zpid')) {
          try {
            stack.push([JSON.parse(v), depth + 1]);
          } catch (_) {}
        }
        continue;
      }
      if (typeof v !== 'object' || seen.has(v)) continue;
      seen.add(v);
      if (Array.isArray(v)) {
        for (let i = v.length - 1; i >= 0; i--) stack.push([v[i], depth + 1]);
        continue;
      }
      if ('zpid' in v || (v.hdpData && v.hdpData.homeInfo)) {
        const rec = normalize(v);
        if (rec) {
          found.set(rec.zpid, merge(found.get(rec.zpid), rec));
          // homeInfo was already folded into rec; normalizing it on its own
          // would overwrite richer outer fields (e.g. "Pending" statusText).
          if (v.hdpData && v.hdpData.homeInfo && typeof v.hdpData.homeInfo === 'object') seen.add(v.hdpData.homeInfo);
        }
      }
      for (const k in v) {
        const c = v[k];
        if (c && (typeof c === 'object' || typeof c === 'string')) stack.push([c, depth + 1]);
      }
    }
    return [...found.values()];
  }

  /** zpid from a Zillow URL like /homedetails/123-Main-St/12345_zpid/ */
  function zpidFromUrl(url) {
    const m = String(url || '').match(/(\d{3,})_zpid/);
    return m ? m[1] : null;
  }

  CCX.saleCycle = saleCycle;
  CCX.normalize = normalize;
  CCX.mergeRecord = merge;
  CCX.extractProperties = extractProperties;
  CCX.zpidFromUrl = zpidFromUrl;
  CCX.toISODate = toISODate;
})(globalThis);
