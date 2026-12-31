// Setting up a holiday: four short steps on the left, and the day taking shape on the right.
import gsap from 'gsap';
import { $, $$, esc, isoDay, longDate, clock, hhmm, still, cap, cars, readLine, freeSlot, minutesNow } from './ui.js';
import { firstPlan } from './ideas.js';
import { usualDate } from '../../server/dates.js';
import { badge, homeCurrency } from './views.js';

const KINDS = [['Christmas', 'tree', 'Christmas dinner'], ['New Year', 'star', 'New Year dinner'], ['Birthday', 'cake', 'Birthday party'], ['Thanksgiving', 'turkey', 'Thanksgiving dinner'], ['Family visit', 'house', 'Family get-together'], ['Something else', 'gift', '']];
const MEALS = [['Breakfast', 540], ['Lunch', 780], ['Dinner', 1140], ['Party', 1200]], FOODS = ['nuts', 'dairy', 'gluten', 'eggs', 'shellfish'], COINS = ['$', '₦', '£', '€', '₵', 'KSh', 'R', '₹', 'C$', 'A$'];
const STEPS = ['Occasion', 'Date', 'People', 'Budget', 'Plan'], LAST = 4, STEP = 15;
const quick = (c) => ({ '₦': [30000, 75000, 150000, 300000], KSh: [5000, 15000, 30000, 60000], '₹': [3000, 8000, 15000, 30000], R: [1000, 2500, 5000, 10000], '₵': [500, 1500, 3000, 6000] }[c] ?? [100, 250, 500, 1000]);
const blank = () => ({ step: 0, far: 0, kind: null, name: '', date: isoDay(new Date(Date.now() + 864e5)), month: null, moment: 'Dinner', time: 1140, people: [], allergies: [], currency: homeCurrency(), budget: null, jobs: null, from: '', told: false, remember: [] });
let d = blank();
const key = () => JSON.stringify([d.kind, d.time, d.date, d.people]);
/** Opens the last step with a plan Purl has already written on the front page. */
export function load(p) { const i = KINDS.findIndex((k) => k[0] === p.kind); d = { ...blank(), ...p, kind: i < 0 ? 5 : i, step: LAST, far: LAST, dated: true, told: true, jobs: p.jobs.map((j) => ({ ...j, on: true })) }; d.from = key(); }
export const reset = () => { d = blank(); };
const num = (n) => n.toLocaleString('en-US'), YARN = ['#12905a', '#2b8fd0', '#e09a00', '#7a5af0', '#e0569a', '#8a4b2a', '#1f9a9a', '#e02a35'];

function calendar() {
  const [y, m] = (d.month ?? d.date.slice(0, 7)).split('-').map(Number), first = new Date(y, m - 1, 1), pad = (first.getDay() + 6) % 7, days = new Date(y, m, 0).getDate(), today = isoDay();
  return `<div class="cal"><div class="cal-h"><b aria-live="polite">${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button type="button" data-m="-1" aria-label="Month before" ${`${y}-${String(m).padStart(2, '0')}` <= today.slice(0, 7) ? 'disabled' : ''}>${cars.left}</button><button type="button" data-m="1" aria-label="Next month">${cars.right}</button></div>
    <div class="cal-g">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((x) => `<span>${x}</span>`).join('')}${'<i></i>'.repeat(pad)}${Array.from({ length: days }, (_, i) => { const iso = isoDay(new Date(y, m - 1, i + 1)); return `<button type="button" data-day="${iso}" ${iso < today ? 'disabled' : ''} aria-pressed="${iso === d.date}" aria-label="${longDate(iso)}" class="${iso === today ? 'now' : ''}">${i + 1}</button>`; }).join('')}</div></div>`;
}
const views = [
  () => `<h1>What are we planning?</h1><p class="sub">Pick the closest one. You can rename it.</p><div class="kinds" role="group" aria-label="Occasion">${KINDS.map(([n, m], i) => `<button type="button" data-kind="${i}" aria-pressed="${d.kind === i}">${badge(m)}<b>${n}</b></button>`).join('')}</div>
    <label class="f">Name<input name="name" maxlength="60" autocomplete="off" value="${esc(d.name)}" placeholder="Christmas dinner"></label>`,
  () => `<h1>When is it?</h1><p class="sub">Every job has to be ready by this time.</p><div class="when">${calendar()}<div class="tm"><span class="lbl">What is the big moment?</span><div class="meals" role="group" aria-label="The big moment">${MEALS.map(([n, t]) => `<button type="button" data-meal="${n}" data-t="${t}" aria-pressed="${d.moment === n}">${n}</button>`).join('')}</div>
    <span class="lbl" id="rb">Ready by</span><div class="stepper" role="group" aria-labelledby="rb"><button type="button" data-t-by="-${STEP}" aria-label="Earlier">${cars.minus}</button><input name="time" type="time" value="${hhmm(d.time)}" aria-label="Ready by"><button type="button" data-t-by="${STEP}" aria-label="Later">${cars.plus}</button></div></div></div>`,
  () => `<h1>Who is involved?</h1><p class="sub">Purl shares jobs between helpers and never plans food that could hurt someone.</p>
    <label class="f" for="who">People helping</label><div class="chips">${d.people.map((p, i) => `<span class="chip" style="--y:${YARN[i % 8]}">${esc(p)}<button type="button" data-drop="${i}" aria-label="Remove ${esc(p)}">${cars.x}</button></span>`).join('')}<input id="who" maxlength="24" autocomplete="off" placeholder="${d.people.length ? 'Add another' : 'Type a name, then press Enter'}"></div>
    <label class="f" for="al">Allergies <small>optional</small></label><div class="alrow"><input id="al" maxlength="24" autocomplete="off" placeholder="Who, for example Mom"><div class="meals" role="group" aria-label="Cannot have">${FOODS.map((x) => `<button type="button" data-food="${x}">${cap(x)}</button>`).join('')}</div></div>
    ${d.allergies.length ? `<ul class="als">${d.allergies.map((a, i) => `<li>${esc(a.who)} cannot have ${esc(a.avoid)}<button type="button" data-noal="${i}" aria-label="Remove">${cars.x}</button></li>`).join('')}</ul>` : ''}`,
  () => `<h1>What can you spend?</h1><p class="sub">Purl never plans past this. You can change it later, or leave it out.</p>
    <div class="cash"><select name="currency" aria-label="Currency">${[...new Set([d.currency, ...COINS])].map((c) => `<option ${c === d.currency ? 'selected' : ''}>${c}</option>`).join('')}</select><input name="budget" inputmode="numeric" autocomplete="off" aria-label="Budget" placeholder="0" value="${d.budget === null ? '' : num(d.budget)}"></div>
    <div class="meals">${quick(d.currency).map((n) => `<button type="button" data-cash="${n}" aria-pressed="${d.budget === n}">${d.currency}${num(n)}</button>`).join('')}</div>`,
  () => `<h1>${d.told ? `Your ${esc(d.name)} plan` : 'Here is a plan to start from'}</h1><p class="sub">${d.told ? 'Purl wrote this from what you told her. Nothing is saved yet. ' : ''}Untick what you do not need and change what you like. Times count back from ${esc(d.moment.toLowerCase())} at ${clock(d.time)}.</p>
    <ul class="first">${d.jobs.map((j, i) => `<li class="${j.on ? '' : 'off'}"><input class="tick" type="checkbox" data-on="${i}" ${j.on ? 'checked' : ''} aria-label="Keep: ${esc(j.title)}"><input type="time" data-at="${i}" value="${hhmm(j.start)}" aria-label="Time"><input data-job="${i}" value="${esc(j.title)}" maxlength="90" aria-label="Job"><select data-who="${i}" aria-label="Who does it">${['You', ...d.people].map((p) => `<option ${p === j.owner ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></li>`).join('')}</ul>
    <div class="line"><input id="more" maxlength="160" autocomplete="off" placeholder="Add your own, like “Call Grandma at 10am”" aria-label="Add your own job"><button type="button" class="plain" data-add>Add</button></div>`,
];
/** Written again only when an answer it depends on has changed, so your edits are safe when you go back. */
function writePlan() { const from = key(); if (d.jobs && d.from === from) return; const now = d.date === isoDay() ? Math.ceil((minutesNow() + 10) / 15) * 15 : 420; d.from = from; d.told = false; d.jobs = firstPlan({ kind: KINDS[d.kind]?.[0], time: d.time, people: d.people, earliest: Math.min(now, 1380) }); }
const like = () => ({ currency: d.currency, event: { date: d.date }, tasks: d.jobs.filter((j) => j.on), constraints: [{ kind: 'deadline', data: { by: d.time } }, ...d.people.map((name) => ({ kind: 'person', data: { name } }))] });
const preview = () => { const line = (l, v) => `<div class="${v ? '' : 'nil'}"><dt>${l}</dt><dd>${v || '<i></i>'}</dd></div>`;
  return `<h2>${esc(d.name) || '<span>Your holiday</span>'}</h2><dl>${line('When', d.far > 0 ? `${longDate(d.date)}` : '')}${line(esc(d.moment), d.far > 0 ? clock(d.time) : '')}${line('Helping', d.people.map((p, i) => `<span class="dot" style="--y:${YARN[i % 8]}">${esc(p)}</span>`).join(' '))}${line('Never serve', [...new Set(d.allergies.map((a) => a.avoid))].map(esc).join(', '))}${line('Budget', d.budget === null ? '' : `${esc(d.currency)}${num(d.budget)}`)}${d.jobs && d.step === LAST ? line('Jobs', `${d.jobs.filter((j) => j.on).length}`) : ''}</dl>`; };

export const startHtml = () => `<section class="setup"><form class="panel" data-form="start" novalidate><ol class="steps">${STEPS.map((s, i) => `<li><button type="button" data-step="${i}">${s}</button></li>`).join('')}</ol><div class="pane"></div><p class="err" role="alert"></p><div class="nav"><button type="button" class="plain" data-back>Back</button><button type="button" class="link" data-do="sample">Explore an example</button><span></span><button type="button" class="link" data-skip>Skip</button><button class="go"></button></div></form>
  <aside class="mirror"><div class="slot-purl"></div><div class="sheetlet" aria-live="polite"></div></aside></section>`;

/** Runs the steps. `done` gets the finished answers, `mood` lets Purl react. */
export function wireStart(root, { done, mood }) {
  const form = $('.panel', root), pane = $('.pane', form), err = $('.err', form);
  const show = () => { $('.sheetlet', root).innerHTML = preview(); };
  const keep = (sel) => { draw(0); $(sel, pane)?.focus({ preventScroll: true }); };
  function draw(dir = 1) {
    if (d.step === LAST) writePlan(); pane.innerHTML = views[d.step](); err.textContent = ''; $$('.steps li', form).forEach((li, i) => { li.className = i < d.step ? 'past' : i === d.step ? 'here' : ''; const b = $('button', li); b.disabled = i > d.far; b.toggleAttribute('aria-current', i === d.step); });
    $('[data-back]', form).hidden = d.step === 0; $('[data-do=sample]', form).hidden = d.step > 0; $('[data-skip]', form).hidden = d.step < 2 || d.step === LAST; $('.go', form).textContent = d.step === LAST ? 'Save my plan' : 'Continue'; show();
    if (dir && !still) gsap.fromTo(pane.children, { opacity: 0, x: 26 * dir }, { opacity: 1, x: 0, duration: 0.42, stagger: 0.04, ease: 'power3.out', clearProps: 'all' });
    if (dir && matchMedia('(pointer: fine)').matches) $(['[name=name]', '[aria-pressed=true]', '#who', '[name=budget]', '.none'][d.step], pane)?.focus({ preventScroll: true });
  }
  const to = (n) => { const dir = n > d.step ? 1 : -1; d.step = n; d.far = Math.max(d.far, n); draw(dir); mood(n === LAST ? 'offer' : 'joy', n === LAST ? 3000 : 1100); };
  const addPerson = (el) => { const v = el.value.split(/,| and /).map((x) => cap(x.trim())).filter((x) => x && !d.people.includes(x)); d.people = [...d.people, ...v].slice(0, 12); return v.length > 0; };
  function add() { const i = $('#more', pane), S = like(), o = readLine(i.value, S); if (!o.title) return i.focus(); const minutes = o.minutes ?? 30; d.jobs.push({ title: o.title, start: o.start ?? freeSlot(S, o.owner, minutes), minutes, owner: o.owner, tag: o.tag, food: o.food, hands_off: !!o.hands_off, cost: o.cost ?? 0, on: true }); d.jobs.sort((a, b) => a.start - b.start); keep('#more'); }
  async function next() {
    if (d.step === 0 && !d.name.trim()) { err.textContent = 'Pick an occasion or type a name.'; $('[name=name]', pane).focus(); return; }
    const w = $('#who', pane); if (w?.value.trim()) addPerson(w);
    if (d.step < LAST) return to(d.step + 1);
    if ($('#more', pane).value.trim()) return add();
    const go = $('.go', form); go.disabled = true; try { await done({ name: d.name, date: d.date, moment: d.moment, time: hhmm(d.time), currency: d.currency, budget: d.budget, people: d.people, allergies: d.allergies, remember: d.remember, jobs: d.jobs.filter((j) => j.on && j.title.trim()).map((j) => ({ ...j, start: hhmm(j.start) })) }); reset(); } catch (e) { err.textContent = e.message; go.disabled = false; }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); next(); });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
    if (s.step) to(Number(s.step)); else if ('back' in s) to(d.step - 1); else if ('add' in s) add(); else if ('skip' in s) { if (d.step === 3) d.budget = null; next(); }
    else if (s.kind) { const i = Number(s.kind), known = KINDS.some((k) => k[2] === d.name); d.kind = i; if (known || !d.name || KINDS[i][2]) d.name = KINDS[i][2]; if (!d.dated) { d.date = usualDate(KINDS[i][0], isoDay()) ?? isoDay(new Date(Date.now() + 864e5)); d.month = null; } keep(KINDS[i][2] ? `[data-kind="${i}"]` : '[name=name]'); mood('joy', 900); }
    else if (s.m) { const [y, m] = (d.month ?? d.date.slice(0, 7)).split('-').map(Number), n = new Date(y, m - 1 + Number(s.m), 1); d.month = isoDay(n).slice(0, 7); keep(`[data-m="${s.m}"]`); }
    else if (s.day) { d.date = s.day; d.dated = true; keep(`[data-day="${s.day}"]`); } else if (s.meal) { d.moment = s.meal; d.time = Number(s.t); keep(`[data-meal="${s.meal}"]`); }
    else if (s.tBy) { d.time = Math.min(1435, Math.max(0, d.time + Number(s.tBy))); $('[name=time]', pane).value = hhmm(d.time); show(); }
    else if (s.drop) { d.people.splice(Number(s.drop), 1); keep('#who'); } else if (s.noal) { d.allergies.splice(Number(s.noal), 1); keep('#al'); }
    else if (s.food) { const i = $('#al', pane), who = cap(i.value.trim()); if (!who) { err.textContent = 'Type who has the allergy first.'; i.focus(); return; } if (!d.allergies.some((a) => a.who === who && a.avoid === s.food)) d.allergies.push({ who, avoid: s.food }); keep('#al'); $('#al', pane).value = who; $('#al', pane).select(); }
    else if (s.cash) { d.budget = Number(s.cash); keep(`[data-cash="${s.cash}"]`); }
  });
  form.addEventListener('input', (e) => { const t = e.target, s = t.dataset; err.textContent = ''; if (s.on) { d.jobs[s.on].on = t.checked; t.closest('li').classList.toggle('off', !t.checked); } else if (s.at && t.value) { const [h, m] = t.value.split(':'); d.jobs[s.at].start = h * 60 + +m; } else if (s.job) d.jobs[s.job].title = t.value; else if (s.who) d.jobs[s.who].owner = t.value; if (t.name === 'name') d.name = t.value; else if (t.name === 'time' && t.value) { const [h, m] = t.value.split(':'); d.time = h * 60 + +m; } else if (t.name === 'budget') { const n = t.value.replace(/\D/g, '').slice(0, 9); d.budget = n ? Number(n) : null; t.value = n ? num(d.budget) : ''; $$('[data-cash]', pane).forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.cash) === d.budget)); } else if (t.name === 'currency') { d.currency = t.value; keep('[name=currency]'); } show(); });
  form.addEventListener('keydown', (e) => { if (e.target.id === 'who' && ((e.key === 'Enter' && e.target.value.trim()) || e.key === ',')) { e.preventDefault(); if (addPerson(e.target)) keep('#who'); } if (e.target.id === 'who' && e.key === 'Backspace' && !e.target.value && d.people.length) { d.people.pop(); keep('#who'); } });
  draw(0);
}
