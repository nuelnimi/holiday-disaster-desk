import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.LOG = 'off'; process.env.SPRITES_GATEWAY = 'http://127.0.0.1:9/none';
const store = await import('../server/db.js');
const { makeServer } = await import('../server/index.js');
const { tidy } = await import('../server/draft.js');
const { checkState, validatePlan } = await import('../server/rules.js');

const MINE = { name: 'Eid at ours', date: '2027-03-10', moment: 'Lunch', time: '13:00', currency: '$', budget: 300, people: ['Sam', 'me', 'Sam'], allergies: [{ who: 'Lily', avoid: 'Eggs' }] };
async function app(t, askModel) {
  const db = store.openDb(':memory:'), srv = makeServer({ db, askModel }); t.after(() => { srv.close(); srv.closeAllConnections(); }); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${srv.address().port}`, first = await fetch(`${u}/api/state`), cookie = first.headers.get('set-cookie').split(';')[0];
  const post = async (p, b = {}, h = {}) => { const r = await fetch(u + p, { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { status: r.status, ...(await r.json()) }; };
  return { db, u, cookie, post, first: await first.json(), get: async (p) => fetch(u + p, { headers: { cookie } }) };
}
const budget = (s) => s.constraints.find((c) => c.kind === 'budget').data.left;

test('a new person starts with nothing, makes a holiday, and it is really theirs', async (t) => {
  const { post, first, get } = await app(t); assert.equal(first.home, null); assert.deepEqual(first.holidays, []);
  assert.equal((await post('/api/task', { title: 'x', start: '10:00' })).status, 409);
  assert.equal((await post('/api/holiday', { ...MINE, name: ' ' })).status, 400);
  const s = await post('/api/holiday', MINE); assert.equal(s.event.name, 'Eid at ours'); assert.equal(s.sample, false); assert.equal(s.tasks.length, 1); assert.equal(s.tasks[0].start, 780);
  assert.deepEqual(s.constraints.filter((c) => c.kind === 'person').map((c) => c.data.name), ['Sam']); assert.equal(budget(s), 300);
  assert.equal(s.memories.length, 0, 'none of the made-up family leaks in');
  const demo = await (await get('/api/state?demo')).json(); assert.equal(demo.event.name, 'The Big Holiday Dinner'); assert.equal((await (await get('/api/state')).json()).event.name, 'Eid at ours');
});
test('jobs can be added, moved, handed over, ticked and removed, and the money follows', async (t) => {
  const { post } = await app(t); await post('/api/holiday', MINE);
  let s = await post('/api/task', { title: 'Buy lamb', start: '09:00', minutes: 60, cost: 80, tag: 'Food', food: true, owner: 'Kemi' }); const id = s.tasks.find((x) => x.title === 'Buy lamb').id;
  assert.equal(s.tasks[0].tag, 'food'); assert.ok(s.constraints.some((c) => c.data.name === 'Kemi'), 'a new helper gets a strand');
  s = await post('/api/task/move', { id, start: '10:15', owner: 'Sam' }); assert.deepEqual([s.tasks[0].start, s.tasks[0].owner], [615, 'Sam']);
  s = await post('/api/task/done', { id, done: true }); assert.equal(budget(s), 220); assert.equal(s.check.spent, 80); assert.equal(s.check.spend, 0);
  s = await post('/api/task/done', { id, done: false }); assert.equal(budget(s), 300);
  s = await post('/api/task', { ...s.tasks[0], start: '10:15', cost: 100, paid: true }); assert.equal(budget(s), 200);
  s = await post('/api/budget', { total: 500 }); assert.equal(budget(s), 400);
  s = await post('/api/task/remove', { id }); assert.equal(budget(s), 500); assert.equal(s.tasks.length, 1);
  assert.equal((await post('/api/task/remove', { id: 'tsk_moment' })).status, 400); assert.equal((await post('/api/task/move', { id: 'tsk_moment', start: '08:00' })).status, 400);
});
test('people, hours and allergies are checked against the jobs', async (t) => {
  const { post } = await app(t); await post('/api/holiday', MINE); await post('/api/task', { title: 'Bake meringue', start: '11:00', minutes: 60, owner: 'Sam', food: true });
  let s = await post('/api/hours', { name: 'Sam', from: '11:30' }); assert.deepEqual(s.check.problems.filter((p) => p.level === 'block').map((p) => p.rule).sort(), ['allergy', 'window']);
  s = await post('/api/rule/remove', { id: s.constraints.find((c) => c.kind === 'person').id }); assert.equal(s.tasks.find((x) => x.food).owner, 'You'); assert.ok(!s.constraints.some((c) => c.kind === 'window'));
  assert.equal((await post('/api/rule/remove', { id: 'con_deadline' })).status, 404);
});
test('a messy note becomes jobs, and only prices that were written down survive', async (t) => {
  const raw = { jobs: [{ title: 'Buy a cake', start: '10:00', time_given: true, cost: 40, food: true, tag: 'food' }, { title: 'Fetch Grandma', start: 'soon', cost: 25, owner: 'Sam', tag: 'rocket' }, { start: '09:00' }], people: ['Sam', 'You'], remember: ['Grandma is early'] };
  const d = tidy(raw, 'cake is $40, Sam gets grandma', 780); assert.equal(d.jobs.length, 2); assert.deepEqual(d.jobs.map((j) => [j.cost, j.guessed, j.tag]), [[40, false, 'food'], [null, true, '']]); assert.deepEqual(d.people, ['Sam']);
  assert.equal(tidy({ jobs: [{ title: 'Rice', start: '09:00', cost: 12000 }] }, 'rice 12k').jobs[0].cost, 12000);
  const { post } = await app(t, async () => JSON.stringify(raw)); await post('/api/holiday', MINE);
  const got = await post('/api/draft', { text: 'cake is $40, Sam gets grandma' }); assert.equal(got.jobs.length, 2);
  const s = await post('/api/jobs', got); assert.equal(s.tasks.length, 3); assert.equal(s.memories.length, 1);
});
test('several holidays stay apart, can be renamed, and are deleted for good', async (t) => {
  const { post, db } = await app(t), a = await post('/api/holiday', MINE), b = await post('/api/holiday', { ...MINE, name: 'New Year' }); assert.equal(b.holidays.length, 2);
  await post('/api/task', { title: 'Fireworks', start: '09:00' }); let s = await post('/api/holiday/open', { id: a.home }); assert.equal(s.tasks.length, 1);
  s = await post('/api/holiday/update', { ...MINE, name: 'Big Eid', time: '14:30', moment: 'Late lunch' }); assert.deepEqual([s.event.name, s.tasks[0].title, s.tasks[0].start, s.constraints.find((c) => c.kind === 'deadline').data.by], ['Big Eid', 'Late lunch', 870, 870]);
  const other = await app(t); assert.equal((await other.post('/api/holiday/open', { id: a.home })).status, 404); assert.equal((await other.post('/api/holiday/delete', { id: a.home })).status, 404);
  s = await post('/api/holiday/delete', { id: a.home }); assert.equal(s.event.name, 'New Year'); assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks WHERE home_id=?').get(a.home).n, 0);
});
test('the family link shows the day and takes ticks, but never money or notes, and can be switched off', async (t) => {
  const { post, u } = await app(t); await post('/api/holiday', MINE); await post('/api/memory', { text: 'The spare key is under the gnome' }); await post('/api/task', { title: 'Buy lamb', start: '09:00', cost: 80 });
  const { share } = await post('/api/share', { on: true }); assert.ok(share.length > 15);
  const fam = (p, b) => fetch(u + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const r = await fam('/api/family', { t: share }), text = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null); assert.ok(!/gnome|:80\b|:300\b|budget|cost|spend/.test(text), text);
  const id = JSON.parse(text).tasks[0].id; assert.equal((await (await fam('/api/family/done', { t: share, id, done: true })).json()).tasks[0].done, true);
  await post('/api/share', { on: false }); assert.equal((await fam('/api/family', { t: share })).status, 404); assert.equal((await fam('/api/family', {})).status, 404);
});
test('done jobs are left alone, and on the day nothing can start in the past', () => {
  const db = store.openDb(':memory:'), { home } = store.createHome(db), s = store.readState(db, home.id); s.tasks[0].done = true; s.tasks[1].start = 545;
  assert.equal(checkState(s).problems.length, 0, 'a finished job cannot clash');
  const v = (a, now) => validatePlan({ actions: [a] }, { state: s, crisis: 'x', seen: new Map(), currency: '₦', now }).errors.join();
  assert.match(v({ kind: 'cancel', target_task_id: s.tasks[0].id }), /already done/); assert.match(v({ kind: 'reschedule', target_task_id: 'tsk_table', proposed: { start: '12:00' } }, 840), /already 14:00/);
});
test('the calendar file and an old database both work', async (t) => {
  const { post, get } = await app(t); await post('/api/holiday', MINE); const ics = await (await get('/api/day.ics')).text(); assert.match(ics, /DTSTART:20270310T130000/);
  const dir = mkdtempSync(join(tmpdir(), 'desk-')), file = join(dir, 'old.db'), old = new DatabaseSync(file); t.after(() => rmSync(dir, { recursive: true, force: true }));
  old.exec("CREATE TABLE homes (id TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, event_name TEXT NOT NULL, event_date TEXT NOT NULL, currency TEXT NOT NULL DEFAULT '₦', version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, seen_at TEXT NOT NULL); CREATE TABLE tasks (id TEXT NOT NULL, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, title TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, cost INTEGER, owner TEXT NOT NULL, food INTEGER NOT NULL DEFAULT 0, hands_off INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', PRIMARY KEY (home_id, id));");
  old.prepare('INSERT INTO homes VALUES (?,?,?,?,?,?,?,?)').run('h1', store.hashKey('an-old-secret-key'), 'Old', '2026-12-31', '₦', 3, 'x', 'x'); old.prepare("INSERT INTO tasks VALUES ('t1','h1','Keep me',600,30,5,'You',0,0,0,0,'')").run(); old.close();
  const db = store.openDb(file), who = store.ownerByKey(db, 'an-old-secret-key'); assert.ok(who); assert.equal(store.sampleHome(db, who.id).id, 'h1'); assert.equal(store.listTasks(db, 'h1')[0].title, 'Keep me'); assert.equal(store.listTasks(db, 'h1')[0].done, false); db.close();
});
test('the ready-made plan always fits: nobody is in two places, and everything is ready in time', async () => {
  const { firstPlan } = await import('../web/app/ideas.js');
  for (const kind of ['Christmas', 'New Year', 'Birthday', 'Thanksgiving', 'Family visit', 'Something else', undefined]) for (const time of [540, 780, 1140, 1200]) for (const people of [[], ['Ada'], ['Ada', 'Tunde', 'Sam']]) for (const earliest of [420, time - 90]) {
    const jobs = firstPlan({ kind, time, people, earliest }), tasks = [...jobs.map((j, i) => ({ ...j, id: `t${i}`, note: '' })), { id: 'm', title: 'Dinner', start: time, minutes: 120, cost: 0, owner: 'Everyone', locked: true, note: '' }];
    assert.ok(jobs.length >= 2, `${kind} ${time} ${earliest}`); assert.ok(jobs.every((j) => j.start >= earliest && ['You', ...people].includes(j.owner)));
    assert.deepEqual(checkState({ tasks, constraints: [{ id: 'd', kind: 'deadline', text: '', data: { by: time } }] }).problems.filter((p) => p.level === 'block'), [], `${kind} ${time} ${people} ${earliest}`);
  }
});
test('a device link opens the same holidays once, and never twice', async (t) => {
  const { post, u } = await app(t); await post('/api/holiday', MINE); const { token } = await post('/api/device');
  const phone = async () => (await fetch(u + '/api/state')).headers.get('set-cookie').split(';')[0], join = async (cookie) => fetch(u + '/api/device/join', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  const r = await join(await phone()); assert.equal(r.status, 200); assert.equal((await r.json()).event.name, 'Eid at ours'); const now = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await fetch(u + '/api/state', { headers: { cookie: now } })).json()).event.name, 'Eid at ours'); assert.equal((await join(await phone())).status, 404);
});
const ONE = { name: 'Christmas dinner', kind: 'Christmas', date: null, time: '19:00', moment: 'Dinner', budget: 60000, currency: '₦', people: ['Ada', 'Aunt Ruth'], allergies: [{ who: 'Mom', avoid: 'nuts' }], jobs: [{ title: 'Buy the groceries', start: '09:00', minutes: 90, owner: 'Ada', cost: 5000, food: true }, { title: 'Bake a pecan pie', start: '10:00', minutes: 60, owner: 'You', food: true }, { title: 'Clean the house', start: '09:30', minutes: 60, owner: 'You' }, { title: 'Roast the turkey', start: '17:00', minutes: 240, owner: 'You', food: true, hands_off: true }, { title: 'Set the table', start: '18:45', minutes: 30, owner: 'Zed' }], remember: [] };
test('one sentence becomes a whole plan that plain code has checked', async () => {
  const { tidyPlan } = await import('../server/draft.js'), p = tidyPlan(ONE, 'Christmas dinner at 7pm, Ada helps, Mom no nuts, ₦60,000', { today: '2026-12-31', currency: '$', now: 600 });
  assert.equal(p.date, '2027-12-25'); assert.equal(p.budget, 60000); assert.deepEqual(p.people, ['Ada'], 'a guest with no job is not a helper'); assert.equal(p.currency, '₦'); assert.ok(!p.jobs.some((j) => /pecan/i.test(j.title)), 'no nuts'); assert.ok(p.jobs.every((j) => !j.cost), 'no made-up prices');
  assert.ok(p.jobs.every((j) => j.start + j.minutes <= 1140 && ['You', 'Ada'].includes(j.owner)));
  const tasks = p.jobs.map((j, i) => ({ ...j, id: `t${i}`, note: '', cost: 0 })); assert.deepEqual(checkState({ tasks, constraints: [{ id: 'd', kind: 'deadline', text: '', data: { by: 1140 } }] }).problems.filter((x) => x.level === 'block'), []);
  assert.equal(tidyPlan({ ...ONE, budget: 999, date: '2020-01-01' }, 'dinner', { today: '2026-12-31', currency: '$' }).budget, null); assert.equal(tidyPlan({ ...ONE, date: '2027-02-31' }, 'x', { today: '2026-12-31', currency: '$' }).date, '2027-12-25');
});
test('holidays fall on the right day', async () => {
  const { usualDate } = await import('../server/dates.js'); assert.equal(usualDate('Thanksgiving', '2026-12-31'), '2027-11-25'); assert.equal(usualDate('Thanksgiving', '2026-01-01'), '2026-11-26'); assert.equal(usualDate('New Year', '2026-12-31'), '2027-01-01'); assert.equal(usualDate('Christmas', '2026-12-25'), '2026-12-25'); assert.equal(usualDate('Birthday', '2026-12-25'), null);
});
