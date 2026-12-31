// The family's own holiday: making one, its jobs, its people and its rules. Plain functions, no AI.
import { randomBytes } from 'node:crypto';
import { addHome, addMemory, bumpVersion, getHome, listMemories, newId, openHome, listHomes, readState, tx, writeState } from './db.js';
import { clock, money, parseTime } from './rules.js';

export class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const amount = (v, what = 'That price') => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v); if (!(n >= 0 && n < 1e10)) throw new Bad(`${what} does not look right.`);
  return Math.round(n);
};
const ME = 'You';
const name = (v) => { const n = text(v, 24); return /^(me|i|myself|you)$/i.test(n) ? ME : n; };

// ---- rules, as they are stored ----
const budgetRule = (cur, left) => ({ id: 'con_budget', kind: 'budget', text: `${money(cur, left)} left to spend`, data: { left } });
const deadlineRule = (by) => ({ id: 'con_deadline', kind: 'deadline', text: `Everything must be ready by ${clock(by)}`, data: { by } });
const personRule = (n) => ({ id: newId('con'), kind: 'person', text: `${n} is helping`, data: { name: n } });
const allergyRule = (who, avoid) => ({ id: newId('con'), kind: 'allergy', text: `${who} cannot have ${avoid}`, data: { who, avoid } });

const save = (db, home, state) => tx(db, () => { writeState(db, home.id, state); bumpVersion(db, home.id); });
const helpers = (cons) => cons.filter((c) => c.kind === 'person').map((c) => c.data.name);
/** Everyone who is given a job gets a strand of their own. */
const meet = (state, who) => (who && who !== ME && who !== 'Everyone' && !helpers(state.constraints).some((n) => n.toLowerCase() === who.toLowerCase()) ? [...state.constraints, personRule(who)] : state.constraints);

export function create(db, owner, b) {
  const title = text(b.name, 60), by = parseTime(b.time), cur = text(b.currency, 4) || '$';
  if (!title) throw new Bad('Give the holiday a name.');
  if (!isDate(b.date)) throw new Bad('Pick the date.');
  if (by === null) throw new Bad('Say what time it all has to be ready.');
  if (listHomes(db, owner.id).length >= 12) throw new Bad('Twelve holidays is plenty. Delete an old one first.');
  const left = amount(b.budget, 'That budget'), people = [...new Set((Array.isArray(b.people) ? b.people : []).map(name).filter((n) => n && n !== ME))].slice(0, 12);
  const bad = (Array.isArray(b.allergies) ? b.allergies : []).map((a) => [text(a?.who, 24), text(a?.avoid, 24).toLowerCase()]).filter(([w, a]) => w && a).slice(0, 12);
  const home = addHome(db, owner.id, { event_name: title, event_date: b.date, currency: cur,
    tasks: [{ id: 'tsk_moment', title: text(b.moment, 60) || 'Dinner is served', start: by, minutes: 120, cost: 0, owner: 'Everyone', locked: true }],
    constraints: [...(left === null ? [] : [budgetRule(cur, left)]), deadlineRule(by), ...people.map(personRule), ...bad.map(([w, a]) => allergyRule(w, a))] });
  openHome(db, owner.id, home.id);
  return home;
}

export function update(db, home, b) {
  const title = text(b.name, 60), by = parseTime(b.time), cur = text(b.currency, 4) || home.currency;
  if (!title) throw new Bad('Give the holiday a name.'); if (!isDate(b.date)) throw new Bad('Pick the date.'); if (by === null) throw new Bad('Say what time it all has to be ready.');
  const s = readState(db, home.id), old = s.constraints.find((c) => c.kind === 'budget');
  const constraints = [...(old ? [budgetRule(cur, old.data.left)] : []), { ...deadlineRule(by), id: s.constraints.find((c) => c.kind === 'deadline')?.id ?? 'con_deadline' }, ...s.constraints.filter((c) => !['budget', 'deadline'].includes(c.kind))];
  const tasks = s.tasks.map((t) => (t.locked ? { ...t, start: by, title: text(b.moment, 60) || t.title } : t));
  db.prepare('UPDATE homes SET event_name=?, event_date=?, currency=? WHERE id=?').run(title, b.date, cur, home.id);
  save(db, home, { tasks, constraints });
}

export function remove(db, owner, id) {
  const gone = db.prepare('DELETE FROM homes WHERE id=? AND owner_id=?').run(String(id), owner.id).changes;
  if (!gone) throw new Bad('That holiday is not here.', 404);
  const next = listHomes(db, owner.id).find((h) => !h.sample);
  openHome(db, owner.id, next?.id ?? null);
}
export function open(db, owner, id) {
  if (!listHomes(db, owner.id).some((h) => h.id === id)) throw new Bad('That holiday is not here.', 404);
  openHome(db, owner.id, id);
}

// ---- jobs ----
const paidCost = (t) => (t?.paid ? t.cost ?? 0 : 0);
/** Money already paid comes off what is left, and goes back if you change your mind. */
function settle(constraints, cur, before, after) {
  const d = paidCost(before) - paidCost(after);
  return d ? constraints.map((c) => (c.kind === 'budget' ? budgetRule(cur, c.data.left + d) : c)) : constraints;
}
function readTask(b, old) {
  const title = text(b.title, 90), start = parseTime(b.start);
  if (!title || start === null) throw new Bad('A job needs a name and a time.');
  return { id: old?.id ?? newId('tsk'), title, start, minutes: Math.min(600, Math.max(5, Math.round(Number(b.minutes)) || 30)), cost: amount(b.cost), owner: name(b.owner) || ME,
    food: !!b.food, hands_off: b.hands_off === undefined ? !!old?.hands_off : !!b.hands_off, locked: !!old?.locked, paid: b.paid === undefined ? !!old?.paid : !!b.paid,
    done: !!old?.done, tag: text(b.tag, 20).toLowerCase(), note: b.note === undefined ? old?.note ?? '' : text(b.note, 160) };
}
const find = (s, id) => { const t = s.tasks.find((x) => x.id === id); if (!t) throw new Bad('That job is not on the list any more.', 404); return t; };

export function saveTask(db, home, b) {
  const s = readState(db, home.id), old = b.id ? find(s, b.id) : null;
  if (!old && s.tasks.length >= 60) throw new Bad('Sixty jobs is plenty for one day.');
  const t = readTask(b, old);
  save(db, home, { tasks: [...s.tasks.filter((x) => x.id !== t.id), t], constraints: settle(meet(s, t.owner), home.currency, old, t) });
}
export function addMany(db, home, b) {
  const s = readState(db, home.id), jobs = (Array.isArray(b.jobs) ? b.jobs : []).slice(0, 40).map((j) => readTask(j, null));
  if (s.tasks.length + jobs.length > 60) throw new Bad('Sixty jobs is plenty for one day.');
  let constraints = s.constraints; for (const n of [...jobs.map((j) => j.owner), ...(Array.isArray(b.people) ? b.people : []).map(name)]) constraints = meet({ constraints }, n);
  for (const a of (Array.isArray(b.allergies) ? b.allergies : []).slice(0, 12)) { const w = text(a?.who, 24), v = text(a?.avoid, 24).toLowerCase(); if (w && v && !constraints.some((c) => c.kind === 'allergy' && c.data.who === w && c.data.avoid === v)) constraints = [...constraints, allergyRule(w, v)]; }
  save(db, home, { tasks: [...s.tasks, ...jobs], constraints });
  for (const m of (Array.isArray(b.remember) ? b.remember : []).slice(0, 12)) { const v = text(m, 300); if (v.length > 3 && listMemories(db, home.id).length < 200) addMemory(db, home.id, v); }
}
export function moveTask(db, home, b) {
  const s = readState(db, home.id), old = find(s, b.id), start = b.start === undefined ? old.start : parseTime(b.start);
  if (old.locked) throw new Bad('That one is fixed. Change it in the holiday settings.');
  if (start === null) throw new Bad('That is not a time.');
  const t = { ...old, start, owner: name(b.owner) || old.owner };
  save(db, home, { tasks: s.tasks.map((x) => (x.id === t.id ? t : x)), constraints: meet(s, t.owner) });
}
/** Ticking a job off also counts its price as paid. */
export function tickTask(db, home, { id, done }) {
  const s = readState(db, home.id), old = find(s, id), pays = old.cost > 0, t = { ...old, done: !!done, paid: pays ? !!done : old.paid };
  save(db, home, { tasks: s.tasks.map((x) => (x.id === t.id ? t : x)), constraints: settle(s.constraints, home.currency, old, t) });
}
export function removeTask(db, home, id) {
  const s = readState(db, home.id), old = find(s, id);
  if (old.locked) throw new Bad('That is what the whole day is for. Rename it in the holiday settings.');
  save(db, home, { tasks: s.tasks.filter((t) => t.id !== id), constraints: settle(s.constraints, home.currency, old, null) });
}

// ---- people and rules ----
/** `left` is what is in your hand now. `total` is the whole budget, so what is already paid comes off it. */
export function setBudget(db, home, b) {
  const s = readState(db, home.id), total = amount(b.total ?? b.left, 'That amount');
  if (total === null) throw new Bad('That amount does not look right.');
  const left = b.total === undefined ? total : total - s.tasks.reduce((n, t) => n + paidCost(t), 0);
  save(db, home, { ...s, constraints: [budgetRule(home.currency, left), ...s.constraints.filter((c) => c.kind !== 'budget')] });
}
export function addPerson(db, home, b) {
  const s = readState(db, home.id), n = name(b.name); if (!n) throw new Bad('What are they called?');
  if (n === ME || helpers(s.constraints).some((x) => x.toLowerCase() === n.toLowerCase())) throw new Bad(`${n} is already here.`);
  if (helpers(s.constraints).length >= 12) throw new Bad('Twelve helpers is a crowd.');
  save(db, home, { ...s, constraints: meet(s, n) });
}
/** When somebody is free. Leaving both empty means all day. */
export function setHours(db, home, b) {
  const s = readState(db, home.id), who = name(b.name), from = b.from ? parseTime(b.from) : null, until = b.until ? parseTime(b.until) : null;
  if (!who) throw new Bad('Who is it?'); if (from !== null && until !== null && from >= until) throw new Bad('They have to start before they finish.');
  const rest = s.constraints.filter((c) => !(c.kind === 'window' && !c.data.words && c.data.owner === who));
  const say = from !== null && until !== null ? `only free from ${clock(from)} to ${clock(until)}` : from !== null ? `only free from ${clock(from)}` : `only free until ${clock(until)}`;
  save(db, home, { ...s, constraints: from === null && until === null ? rest : [...rest, { id: newId('con'), kind: 'window', text: `${who} ${who === ME ? 'are' : 'is'} ${say}`, data: { owner: who, from: from ?? undefined, until: until ?? undefined } }] });
}
export function addAllergy(db, home, b) {
  const s = readState(db, home.id), who = text(b.who, 24), avoid = text(b.avoid, 24).toLowerCase(); if (!who || !avoid) throw new Bad('Say who, and what they cannot have.');
  if (s.constraints.filter((c) => c.kind === 'allergy').length >= 20) throw new Bad('That is a lot of allergies. Tell Purl the rest as a note.');
  save(db, home, { ...s, constraints: [...s.constraints, allergyRule(who, avoid)] });
}
/** Taking a person away gives their jobs back to you. */
export function removeRule(db, home, id) {
  const s = readState(db, home.id), c = s.constraints.find((x) => x.id === id); if (!c || ['budget', 'deadline'].includes(c.kind)) throw new Bad('That is not here any more.', 404);
  const n = c.kind === 'person' ? c.data.name : null;
  save(db, home, { constraints: s.constraints.filter((x) => x.id !== id && !(n && x.kind === 'window' && x.data.owner === n)), tasks: n ? s.tasks.map((t) => (t.owner === n && !t.done ? { ...t, owner: ME } : t)) : s.tasks });
}

// ---- the family link: the day and the ticks, never the money or the notes ----
export function share(db, home, on) { db.prepare('UPDATE homes SET share=? WHERE id=?').run(on ? home.share ?? randomBytes(15).toString('base64url') : null, home.id); }
export function family(db, token) {
  const r = typeof token === 'string' && token.length > 15 && token.length < 40 ? db.prepare('SELECT id FROM homes WHERE share=?').get(token) : null;
  if (!r) throw new Bad('This family link has been switched off. Ask for a new one.', 404);
  return getHome(db, r.id);
}
export const familyView = (db, home) => { const s = readState(db, home.id); return { event: { name: home.event_name, date: home.event_date },
  tasks: s.tasks.map(({ id, title, start, minutes, owner, locked, done, hands_off, tag }) => ({ id, title, start, minutes, owner, locked, done, hands_off, tag })),
  allergies: s.constraints.filter((c) => c.kind === 'allergy').map((c) => c.text) }; };

/** The day as a calendar file. Times have no zone, so they mean the clock on the wall. */
export function calendar(home, tasks) {
  const d = home.event_date.replaceAll('-', ''), at = (m) => `${d}T${String(Math.min(23, Math.floor(m / 60))).padStart(2, '0')}${String(m >= 1440 ? 59 : m % 60).padStart(2, '0')}00`, safe = (s) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, ' ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Holiday Disaster Desk//EN', ...tasks.flatMap((t) => ['BEGIN:VEVENT', `UID:${t.id}.${home.id}@disaster-desk`, `DTSTAMP:${d}T000000Z`, `DTSTART:${at(t.start)}`, `DTEND:${at(t.start + t.minutes)}`, `SUMMARY:${safe(t.title)} (${safe(t.owner)})`, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
}
