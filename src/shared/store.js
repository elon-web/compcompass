/*
 * CompCompass — persistence on chrome.storage.local.
 *   workspace : the deal you're working on right now (subject, comps, deal inputs)
 *   deals     : saved deals, each with a frozen comp report snapshot
 *   settings  : ARV adjustments & deal defaults
 */
(function (root) {
  const CCX = (root.CCX = root.CCX || {});
  const area = () => chrome.storage.local;
  const { uid } = CCX.fmt;

  const emptyWorkspace = () => ({ subject: null, comps: [], dealId: null, updatedAt: Date.now() });

  async function get(key, fallback) {
    const r = await area().get(key);
    return r[key] === undefined ? fallback : r[key];
  }
  const set = (key, value) => area().set({ [key]: value });

  async function getSettings() {
    const s = await get('settings', {});
    const D = CCX.calc.DEFAULT_SETTINGS;
    return { ...D, ...s, conditionAdj: { ...D.conditionAdj, ...(s.conditionAdj || {}) } };
  }
  const saveSettings = (s) => set('settings', s);

  const getWorkspace = async () => ({ ...emptyWorkspace(), ...(await get('workspace', {})) });
  async function updateWorkspace(mutator) {
    const ws = await getWorkspace();
    const next = (await mutator(ws)) || ws;
    next.updatedAt = Date.now();
    await set('workspace', next);
    return next;
  }
  const resetWorkspace = () => set('workspace', emptyWorkspace());

  // Older saves may carry retired statuses; fold them into the two current ones.
  const getDeals = async () => (await get('deals', [])).map((d) => (d.status === normStatus(d.status) ? d : { ...d, status: normStatus(d.status) }));
  const saveDeals = (d) => set('deals', d);

  const STATUSES = ['Underwriting', 'Offered'];
  const normStatus = (st) => (STATUSES.includes(st) ? st : /offer|contract|closed/i.test(st || '') ? 'Offered' : 'Underwriting');

  /** Snapshot the workspace into a saved ARV report (update it if it came from one). */
  async function saveDealFromWorkspace(meta = {}, asNew = false) {
    const [ws, settings, deals] = await Promise.all([getWorkspace(), getSettings(), getDeals()]);
    if (!ws.subject) throw new Error('Set a subject property before saving.');
    const arv = CCX.calc.computeArv(ws.subject, ws.comps, settings);
    const existing = !asNew && ws.dealId ? deals.find((d) => d.id === ws.dealId) : null;
    const now = Date.now();
    const deal = {
      ...(existing || { id: uid(), createdAt: now, status: 'Underwriting', notes: '' }),
      ...meta,
      name: meta.name || (existing && existing.name) || ws.subject.address || `Report ${new Date(now).toLocaleDateString()}`,
      updatedAt: now,
      subject: ws.subject,
      comps: ws.comps,
      settings,
      summary: summarize(arv),
    };
    deal.status = normStatus(deal.status);
    const next = existing ? deals.map((d) => (d.id === deal.id ? deal : d)) : [deal, ...deals];
    await saveDeals(next);
    await updateWorkspace((w) => { w.dealId = deal.id; });
    return deal;
  }

  const summarize = (arv) => ({
    arv: arv.arv,
    low: arv.low,
    high: arv.high,
    confidence: arv.confidence,
    compCount: arv.used,
    listPrice: arv.listPrice,
    listPct: arv.listPct,
    avgDom: arv.dom.avgDom,
    avgDaysToPending: arv.dom.avgDaysToPending,
  });

  /** Load a saved deal back into the workspace for editing on Zillow. */
  async function loadDealIntoWorkspace(id) {
    const deals = await getDeals();
    const d = deals.find((x) => x.id === id);
    if (!d) throw new Error('Deal not found');
    await set('workspace', { subject: d.subject, comps: d.comps || [], dealId: d.id, updatedAt: Date.now() });
    return d;
  }

  async function updateDeal(id, patch) {
    const deals = await getDeals();
    const next = deals.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: Date.now() } : d));
    await saveDeals(next);
    return next.find((d) => d.id === id);
  }

  async function deleteDeal(id) {
    const deals = await getDeals();
    await saveDeals(deals.filter((d) => d.id !== id));
    const ws = await getWorkspace();
    if (ws.dealId === id) await updateWorkspace((w) => { w.dealId = null; });
  }

  const onChange = (fn) =>
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === 'local') fn(changes);
    });

  CCX.store = {
    getSettings, saveSettings, getWorkspace, updateWorkspace, resetWorkspace,
    getDeals, saveDeals, saveDealFromWorkspace, loadDealIntoWorkspace, updateDeal, deleteDeal, onChange,
    DEAL_STATUSES: STATUSES,
    summarize,
  };
})(globalThis);
