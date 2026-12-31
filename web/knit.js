// Draws knitting. One stitch is two leaning drops of yarn. The page trim, Purl's sweater,
// the receipts and the picture you can save all come from this file.
export const YARN = { white: '#ffffff', ink: '#211d26', red: '#e0252f', green: '#0c7a4a', gold: '#ffb71b', pink: '#ff74ac', sky: '#58b9f2', violet: '#7a5af0', cream: '#fff3df', brown: '#8a4b2a' };

// 9 by 9. "." is the background, a b c are the three colours of the band.
const M = {
  plane: ['....a....', '....a....', '...aba...', '.aaabaaa.', 'aaaabaaaa', '...aba...', '....a....', '..aabaa..', '.........'],
  cake: ['....c....', '....b....', '..aaaaa..', '..acaca..', '..aaaaa..', '.bbbbbbb.', '.acacaca.', '.aaaaaaa.', 'bbbbbbbbb'],
  snowflake: ['....a....', '.a..a..a.', '..a.a.a..', '...aba...', 'aaabcbaaa', '...aba...', '..a.a.a..', '.a..a..a.', '....a....'],
  tree: ['....c....', '....a....', '...aaa...', '...aba...', '..aaaaa..', '..acaba..', '.aaaaaaa.', '....b....', '....b....'],
  gift: ['..b...b..', '.b.b.b.b.', '...bbb...', 'aaaabaaaa', 'aaaabaaaa', 'bbbbbbbbb', 'aaaabaaaa', 'aaaabaaaa', 'aaaabaaaa'],
  car: ['.........', '..aaaaa..', '..acaca..', '.aacacaa.', 'aaaaaaaaa', 'baaaaaaab', 'aaaaaaaaa', '.cc...cc.', '.cc...cc.'],
  bulb: ['...bbb...', '...bbb...', '..aaaaa..', '.aacaaaa.', '.acaaaaa.', '.aaaaaaa.', '..aaaaa..', '...aaa...', '....a....'],
  turkey: ['.........', '...aaa...', '..aaaaa..', '.aacaaaab', '.aaaaaabb', '.aaaaaaa.', 'c.aaaaa.c', 'ccccccccc', '.........'],
  house: ['....a....', '...aaa...', '..aaaaa..', '.aaaaaaa.', 'aaaaaaaaa', '.bcbbbcb.', '.bbbbbbb.', '.bbbabbb.', '.bbbabbb.'],
  heart: ['.........', '.aa...aa.', 'aaaa.aaaa', 'aacaaaaaa', 'aaaaaaaaa', '.aaaaaaa.', '..aaaaa..', '...aaa...', '....a....'],
  clock: ['..aaaaa..', '.accccca.', 'acccbccca', 'acccbccca', 'acccbbbca', 'accccccca', 'accccccca', '.accccca.', '..aaaaa..'],
  star: ['....a....', '....a....', '...aba...', 'aaabbbaaa', '.aabbbaa.', '..abbba..', '..aabaa..', '.aa...aa.', '.a.....a.'],
  fire: ['....a....', '...aa....', '...aaa.a.', '.a.aaaaa.', '.aaabaaa.', 'aaabbaaaa', 'aabbcbbaa', '.abccbba.', '..bbbbb..'],
  phone: ['.aaaaaaa.', 'aaaaaaaaa', 'aa.....aa', '...bbb...', '..aaaaa..', '.aacccaa.', '.acacaca.', '.aacccaa.', '.aaaaaaa.'],
};
export const MOTIFS = M;
const SET = {
  plane: ['sky', 'white', 'violet', 'gold'], cake: ['green', 'pink', 'white', 'red'], snowflake: ['red', 'white', 'sky', 'gold'], tree: ['pink', 'green', 'brown', 'gold'],
  gift: ['gold', 'red', 'white', 'green'], car: ['green', 'red', 'gold', 'white'], bulb: ['violet', 'gold', 'white', 'pink'], turkey: ['sky', 'brown', 'white', 'cream'],
  house: ['violet', 'red', 'cream', 'gold'], heart: ['white', 'red', 'pink', 'pink'], clock: ['pink', 'violet', 'ink', 'white'], star: ['green', 'gold', 'white', 'red'],
  fire: ['ink', 'red', 'gold', 'white'], phone: ['gold', 'red', 'ink', 'white'],
};
/** The four yarns of a band: background, a, b, c. */
export const bandYarns = (motif) => (SET[motif] ?? SET.star).map((n) => YARN[n]);

/** Rows of colour for one band: a border, the picture repeated, a border. */
export function bandRows(motif, width, gap = 3) {
  const [bg, a, b, c] = bandYarns(motif), art = M[motif] ?? M.star, map = { '.': bg, a, b, c }, step = 9 + gap;
  const line = (f) => Array.from({ length: width }, (_, x) => f(x));
  return [line((x) => (x % 2 ? a : bg)), ...art.map((r) => line((x) => { const k = x % step; return k < 9 ? map[r[k]] : bg; })), line((x) => (x % 2 ? bg : a))];
}

const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
const stamps = new Map();
function stamp(hex, w, h) {
  const key = `${hex}|${w}|${h}`;
  if (stamps.has(key)) return stamps.get(key);
  const c = document.createElement('canvas'); c.width = w + 4; c.height = Math.ceil(h * 1.7);
  const g = c.getContext('2d'); g.translate(2 + w / 2, h * 0.2);
  for (const s of [-1, 1]) {
    const gr = g.createLinearGradient(0, 0, s * w * 0.5, 0);
    gr.addColorStop(0, shade(hex, -0.26)); gr.addColorStop(0.45, hex); gr.addColorStop(0.75, shade(hex, 0.16)); gr.addColorStop(1, shade(hex, -0.18));
    g.fillStyle = gr; g.beginPath();
    g.moveTo(s * w * 0.02, h * 1.28); g.bezierCurveTo(s * w * 0.04, h * 0.7, s * w * 0.2, h * 0.12, s * w * 0.42, -h * 0.06);
    g.bezierCurveTo(s * w * 0.58, h * 0.1, s * w * 0.5, h * 0.62, s * w * 0.02, h * 1.28); g.fill();
    g.strokeStyle = shade(hex, -0.3); g.globalAlpha = 0.28; g.lineWidth = Math.max(0.5, w * 0.035);
    for (const o of [0.2, 0.34]) { g.beginPath(); g.moveTo(s * w * (o - 0.13), h * 0.95); g.quadraticCurveTo(s * w * o, h * 0.5, s * w * (o + 0.1), h * 0.12); g.stroke(); }
    g.globalAlpha = 1;
  }
  stamps.set(key, c); return c;
}

/** Paints rows of hex colours as stitches. A null stitch is left empty. */
export function paint(g, rows, w, h, x0 = 0, y0 = 0) {
  rows.forEach((r, y) => {
    r.forEach((hex, x) => { if (hex) { g.fillStyle = shade(hex, -0.3); g.fillRect(x0 + x * w, y0 + y * h, w, h + 0.5); } });
  });
  rows.forEach((r, y) => r.forEach((hex, x) => { if (hex) g.drawImage(stamp(hex, w, h), x0 + x * w - 2, y0 + y * h - h * 0.3); }));
}

export function cloth(rows, w = 10, h = 8) {
  const c = document.createElement('canvas'); c.width = rows[0].length * w; c.height = rows.length * h;
  paint(c.getContext('2d'), rows, w, h); return c;
}

/** Repeating trim for the page edges, as CSS backgrounds. */
export function dressPage(root = document) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  for (const el of root.querySelectorAll('[data-knit]')) {
    const names = el.dataset.knit.split(' '), w = Number(el.dataset.stitch ?? 7);
    const rows = names.flatMap((n) => bandRows(n, 12));
    const c = cloth(rows, w * dpr, Math.round(w * 0.86 * dpr));
    el.style.backgroundImage = `url(${c.toDataURL()})`;
    el.style.backgroundSize = `${c.width / dpr}px ${c.height / dpr}px`;
    el.style.height = `${c.height / dpr}px`;
  }
}
