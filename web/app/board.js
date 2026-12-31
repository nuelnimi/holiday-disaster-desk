// The plan as knitting. Every person is a strand of yarn, and every job is a patch on it.
// Drag a patch along to change its time, or onto another strand to hand it over.
import { $, $$, esc, clock, hhmm, people, span, isoDay, minutesNow } from './ui.js';

const SNAP = 5;
export function boardHtml(S, tag) {
  const P = people(S), moment = S.tasks.find((t) => t.locked), jobs = S.tasks.filter((t) => !t.locked);
  const from = Math.max(0, Math.floor(Math.min(540, ...jobs.map((t) => t.start)) / 60) - 1), to = Math.min(24, Math.ceil(Math.max((moment?.start ?? 1140) + 45, ...jobs.map((t) => t.start + t.minutes)) / 60));
  const bad = new Set(S.check.problems.filter((p) => p.level === 'block').flatMap((p) => p.ids)), today = S.event.date === isoDay();
  const pos = (m) => `calc(var(--h) * ${((m - from * 60) / 60).toFixed(4)})`;
  const lanes = P.map((p) => {
    // Two patches that would touch go on separate rows of the same strand.
    const rows = []; const mine = jobs.filter((t) => t.owner === p.name).sort((a, b) => a.start - b.start).map((t) => { const need = Math.max(t.minutes, 78); let r = rows.findIndex((end) => end <= t.start); if (r < 0) { r = rows.length; rows.push(0); } rows[r] = t.start + need; return { t, r }; });
    const room = ({ t, r }) => Math.min(170, Math.min(to * 60, ...mine.filter((x) => x.r === r && x.t.start > t.start).map((x) => x.t.start)) - t.start - t.minutes);
    const n = Math.max(1, rows.length), free = p.hours?.data;
    return `<div class="lane" data-who="${esc(p.name)}" style="--y:${p.yarn};--t:${p.tint};--n:${n}"><div class="who"><b>${esc(p.name)}</b><small>${mine.length ? `${mine.filter((x) => !x.t.done).length} to do` : 'nothing yet'}</small></div>
      <div class="track">${free?.from ? `<i class="away" style="left:0;width:${pos(free.from)}"></i>` : ''}${free?.until ? `<i class="away" style="left:${pos(free.until)};right:0"></i>` : ''}<i class="yarn"></i>
      ${mine.map(({ t, r }) => `<button class="patch ${t.done ? 'done' : ''} ${bad.has(t.id) ? 'bad' : ''} ${t.hands_off ? 'soft' : ''} ${t.minutes < 78 ? 'slim' : ''} ${tag && t.tag !== tag ? 'faint' : ''}" data-job="${t.id}" data-k="job-${t.id}" style="left:${pos(t.start)};--w:calc(var(--h) * ${(t.minutes / 60).toFixed(4)});--room:calc(var(--h) * ${(room({ t, r }) / 60).toFixed(4)});top:${12 + r * 62}px" aria-label="${esc(t.title)}, ${clock(t.start)}, ${span(t.minutes)}, ${esc(t.owner)}${t.done ? ', done' : ''}. Press Enter to edit, or use the arrow keys to move it."><span class="body"></span><span class="lab"><b>${esc(t.title)}</b><small>${clock(t.start)}</small></span></button>`).join('')}</div></div>`;
  }).join('');
  return `<div class="board" style="--from:${from};--hours:${to - from}" data-from="${from}" data-to="${to}"><div class="hours"><span></span><div>${Array.from({ length: to - from }, (_, i) => `<time style="left:calc(var(--h) * ${i})">${(from + i) % 12 || 12} ${from + i < 12 ? 'am' : 'pm'}</time>`).join('')}</div></div>
    <div class="lanes">${lanes}<div class="over"><i class="end" style="left:${moment ? pos(moment.start) : 0}"><b>${esc(moment?.title ?? '')}, ${clock(moment?.start ?? 0)}</b></i>${today ? `<i class="now" style="left:${pos(minutesNow())}"><b>Now</b></i>` : ''}<i class="ghost" hidden><b></b></i></div></div></div>`;
}

export function wireBoard(root, S, { move, edit, add }) {
  const b = $('.board', root); if (!b) return; const wrap = b.parentElement, from = Number(b.dataset.from) * 60, to = Number(b.dataset.to) * 60;
  const fit = () => { const side = matchMedia('(max-width: 760px)').matches ? 74 : 128; b.style.setProperty('--side', `${side}px`); b.style.setProperty('--h', `${Math.max(82, (wrap.clientWidth - side - 4) / ((to - from) / 60))}px`); }; fit(); if (!wrap.dataset.seen) { wrap.dataset.seen = 1; const f = S.tasks.find((t) => !t.done && !t.locked); if (f) wrap.scrollLeft = Math.max(0, (f.start - from - 20) / 60 * parseFloat(b.style.getPropertyValue('--h'))); } const ro = new ResizeObserver(() => (b.isConnected ? fit() : ro.disconnect())); ro.observe(wrap);
  const H = () => parseFloat(getComputedStyle(b).getPropertyValue('--h')), ghost = $('.ghost', b), at = (m) => `${((m - from) / 60) * H()}px`;
  const laneAt = (y) => $$('.lane', b).find((l) => { const r = l.getBoundingClientRect(); return y >= r.top && y < r.bottom; });
  $$('.patch', b).forEach((el) => {
    const t = S.tasks.find((x) => x.id === el.dataset.job); let d = null;
    el.addEventListener('pointerdown', (e) => { if (e.button) return; const touch = e.pointerType === 'touch'; d = { x: e.clientX, y: e.clientY, on: false, start: t.start, who: t.owner, hold: touch ? setTimeout(() => { if (d) { d.ok = true; el.classList.add('held'); navigator.vibrate?.(12); } }, 240) : 0, ok: !touch, id: e.pointerId }; });
    el.addEventListener('pointermove', (e) => { if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.on) { if (Math.hypot(dx, dy) < 6) return; if (!d.ok) { clearTimeout(d.hold); d = null; return; } d.on = true; el.setPointerCapture(d.id); el.classList.add('drag'); b.classList.add('moving'); }
      d.start = Math.min(to - t.minutes, Math.max(from, Math.round((t.start + dx / H() * 60) / SNAP) * SNAP)); const l = laneAt(e.clientY); if (l) d.who = l.dataset.who; el.style.transform = `translate(${dx}px, ${dy}px)`; $$('.lane', b).forEach((x) => x.classList.toggle('aim', x === l && d.who !== t.owner)); ghost.hidden = false; ghost.style.left = at(d.start); $('b', ghost).textContent = `${clock(d.start)}${d.who !== t.owner ? `, ${d.who}` : ''}`; });
    const stop = (e) => { if (!d) return; clearTimeout(d.hold); const was = d; d = null; el.classList.remove('held'); if (!was.on) return; e.preventDefault(); b.classList.remove('moving'); ghost.hidden = true; el.dataset.moved = 1; setTimeout(() => delete el.dataset.moved, 50); if (e.type === 'pointercancel' || (was.start === t.start && was.who === t.owner)) { el.classList.remove('drag'); el.style.transform = ''; $$('.aim', b).forEach((x) => x.classList.remove('aim')); return; } move(t, { start: was.start, owner: was.who }); };
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop); el.addEventListener('contextmenu', (e) => d && e.preventDefault()); el.addEventListener('touchmove', (e) => { if (d?.on || d?.ok) e.preventDefault(); }, { passive: false });
    el.addEventListener('click', () => { if (!el.dataset.moved) edit(t); });
    el.addEventListener('keydown', (e) => { const dx = { ArrowLeft: -SNAP, ArrowRight: SNAP }[e.key] * (e.shiftKey ? 6 : 1), dy = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (!dx && !dy) return; e.preventDefault(); const L = $$('.lane', b).map((l) => l.dataset.who), i = L.indexOf(t.owner); move(t, { start: Math.min(1435, Math.max(0, t.start + (dx || 0))), owner: L[Math.min(L.length - 1, Math.max(0, i + (dy || 0)))] }); });
  });
  $$('.track', b).forEach((tr) => tr.addEventListener('click', (e) => { if (e.target.closest('.patch')) return; const m = from + Math.floor((e.clientX - tr.getBoundingClientRect().left) / H() * 4) * 15; add({ start: hhmm(Math.max(0, m)), owner: tr.parentElement.dataset.who }); }));
}
