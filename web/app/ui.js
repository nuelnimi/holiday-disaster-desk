// Small helpers every screen uses.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clock = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m % 1440 < 720 ? 'am' : 'pm'}`;
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const isoDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const longDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const span = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export const minutesNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
/** An example price that looks right in this money. */
export const sample = (cur, n) => `${cur}${(n * ({ '₦': 100, KSh: 50, '₹': 30, R: 10, '₵': 10 }[cur] ?? 1)).toLocaleString('en-US')}`;
const ic = (p) => `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
/** The few icons the app needs, all drawn with one line weight. */
export const cars = { bell: ic('M5 13.5V9a5 5 0 0 1 10 0v4.5l1.5 1.5h-13zM8.5 17.5h3'), left: ic('M12 5l-5 5 5 5'), right: ic('M8 5l5 5-5 5'), plus: ic('M10 4v12M4 10h12'), minus: ic('M4 10h12'), x: ic('M6 6l8 8M14 6l-8 8'), gear: ic('M3 6h8M15 6h2M3 14h2M9 14h8M13 4v4M7 12v4'), cal: ic('M4 5h12v11H4zM4 9h12M7 3v3M13 3v3'), note: ic('M5 3h7l3 3v11H5zM8 9h4M8 12h4') };
export const TAGS = ['food', 'travel', 'house', 'gifts', 'people'];
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const STRANDS = [['#e02a35', '#fdecec'], ['#12905a', '#e7f6ee'], ['#2b8fd0', '#e6f3fb'], ['#e09a00', '#fff4d9'], ['#7a5af0', '#f0ecff'], ['#e0569a', '#ffeaf3'], ['#8a4b2a', '#f7ece5'], ['#1f9a9a', '#e3f5f5']];
/** Everybody in the family, you first, each with their own yarn. */
export function people(S) {
  const names = ['You', ...S.constraints.filter((c) => c.kind === 'person').map((c) => c.data.name)];
  for (const t of S.tasks) if (t.owner !== 'Everyone' && !names.includes(t.owner)) names.push(t.owner);
  return names.map((name, i) => ({ name, yarn: STRANDS[i % STRANDS.length][0], tint: STRANDS[i % STRANDS.length][1], rule: S.constraints.find((c) => c.kind === 'person' && c.data.name === name), hours: S.constraints.find((c) => c.kind === 'window' && !c.data.words && c.data.owner === name), car: S.constraints.find((c) => c.kind === 'window' && c.data.words && c.data.owner === name) }));
}
export const yarnOf = (S, who) => people(S).find((p) => p.name === who) ?? { yarn: '#211d26', tint: '#f1eef3' };

const VERB = (w) => (/(ch|sh|ss|x|zz)es$/i.test(w) ? w.slice(0, -2) : /[^aeiou]ies$/i.test(w) ? `${w.slice(0, -3)}y` : /[^s]s$/i.test(w) ? w.slice(0, -1) : w);
const GUESS = { food: /\b(cook|bake|roast|grill|fry|cake|turkey|chicken|rice|drinks?|dessert|salad|soup|food|lunch|dinner|breakfast|snacks?|bread|pie|trifle|jollof|meat|fish)\b/i, travel: /\b(airport|drive|pick up|collect .* from|station|bus|taxi|flight|fetch|petrol|fuel)\b/i, gifts: /\b(gifts?|presents?|wrap)\b/i, house: /\b(clean|tidy|table|lights?|decorat\w*|chairs?|sweep|laundry|beds?|tree|generator)\b/i, people: /\b(call|phone|invite|text|tell|greet)\b/i };
export const guessTag = (s) => Object.keys(GUESS).find((k) => GUESS[k].test(s)) ?? '';
/** Reads one typed line, like "Tunde collects drinks at 4pm ₦3,000 #food". No AI, so it is instant. */
export function readLine(line, S) {
  let s = ` ${line} `; const out = { title: '', start: null, minutes: null, cost: null, owner: 'You', tag: '', food: false };
  const take = (re, fn) => { const m = re.exec(s); if (m && fn(m) !== false) s = s.replace(m[0], ' '); };
  take(/\s#([\p{L}\d-]{2,20})/u, (m) => { out.tag = m[1].toLowerCase(); });
  const cur = `(?:${[S.currency, '$', '₦', '£', '€', '₵', '₹'].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`; // a different sign is a slip, not part of the name
  take(new RegExp(`\\s(?:for |costs? )?${cur}\\s?(\\d[\\d,]*(?:\\.\\d+)?)(k)?(?=\\W)`, 'i'), (m) => { out.cost = Math.round(Number(m[1].replaceAll(',', '')) * (m[2] ? 1000 : 1)); });
  take(/\s(?:for |takes )?(\d+(?:\.\d+)?)\s?(minutes?|mins?|hours?|hrs?|h)(?=\W)/i, (m) => { out.minutes = Math.round(Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1)); });
  take(/\s(?:at |by |from )?(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)(?=\W)/i, (m) => { const h = Number(m[1]); if (h < 1 || h > 12) return false; out.start = (h % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2] ?? 0); });
  if (out.start === null) take(/\s(?:at |by )?([01]?\d|2[0-3]):([0-5]\d)(?=\W)/, (m) => { out.start = Number(m[1]) * 60 + Number(m[2]); });
  if (out.start === null) take(/\sat (\d{1,2})(?=\W)/i, (m) => { const h = Number(m[1]); if (h > 23) return false; out.start = (h < 7 ? h + 12 : h) * 60; });
  if (out.start === null) take(/\s(?:at )?(noon|midday)(?=\W)/i, () => { out.start = 720; });
  const names = people(S).map((p) => p.name).filter((n) => n !== 'You').sort((a, b) => b.length - a.length);
  for (const n of names) { const e = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), first = new RegExp(`^\\s*${e}\\s+(?:to |will |should )?(\\S+)`, 'i').exec(s);
    if (first) { out.owner = n; s = s.replace(first[0], ` ${/\s(to|will|should)\s/i.test(first[0]) ? first[1] : VERB(first[1])}`); break; }
    const by = new RegExp(`\\s(?:by |with |@)${e}(?=\\W)`, 'i').exec(s); if (by) { out.owner = n; s = s.replace(by[0], ' '); break; } }
  s = s.replace(/^\s*(i|me) (?:will |have to |need to )?/i, ' ').replace(/\s+/g, ' ').replace(/^[\s,.;-]+|[\s,;-]+$/g, ''); out.title = cap(s).slice(0, 90);
  out.tag ||= guessTag(out.title); out.food = out.tag === 'food'; out.hands_off = /\b(roast|bake|oven|slow.cook|marinate|simmer|charge)/i.test(out.title) && (out.minutes ?? 0) >= 60; return out;
}
/** The first free half hour for somebody, so a job typed without a time still lands somewhere sensible. */
export function freeSlot(S, who, minutes = 30) {
  const by = S.constraints.find((c) => c.kind === 'deadline')?.data.by ?? 1140, busy = S.tasks.filter((t) => t.owner === who && !t.hands_off && !t.done), from = S.event.date === isoDay() ? Math.ceil((minutesNow() + 5) / 15) * 15 : 540;
  for (let t = from; t + minutes <= by; t += 15) if (!busy.some((b) => t < b.start + b.minutes && b.start < t + minutes)) return t;
  return Math.max(0, by - minutes);
}
