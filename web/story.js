// The scroll story: one red thread, five moments. Scroll moves it both ways.
import { bandYarns } from './knit.js';
const N = 200, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t);
const TAGS = [
  { t: '9:00', a: 'Go to the market', u: 0.15 }, { t: '10:45', a: 'Turkey goes in', u: 0.335 }, { t: '2:00', a: 'Collect the cake', u: 0.52, t2: '2:00', b: 'Make last year’s trifle', why: '₦6,500, and everyone loved it' },
  { t: '5:15', a: 'Fetch Aunt Ruth', u: 0.705, t2: '2:20', b: 'Tunde fetches Ruth', why: 'He has the car until 4' }, { t: '7:00', a: 'Dinner', u: 0.89 },
];
const CLUES = ['Mom: no nuts', 'Tunde has the car until 4', 'Trifle cost ₦6,500', 'Ruth’s bad knee', '₦20,000 left'];

export function createStory(root, purl) {
  const pin = root.querySelector('.pin'), caps = [...root.querySelectorAll('.cap')], paths = [...root.querySelectorAll('.yarn path')], box = root.querySelector('.tags'), svg = root.querySelector('.yarn');
  const tags = TAGS.map((d) => { const e = document.createElement('div'); e.className = 'tag'; e.innerHTML = `<i></i><b>${d.t}</b><span>${d.a}</span>${d.b ? `<div class="new"><b>${d.t2}</b><span>${d.b}</span><em>${d.why}</em></div>` : ''}`; box.append(e); return e; });
  const clues = CLUES.map((c) => { const e = document.createElement('div'); e.className = 'clue'; e.textContent = c; box.append(e); return e; });
  let W = 0, H = 0, p = 0, step = -1;
  const size = () => { W = pin.clientWidth; H = pin.clientHeight; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); };
  addEventListener('resize', size); size();
  const small = () => W < 760;
  const hang = (u, k) => { const w = small() ? W * 1.04 : W * 0.71, y = small() ? H * 0.35 : H * 0.48, s = Math.abs(Math.sin(u * Math.PI * 5.05 + k)); return [-0.02 * W + u * w, y - s * H * 0.045 + Math.sin(u * 5 + k * 2) * H * 0.02]; };
  const knot = (u) => { const cx = small() ? W * 0.5 : W * 0.36, a = u * Math.PI * 2, r = Math.min(W, H) * (small() ? 0.33 : 0.27), e = Math.sin(clamp(u, 0, 1) * Math.PI) ** 0.25;
    return [mix(u < 0.5 ? -20 : (small() ? W * 0.7 : W * 0.71), cx + r * 1.35 * Math.sin(a * 5 + 0.6) * Math.cos(a * 1.5), e), mix(H * 0.5, H * (small() ? 0.42 : 0.55) + r * 0.85 * Math.sin(a * 6.5 + 1) * Math.cos(a * 2 + 0.3), e)]; };
  function setStep(s, on) {
    if (s === step) return; step = s; caps.forEach((c, i) => c.classList.toggle('on', i === s));
    if (!on) return; purl.setMood(['idle', 'alarm', 'thinking', 'offer', 'joy'][s]);
  }
  return function frame(t, active, homeBands) {
    const r = root.getBoundingClientRect(), len = r.height - innerHeight, raw = clamp(-r.top / len);
    if (r.bottom < -50 || r.top > innerHeight + 50) return;
    p += (raw - p) * 0.14; if (Math.abs(raw - p) < 0.0004) p = raw;
    const q = p * 5; setStep(Math.min(4, Math.floor(q)), active);
    if (active) purl.setBands(q > 4.12 ? [...homeBands, 'plane'] : homeBands);
    const mess = ease(clamp((q - 0.85) / 0.55)) * (1 - ease(clamp((q - 2.45) / 0.7))), fixed = ease(clamp((q - 2.7) / 0.5)), k = fixed * 1.2;
    const pts = []; for (let i = 0; i <= N; i++) { const u = i / N, a = hang(u, k), b = knot(u), wob = Math.sin(t * 0.0016 + u * 9) * 3; pts.push([mix(a[0], b[0], mess), mix(a[1], b[1], mess) + wob]); }
    if (!small()) { const e = pts[N], b = pts[N - 6], calm = 6 * (1 - mess) ** 2, dx = (e[0] - b[0]) * calm + W * 0.03 * mess, dy = (e[1] - b[1]) * calm, gx = W * 0.8, gy = H * 0.8; for (let i = 1; i <= 24; i++) { const s = i / 24, r = 1 - s, c1 = [e[0] + dx, e[1] + dy], c2 = [gx - W * 0.07, gy + H * 0.03]; pts.push([0, 1].map((k) => r ** 3 * e[k] + 3 * r * r * s * c1[k] + 3 * r * s * s * c2[k] + s ** 3 * [gx, gy][k])); } }
    const d = 'M' + pts.map((v) => `${v[0].toFixed(1)} ${v[1].toFixed(1)}`).join('L'); paths.forEach((x) => x.setAttribute('d', d));
    const drop = ease(clamp((q - 0.95) / 0.6)) * (1 - ease(clamp((q - 2.6) / 0.6)));
    tags.forEach((e, i) => { const at = pts[Math.round(TAGS[i].u * N)], spin = Math.sin(t * 0.0013 + i * 1.7) * 2.2 + mess * (i % 2 ? 24 : -21);
      const x = small() ? mix(at[0], W * (0.12 + 0.19 * i), 1) : at[0], fall = drop * (H * (0.16 + (i % 3) * 0.06));
      const lift = small() ? (i % 2) * H * 0.0 : 0; e.style.transform = `translate(${x}px,${at[1] + fall + lift}px) rotate(${spin}deg) translateX(-50%)`; e.style.opacity = 1 - drop * 0.35; e.classList.toggle('done', q > 3.05 && !!TAGS[i].b); });
    clues.forEach((e, i) => { const a = clamp((q - 2.05 - i * 0.11) / 0.22) * (1 - clamp((q - 2.92 - i * 0.03) / 0.2)), cx = small() ? W * 0.5 : W * 0.36, an = -2.5 + i * 1.18, R = small() ? 0.25 : 0.24;
      e.style.opacity = a; e.style.transform = `translate(${cx + Math.cos(an) * W * R}px,${H * 0.56 + Math.sin(an) * H * 0.2}px) translate(-50%,-50%) scale(${0.7 + 0.3 * ease(a)}) rotate(${(i % 2 ? 3 : -3)}deg)`; e.style.setProperty('--c', bandYarns(['heart', 'car', 'cake', 'plane', 'gift'][i])[1]); });
  };
}
