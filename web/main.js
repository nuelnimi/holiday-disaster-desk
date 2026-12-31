import gsap from 'gsap';
import Lenis from 'lenis';
import { createPurl } from './purl.js';
import { createStory } from './story.js';
import { createDesk } from './desk.js';
import { bandRows, cloth, dressPage, YARN } from './knit.js';
const $ = (s) => document.querySelector(s), still = matchMedia('(prefers-reduced-motion: reduce)').matches;

dressPage();
const purl = createPurl($('#stage')); window.__purl = purl;
const lenis = still ? null : new Lenis({ lerp: 0.11, anchors: true });
let bands = [], state = null;
const heroBands = () => (bands.length ? bands : ['snowflake']);

const desk = createDesk({ purl, onState(s) {
  state = s; bands = s.sweater.map((b) => b.motif);
  $('.odo').innerHTML = String(s.visitors).padStart(6, '0').split('').map((d) => `<i>${d}</i>`).join('');
  const n = bands.length; $('.wall-p').textContent = n ? 'One row for every disaster you got through.' : 'One row for every disaster you got through. Yours is still blank, which is either lucky or suspicious.';
  $('.bands').replaceChildren(...[...s.sweater].reverse().map((b) => { const li = document.createElement('li'), d = document.createElement('div'), p = document.createElement('p'), c = cloth(bandRows(b.motif, 12), 12, 10); d.className = 'st'; d.style.backgroundImage = `url(${c.toDataURL()})`; d.style.backgroundSize = `${c.width / 2}px ${c.height / 2}px`; p.textContent = b.crisis; li.append(d, p); return li; }));
  $('.save-sweater').hidden = !n;
  const st = s.status, rows = [['Fly.io Sprite', 'The small computer Purl lives on', st.on_sprite], ['Thinking', 'The model that writes the plans', st.thinks_with], ['Pinecone', 'Finds memories by meaning, not by matching words', st.pinecone], ['Box', 'Files every receipt', st.box], ['Deepgram', 'Hears you shout and reads plans aloud', st.deepgram]];
  $('.board tbody').replaceChildren(...rows.map(([a, b, on]) => { const tr = document.createElement('tr'); for (const [i, t] of [a, b, on ? (typeof on === 'string' ? on : 'Connected') : 'Not connected'].entries()) { const td = document.createElement('td'); td.textContent = t; if (i === 2) td.className = on ? 'yes' : 'no'; tr.append(td); } return tr; }));
} });
desk.load().catch((e) => { $('.bubble').innerHTML = '<p></p>'; $('.bubble p').textContent = e.message; $('.bar-t').textContent = 'The desk is closed'; });

// Page order decides who is in charge of Purl.
const story = createStory($('#story'), purl), sections = ['top', 'story', 'desk', 'sweater', 'how'].map((id) => document.getElementById(id)), links = [...document.querySelectorAll('.dock a')];
let here = '';
function where() { const y = innerHeight * 0.5; return sections.find((s) => { const r = s.getBoundingClientRect(); return r.top <= y && r.bottom > y; })?.id ?? here; }
function frame(t) {
  lenis?.raf(t); const now = where();
  if (now !== here) { here = now; links.forEach((a) => a.classList.toggle('here', a.hash === `#${now}`)); if (now === 'top' || now === 'sweater') purl.setMood('idle'); if (now === 'desk' && !desk.busy) purl.setMood(desk.waiting ? 'offer' : 'idle'); }
  if (here === 'top') purl.setBands(heroBands()); else if (here !== 'story') purl.setBands(bands);
  story(t, here === 'story', heroBands()); purl.frame(t); requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if (!still) { gsap.from('.ln > span', { yPercent: 110, duration: 1.1, stagger: .12, ease: 'expo.out', delay: .1 }); gsap.from('.brand, .lede, .cta', { y: 22, opacity: 0, duration: .9, stagger: .09, ease: 'power3.out', delay: .4, clearProps: 'all' }); }

// Uglier.
const cv = (n, draw) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d')); return `url(${c.toDataURL()})`; };
document.body.style.setProperty('--stars', cv(240, (g) => { let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 46; i++) { g.fillStyle = ['#fff', '#fff', '#ffe66d', '#8cf', '#f9c'][i % 5]; const x = r() * 236 | 0, y = r() * 236 | 0; if (i % 7) g.fillRect(x, y, 2, 2); else { g.fillRect(x - 3, y, 8, 2); g.fillRect(x, y - 3, 2, 8); } } }));
document.body.style.setProperty('--flakes', cv(260, (g) => { g.fillStyle = '#fff'; let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(r() * 250 + 5, r() * 250 + 5, 1.5 + r() * 3, 0, 7); g.fill(); } }));
const tick = '★ WELCOME TO THE HOLIDAY DISASTER DESK ★ NO DISASTER TOO SMALL ★ SIGN OUR GUESTBOOK (THERE IS NO GUESTBOOK) ★ MOM CANNOT HAVE NUTS ★ PURL IS ON THE LINE ★ PLEASE DO NOT TELL AUNT RUTH ★ '; $('.ticker div').textContent = tick + tick;
const uglyBtn = $('.ugly'); function ugly(on) { document.body.dataset.ugly = on ? 2 : 1; uglyBtn.setAttribute('aria-pressed', on); uglyBtn.querySelector('span').textContent = on ? 'Too ugly' : 'Uglier'; try { localStorage.ugly = on ? 1 : ''; } catch { /* private window */ } }
uglyBtn.addEventListener('click', () => { const on = document.body.dataset.ugly !== '2'; const go = () => ugly(on); document.startViewTransition && !still ? document.startViewTransition(go) : go(); purl.jump(on ? 2 : 1); });
try { if (localStorage.ugly) ugly(true); } catch { /* private window */ }
addEventListener('pointerdown', (e) => { const s = e.target.closest?.('[data-purl]'); if (s) purl.jump(1); });

// A picture of the sweater, for sharing.
$('.save-sweater').addEventListener('click', async () => {
  await document.fonts.load('60px Caprasimo'); const rows = ['tree', ...bands.slice(-7)].flatMap((b) => bandRows(b, 60)), w = 18, h = 15, k = cloth(rows, w, h), c = document.createElement('canvas'); c.width = 1080; c.height = Math.max(1080, k.height + 330); const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = YARN.ink; g.textAlign = 'center'; g.font = '62px Caprasimo'; g.fillText(`I survived ${bands.length} disaster${bands.length === 1 ? '' : 's'}`, 540, 115); g.drawImage(k, 0, 170); g.font = '34px "Instrument Sans Variable"'; g.fillText('Knitted by Purl at the Holiday Disaster Desk', 540, 170 + k.height + 85);
  const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'my-disaster-sweater.png'; a.click();
});
