/* CompCompass — formatting helpers (shared by content script, popup, dashboard). */
(function (root) {
  const CCX = (root.CCX = root.CCX || {});

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  const money = (v, opts = {}) => {
    if (!isNum(v)) return '—';
    const abs = Math.abs(v);
    if (opts.short && abs >= 1e6) return (v < 0 ? '-' : '') + '$' + (abs / 1e6).toFixed(2) + 'M';
    if (opts.short && abs >= 1e3) return (v < 0 ? '-' : '') + '$' + Math.round(abs / 1e3) + 'K';
    return (v < 0 ? '-$' : '$') + Math.round(abs).toLocaleString('en-US');
  };

  const num = (v, digits = 0) =>
    isNum(v) ? v.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 }) : '—';

  const pct = (v, digits = 1) => (isNum(v) ? (v * 100).toFixed(digits) + '%' : '—');

  const date = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const monthsAgo = (iso, now = Date.now()) => {
    if (!iso) return null;
    const t = new Date(iso).getTime();
    if (isNaN(t)) return null;
    return Math.max(0, (now - t) / (1000 * 60 * 60 * 24 * 30.4375));
  };

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /** Parse "$350,000", "350K", "1.2M", "1,234 sqft" → number. */
  const parseNum = (v) => {
    if (isNum(v)) return v;
    if (v == null) return null;
    const s = String(v).trim().replace(/[$,\s]/g, '');
    if (!s) return null;
    const m = s.match(/^(-?\d*\.?\d+)([kKmM]?)/);
    if (!m) return null;
    let n = parseFloat(m[1]);
    if (/k/i.test(m[2])) n *= 1e3;
    if (/m/i.test(m[2])) n *= 1e6;
    return Number.isFinite(n) ? n : null;
  };

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  CCX.fmt = { isNum, money, num, pct, date, monthsAgo, esc, parseNum, uid };
})(globalThis);
