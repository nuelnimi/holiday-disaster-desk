// The next time a holiday comes round, counted from a day written like 2026-12-31.
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const thanks = (y) => iso(y, 11, 22 + ((4 - new Date(Date.UTC(y, 10, 22)).getUTCDay() + 7) % 7));
const DAYS = { Christmas: (y) => iso(y, 12, 25), 'New Year': (y) => iso(y, 1, 1), Thanksgiving: thanks };
/** @returns {string|null} null when the kind has no fixed day */
export function usualDate(kind, today) { const f = DAYS[kind]; if (!f) return null; const y = Number(today.slice(0, 4)); return f(y) >= today ? f(y) : f(y + 1); }
