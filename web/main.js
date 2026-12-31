import { wireTalk } from './talk.js';
import gsap from 'gsap';
import Lenis from 'lenis';
import { createWorld } from './world.js';
import { savePicture } from './sweaterpic.js';
import { createDesk } from './desk.js';
import { post } from './api.js';
import { homeCurrency } from './app/money.js';
import { bandRows, cloth, dressPage, YARN } from './knit.js';
const $ = (s) => document.querySelector(s), still = matchMedia('(prefers-reduced-motion: reduce)').matches;

dressPage(); gsap.ticker.lagSmoothing(0); // on a slow computer the words arrive on time and only the motion is shorter
const world = createWorld($('#stage')), { purl } = world; window.__world = world;
const lenis = still ? null : new Lenis({ lerp: 0.095, anchors: true }); window.__lenis = lenis;
const go = (to) => (lenis ? lenis.scrollTo(to, { duration: 1.6 }) : $(to).scrollIntoView());
let bands = [];
const heroBands = () => (bands.length ? bands : ['snowflake']);

const desk = createDesk({ purl, world, onState(s) {
  bands = s.sweater.map((b) => b.motif);
  $('.odo').innerHTML = String(s.visitors).padStart(6, '0').split('').map((d) => `<i>${d}</i>`).join('');
  const n = bands.length; $('.wall-p').textContent = n ? 'One row for every disaster you got through.' : 'One row for every disaster you got through. Yours is still blank, which is either lucky or suspicious.';
  $('.bands').replaceChildren(...[...s.sweater].reverse().map((b) => { const li = document.createElement('li'), d = document.createElement('div'), p = document.createElement('p'), c = cloth(bandRows(b.motif, 12), 12, 10); d.className = 'st'; d.style.backgroundImage = `url(${c.toDataURL()})`; d.style.backgroundSize = `${c.width / 2}px ${c.height / 2}px`; p.textContent = b.crisis; li.append(d, p); return li; }));
  $('.save-sweater').hidden = !n;
  const st = s.status, rows = [['Fly.io Sprite', 'The small computer Purl lives on', st.on_sprite], ['Thinking', 'The model that writes the plans and hears your voice', st.thinks_with], ['Pinecone', 'Finds memories by meaning, not by matching words', st.pinecone], ['Reminders', 'Wakes the computer up before each job, then lets it sleep', st.on_sprite], ...(st.mail ? [['Resend', 'Sends the reminder emails', true]] : []), ...(st.deepgram ? [['Deepgram', 'Hears you shout and reads plans aloud', true]] : [])];
  $('.board tbody').replaceChildren(...rows.map(([a, b, on]) => { const tr = document.createElement('tr'); for (const [i, t] of [a, b, on ? (typeof on === 'string' ? on : 'Connected') : 'Not connected'].entries()) { const td = document.createElement('td'); td.textContent = t; if (i === 2) td.className = on ? 'yes' : 'no'; tr.append(td); } return tr; }));
} });
desk.load().catch((e) => { $('.bubble').innerHTML = '<p></p>'; $('.bubble p').textContent = e.message; $('.bar-t').textContent = 'The desk is closed'; });

// ---- who is in charge of Purl, by place on the page ----
const sections = ['top', 'story', 'desk', 'sweater', 'how'].map((id) => document.getElementById(id)), links = [...document.querySelectorAll('.dock a')], caps = [...document.querySelectorAll('.cap')], dock = $('.dock');
let here = '', step = -1, poked = 0;
const where = () => { const y = innerHeight * 0.55; return sections.find((s) => { const r = s.getBoundingClientRect(); return r.top <= y && r.bottom > y; })?.id ?? here; };
function frame(t) {
  lenis?.raf(t); const y = scrollY, now = where(), q = world.story.q;
  if (now !== here) { here = now; links.forEach((a) => a.classList.toggle('here', a.hash === `#${now}`)); if (now !== 'story') step = -1; if (now === 'top' || now === 'sweater' || now === 'how') purl.setMood('idle'); if (now === 'desk' && !desk.busy) purl.setMood(desk.waiting ? 'offer' : 'idle'); }
  const s = Math.min(4, Math.floor(q)); caps.forEach((c, i) => { const on = i === s && here === 'story'; if (c.classList.contains('on') !== on) c.classList.toggle('on', on); });
  if (here === 'story') { if (s !== step) { step = s; purl.setMood(['idle', 'alarm', 'thinking', 'offer', 'joy'][s]); } if (q > 4.05) purl.knitBy(heroBands(), 'plane', Math.min(1, (q - 4.1) / 0.75)); else purl.setBands(heroBands()); }
  else if (here === 'top') purl.setBands(heroBands()); else if (here) purl.setBands(bands);
  dock.style.setProperty('--p', Math.min(1, y / (document.documentElement.scrollHeight - innerHeight)));
  world.render(t, y); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- the headline keeps breaking and mending ----
const SWAPS = [...document.querySelectorAll('.swap > span')]; let at = 0;
if (!still) {
  const chars = (el) => { el.innerHTML = el.textContent.split(' ').map((w) => `<span class="w">${[...w].map((c) => `<i>${c}</i>`).join('')}</span>`).join(' '); return el.querySelectorAll('i'); };
  const parts = SWAPS.map(chars), fixed = chars($('.keep'));
  gsap.set(SWAPS.slice(1), { autoAlpha: 0 });
  const arrive = (p, d = 0) => gsap.fromTo(p, { opacity: 0, filter: 'blur(14px)', yPercent: 40, rotation: 6 }, { opacity: 1, filter: 'blur(0px)', yPercent: 0, rotation: 0, duration: 0.85, stagger: 0.022, ease: 'power3.out', delay: d, clearProps: 'filter' });
  arrive(fixed, 0.1); arrive(parts[0], 0.6); gsap.from('.lede, .wish, .tell-note', { opacity: 0, y: 24, filter: 'blur(8px)', duration: 0.9, stagger: 0.12, delay: 1.05, ease: 'power3.out', clearProps: 'all' });
  setInterval(() => { if (here !== 'top' || document.hidden) return; const a = parts[at], ea = SWAPS[at]; at = (at + 1) % SWAPS.length; const b = parts[at], eb = SWAPS[at];
    gsap.to(a, { opacity: 0, filter: 'blur(12px)', yPercent: 60, rotation: (i) => (i % 2 ? 14 : -12), duration: 0.45, stagger: 0.014, ease: 'power2.in', onComplete: () => { gsap.set(ea, { autoAlpha: 0 }); gsap.set(eb, { autoAlpha: 1 }); arrive(b); const e = eb.dataset.fx; if (e === 'ring') world.ring(1.3); if (e === 'dark') { world.blackout(); purl.setMood('alarm'); setTimeout(() => here === 'top' && purl.setMood('idle'), 1700); } } }); }, 4200);
} else SWAPS.slice(1).forEach((s) => (s.hidden = true));

// ---- tell Purl about your Christmas, and she writes the day ----
const tell = $('.wish'), box = $('#tell'), note = $('.tell-note'), press = tell.querySelector('.chaos'), calm = note.innerHTML; let typing = 0;
const type = (text) => { clearInterval(typing); box.focus({ preventScroll: true }); if (still) { box.value = text; return; } let i = 0; box.value = ''; typing = setInterval(() => { i += 3; box.value = text.slice(0, i); box.scrollTop = 1e4; if (i >= text.length) clearInterval(typing); }, 16); };
tell.addEventListener('click', (e) => { const b = e.target.closest('[data-eg]'); if (b) { type(b.dataset.eg); note.innerHTML = calm; purl.setMood('joy'); setTimeout(() => purl.mood === 'joy' && purl.setMood('idle'), 1200); } });
box.addEventListener('pointerdown', () => clearInterval(typing)); box.addEventListener('keydown', (e) => { clearInterval(typing); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); tell.requestSubmit(); } });
const SAYS = ['Reading what you told me…', 'Counting back from the big moment…', 'Sharing out the jobs…', 'Checking nobody is in two places at once…'];
tell.addEventListener('submit', async (e) => {
  e.preventDefault(); if (press.disabled) return; clearInterval(typing); const text = (box.value.trim() || box.placeholder), d = new Date(), pad = (n) => String(n).padStart(2, '0'); box.value = text;
  press.disabled = true; tell.classList.add('busy'); press.firstElementChild.textContent = 'Purl is planning…'; purl.setMood('thinking'); let i = 0; note.textContent = SAYS[0]; const say = setInterval(() => { note.textContent = SAYS[i = Math.min(i + 1, 3)]; }, 1300);
  try {
    const p = await post('/api/plan', { text, today: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, now: d.getHours() * 60 + d.getMinutes(), currency: homeCurrency() });
    sessionStorage.purlPlan = JSON.stringify(p); purl.setMood('joy'); note.textContent = `Done. ${p.jobs.length} jobs, all ready in time. Opening your plan…`; setTimeout(() => { location.href = '/app#new'; }, still ? 0 : 650);
  } catch (err) { purl.setMood('oops'); note.innerHTML = '<b></b> <a href="/app#new">Answer five short questions instead</a>'; note.firstElementChild.textContent = err.message; ready(); }
  finally { clearInterval(say); }
});
const ready = () => { press.disabled = false; tell.classList.remove('busy'); press.firstElementChild.textContent = 'Plan my Christmas'; };
addEventListener('pageshow', (e) => { if (e.persisted) { ready(); note.innerHTML = calm; purl.setMood('idle'); } });
$('[data-tell]').addEventListener('click', () => setTimeout(() => box.focus({ preventScroll: true }), still ? 0 : 1700));

wireTalk((b, text, bad) => { if (b === '#crisis') return desk.say(text, bad); note.innerHTML = '<b></b>'; note.firstElementChild.textContent = bad ? text : 'Did I hear that right? Change anything, then press Plan my Christmas.'; purl.setMood(bad ? 'oops' : 'joy'); setTimeout(() => purl.setMood('idle'), 1500); });

// The app is fetched quietly while you read, so your plan opens at once even on a slow line.
const ahead = async () => { if (navigator.connection?.saveData) return; try { for (const [, u] of (await (await fetch('/app')).text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = u; l.as = u.endsWith('.css') ? 'style' : 'script'; if (l.as === 'script') l.crossOrigin = ''; document.head.append(l); } } catch { /* it will load when it is needed */ } };
if (document.readyState === 'complete') setTimeout(ahead, 1500); else addEventListener('load', () => setTimeout(ahead, 1500));

// ---- a loose thread follows the pointer ----
if (!still && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const svg = $('.strand'), path = svg.querySelectorAll('path'), P = Array.from({ length: 22 }, () => ({ x: -50, y: -50, vx: 0, vy: 0 })); let mx = -50, my = -50, seen = 0, a = 0; addEventListener('pointermove', (e) => { mx = e.clientX; my = e.clientY; if (!seen) P.forEach((p) => { p.x = mx; p.y = my; }); seen = performance.now(); }, { passive: true });
  const size = () => svg.setAttribute('viewBox', `0 0 ${innerWidth} ${innerHeight}`); size(); addEventListener('resize', size);
  gsap.ticker.add(() => { P[0].x = mx + 5; P[0].y = my + 9; for (let i = 1; i < P.length; i++) { const p = P[i], o = P[i - 1]; p.vx = p.vx * 0.72; p.vy = p.vy * 0.72 + 0.5; p.x += p.vx; p.y += p.vy; const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1, L = 6.5; if (d > L) { const nx = o.x + dx / d * L, ny = o.y + dy / d * L; p.vx += (nx - p.x) * 0.42; p.vy += (ny - p.y) * 0.42; p.x = nx; p.y = ny; } }
    a += ((performance.now() - seen < 1400 && seen ? 1 : 0) - a) * 0.07; svg.style.opacity = a; if (a < 0.01) return; let d = `M${P[0].x.toFixed(1)} ${P[0].y.toFixed(1)}`; for (let i = 1; i < P.length - 1; i++) d += `Q${P[i].x.toFixed(1)} ${P[i].y.toFixed(1)} ${((P[i].x + P[i + 1].x) / 2).toFixed(1)} ${((P[i].y + P[i + 1].y) / 2).toFixed(1)}`; path.forEach((p) => p.setAttribute('d', d)); });
}

// ---- things on the desk do something when you touch them ----
const free = (e) => !e.target.closest('a,button,input,textarea,label,summary,.win,.ask,.bubble,dialog,.how-in,.wall-copy,.dock');
let hovered = 0; addEventListener('pointermove', (e) => { if (e.timeStamp - hovered < 60) return; hovered = e.timeStamp; document.body.classList.toggle('can', free(e) && !!world.pick(e.clientX, e.clientY)); }, { passive: true });
addEventListener('click', (e) => { if (!free(e)) return; const n = world.pick(e.clientX, e.clientY); if (n === 'purl') { purl.jump(1); if (purl.mood === 'idle') { const m = ['joy', 'oops', 'offer'][poked++ % 3]; purl.setMood(m); setTimeout(() => purl.mood === m && purl.setMood('idle'), 1500); } } if (n === 'phone') { world.ring(0.9); purl.jump(1); if (here !== 'desk') setTimeout(() => go('#desk'), 700); } if (n === 'globe') world.shakeGlobe(); if (n === 'printer') world.print(); });

// ---- Uglier ----
const cv = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')); return `url(${c.toDataURL()})`; }, seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
document.body.style.setProperty('--stars', cv(240, (g) => { const r = seeded(7); for (let i = 0; i < 46; i++) { g.fillStyle = ['#fff', '#fff', '#ffe66d', '#8cf', '#f9c'][i % 5]; const x = r() * 236 | 0, y = r() * 236 | 0; if (i % 7) g.fillRect(x, y, 2, 2); else { g.fillRect(x - 3, y, 8, 2); g.fillRect(x, y - 3, 2, 8); } } }));
document.body.style.setProperty('--flakes', cv(260, (g) => { g.fillStyle = '#fff'; const r = seeded(3); for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(r() * 250 + 5, r() * 250 + 5, 1.5 + r() * 3, 0, 7); g.fill(); } }));
const tick = '★ WELCOME TO THE HOLIDAY DISASTER DESK ★ NO DISASTER TOO SMALL ★ SIGN OUR GUESTBOOK (THERE IS NO GUESTBOOK) ★ MOM CANNOT HAVE NUTS ★ PURL IS ON THE LINE ★ PLEASE DO NOT TELL AUNT RUTH ★ '; $('.ticker div').textContent = tick + tick;
const uglyBtn = $('.ugly'); function ugly(on) { document.body.dataset.ugly = on ? 2 : 1; world.setUgly(on); uglyBtn.setAttribute('aria-pressed', on); uglyBtn.querySelector('span').textContent = on ? 'Too ugly' : 'Uglier'; try { localStorage.ugly = on ? 1 : ''; } catch { /* private window */ } }
uglyBtn.addEventListener('click', () => { ugly(document.body.dataset.ugly !== '2'); purl.jump(2); });
try { if (localStorage.ugly) ugly(true); } catch { /* private window */ }

// ---- a picture of the sweater, for sharing ----
$('.save-sweater').addEventListener('click', () => savePicture(bands));
