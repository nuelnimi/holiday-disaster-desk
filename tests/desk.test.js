import test from 'node:test';
import assert from 'node:assert/strict';
process.env.LOG = 'off'; process.env.SPRITES_GATEWAY = 'http://127.0.0.1:9/none';
const store = await import('../server/db.js');
const desk = await import('../server/desk.js');
const { rescue } = await import('../server/agent.js');
const { checkState, findAllergen, validatePlan } = await import('../server/rules.js');
const { localSearch } = await import('../server/memory.js');
const { makeServer } = await import('../server/index.js');

const CRISIS = 'Aunt Ruth arrives at 3 p.m. instead of 6 p.m.; the dessert shop is sold out; I have ₦20,000 left.';
const LOOK = { tools: [{ name: 'list_tasks' }, { name: 'get_constraints' }, { name: 'recall_memories', query: 'dessert fruit trifle price' }, { name: 'recall_memories', query: 'Tunde airport run car' }] };
const GOOD = { plan: { summary: 'Tunde fetches Ruth and you make the trifle.', motif: 'plane', facts: [{ key: 'budget_left', value: 20000, quote: 'I have ₦20,000 left' }], actions: [
  { kind: 'reschedule', target_task_id: 'tsk_pickup', proposed: { start: '14:20', minutes: 90, owner: 'Tunde', cost: 0 }, reason: 'His tank is full.', source_ids: ['mem_tunde'] },
  { kind: 'replace', target_task_id: 'tsk_dessert', proposed: { title: 'Make the fruit trifle', start: '14:00', minutes: 40, cost: 6500, food: true }, reason: 'It was loved last year.', source_ids: ['mem_trifle'] },
  { kind: 'reschedule', target_task_id: 'tsk_table', proposed: { start: '15:55' , minutes: 20 }, reason: 'Tunde is driving.', source_ids: ['tsk_table'] },
  { kind: 'message', target_task_id: null, proposed: { to: 'Aunt Ruth', body: 'Tunde is coming at 3.' }, reason: 'So she knows.', source_ids: ['mem_ruth_knee'] }] } };
const script = (...outs) => { let i = 0; const got = []; const f = async (_s, m) => { got.push(m.at(-1).content); return JSON.stringify(outs[Math.min(i++, outs.length - 1)]); }; f.got = got; return f; };
const fresh = () => { const db = store.openDb(':memory:'); return { db, home: store.createHome(db).home }; };

test('a new crisis becomes a proposal and changes nothing', async () => {
  const { db, home } = fresh(); const before = store.readState(db, home.id);
  const p = await rescue(db, home, CRISIS, { askModel: script(LOOK, GOOD) });
  assert.equal(p.plan.actions.length, 4); assert.equal(p.plan.facts[0].value, 20000);
  assert.deepEqual(store.readState(db, home.id), before);
  assert.equal(desk.preview(db, home, p.id).check.spend, 18500);
  assert.ok(p.plan.sources.mem_trifle.text.includes('6,500'));
});
test('an over-budget plan is sent back with the reason, then fixed', async () => {
  const { db, home } = fresh(); const bad = structuredClone(GOOD); delete bad.plan.actions[0].proposed.cost;
  const m = script(LOOK, bad, GOOD); const p = await rescue(db, home, CRISIS, { askModel: m });
  assert.match(m.got[2], /₦22,500 and you have ₦20,000/); assert.equal(p.meta.steps.filter((s) => s.type === 'check').length, 2);
});
test('a made-up budget is ignored when the family never mentioned money', () => {
  const { db, home } = fresh(); const state = store.readState(db, home.id);
  const v = validatePlan({ actions: [{ kind: 'cancel', target_task_id: 'tsk_table' }], facts: [{ key: 'budget_left', value: 90000, quote: 'plenty of money' }] }, { state, crisis: 'The power went out at 12:15.', seen: new Map(), currency: '₦' });
  assert.deepEqual(v.errors, []); assert.deepEqual(v.plan.facts, []);
});
test('a price cannot be hidden or wiped to fit the money', () => {
  const { db, home } = fresh(); const state = store.readState(db, home.id), seen = new Map();
  seen.set('mem_tunde', { text: 'Tunde never minds an airport run and it costs nothing.' }); seen.set('mem_trifle', { text: 'The fruit trifle we made cost ₦6,500, took 40 minutes.' });
  const run = (a) => validatePlan({ actions: [a] }, { state, crisis: CRISIS, seen, currency: '₦' });
  assert.match(run({ kind: 'reschedule', target_task_id: 'tsk_market', proposed: { start: '09:00', cost: 0 } }).errors.join(), /cannot become ₦0/);
  assert.match(run({ kind: 'reschedule', target_task_id: 'tsk_market', proposed: { start: '09:00', cost: 0 }, source_ids: ['mem_tunde'] }).errors.join(), /cannot become/);
  assert.deepEqual(run({ kind: 'reschedule', target_task_id: 'tsk_pickup', proposed: { start: '14:15', owner: 'Tunde', cost: 0 }, source_ids: ['mem_tunde'] }).errors, []);
  assert.equal(run({ kind: 'replace', target_task_id: 'tsk_dessert', proposed: { title: 'Make fruit trifle' }, source_ids: ['mem_trifle'] }).plan.actions[0].proposed.cost, 6500);
});
test('cancelling food is questioned once, then accepted', async () => {
  const { db, home } = fresh(); const cut = { plan: { summary: 'No cake.', actions: [{ kind: 'cancel', target_task_id: 'tsk_dessert', reason: 'Sold out.' }] } };
  const m = script(LOOK, cut, GOOD); assert.equal((await rescue(db, home, CRISIS, { askModel: m })).plan.actions.length, 4); assert.match(m.got[2], /leaves the family without it/);
  const p = await rescue(db, home, CRISIS, { askModel: script(LOOK, cut) }); assert.equal(p.plan.actions[0].kind, 'cancel');
});
test('made-up sources, prices and tasks are refused', () => {
  const { db, home } = fresh(); const state = store.readState(db, home.id);
  const v = (a, facts) => validatePlan({ actions: [a], facts }, { state, crisis: CRISIS, seen: new Map([['tsk_table', 1]]), currency: '₦' }).errors.join(' ');
  assert.match(v({ kind: 'add', proposed: { title: 'x', start: '10:00', cost: 900 }, source_ids: ['mem_fake'] }), /never returned by a tool.*price needs/);
  assert.match(v({ kind: 'cancel', target_task_id: 'tsk_nope' }), /does not exist/);
  assert.match(v({ kind: 'cancel', target_task_id: 'tsk_dinner' }), /locked/);
  assert.match(v({ kind: 'cancel', target_task_id: 'tsk_table' }, [{ key: 'budget_left', value: 90000, quote: 'I have ₦20,000 left' }]), /must quote/);
});
test('a price borrowed from something else is shown as unknown', () => {
  const { db, home } = fresh(); const state = store.readState(db, home.id), seen = new Map([['mem_trifle', { text: 'The fruit trifle we made at home for dessert last year cost ₦6,500.' }]]);
  const cost = (title, n, crisis = CRISIS) => { const r = validatePlan({ actions: [{ kind: 'replace', target_task_id: 'tsk_dessert', proposed: { title, cost: n }, source_ids: ['mem_trifle'] }] }, { state, crisis, seen, currency: '₦' }); assert.deepEqual(r.errors, []); return r.plan.actions[0].proposed.cost; };
  assert.equal(cost('Make fruit trifle at home', 6500), 6500);
  const forgot = validatePlan({ actions: [{ kind: 'replace', target_task_id: 'tsk_dessert', proposed: { title: 'Fruit trifle', cost: 6500 }, source_ids: ['con_nuts'] }] }, { state, crisis: CRISIS, seen: new Map([...seen, ['con_nuts', { text: 'Mom is allergic to nuts' }]]), currency: '₦' }).plan.actions[0];
  assert.equal(forgot.proposed.cost, 6500); assert.deepEqual(forgot.source_ids, ['con_nuts', 'mem_trifle']);
  assert.equal(cost('Prepare vegetable stir fry', 6500), null);
  assert.equal(cost('Make fruit trifle at home', 5000), 6500); // her note says 6,500, so the wrong number is corrected
  assert.equal(cost('Buy jollof rice', 20000), null);
  assert.equal(cost('Buy jollof rice', 8000, 'The turkey burnt. A shop sells jollof rice for ₦8,000.'), 8000);
});
test('a model that never behaves ends in an honest failure', async () => {
  const { db, home } = fresh();
  await assert.rejects(rescue(db, home, CRISIS, { askModel: script({ plan: { actions: [{ kind: 'pay_everyone' }] } }) }));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM plan_proposals').get().n, 0);
});
test('approve is one change however often it is pressed, and undo restores it exactly', async () => {
  const { db, home } = fresh(); const before = store.readState(db, home.id);
  const p = await rescue(db, home, CRISIS, { askModel: script(LOOK, GOOD) });
  const a = desk.approve(db, home, { proposal_id: p.id, idempotency_key: 'k1' }), b = desk.approve(db, home, { proposal_id: p.id, idempotency_key: 'k1' });
  assert.equal(a.revision_id, b.revision_id); assert.equal(b.repeated, true);
  assert.equal(desk.approve(db, home, { proposal_id: p.id, idempotency_key: 'k2' }).repeated, true);
  assert.equal(desk.listReceipts(db, home.id).length, 1); assert.equal(desk.sweater(db, home.id).length, 1);
  desk.undo(db, home); assert.deepEqual(store.readState(db, home.id), before);
  assert.equal(desk.listReceipts(db, home.id)[0].status, 'superseded'); assert.equal(desk.sweater(db, home.id).length, 0);
  assert.throws(() => desk.undo(db, home), /nothing to undo/);
});
test('unticking the free lift breaks the budget, so approval is blocked', async () => {
  const { db, home } = fresh(); const p = await rescue(db, home, CRISIS, { askModel: script(LOOK, GOOD) });
  assert.throws(() => desk.approve(db, home, { proposal_id: p.id, actions: ['a2'], idempotency_key: 'k' }), (e) => e.code === 'blocked');
});
test('a plan made for an older day is refused, and undo warns about later edits', async () => {
  const { db, home } = fresh(); const p = await rescue(db, home, CRISIS, { askModel: script(LOOK, GOOD) });
  const q = await rescue(db, home, CRISIS, { askModel: script(LOOK, GOOD) });
  desk.approve(db, home, { proposal_id: p.id, idempotency_key: 'k' });
  assert.throws(() => desk.approve(db, home, { proposal_id: q.id, idempotency_key: 'z' }), (e) => ['stale', 'closed'].includes(e.code));
  store.bumpVersion(db, home.id); assert.throws(() => desk.undo(db, home), (e) => e.code === 'edited'); desk.undo(db, home, { force: true });
});
test('allergy, double booking and borrowed car rules', () => {
  assert.equal(findAllergen('Peanut brittle', 'nuts'), 'peanut'); assert.equal(findAllergen('Nut-free sponge, no nuts', 'nuts'), null); assert.equal(findAllergen('Doughnut', 'nuts'), null);
  const { db, home } = fresh(); const s = store.readState(db, home.id); assert.equal(checkState(s).problems.length, 0);
  s.tasks.push({ id: 'x', title: 'Collect ice', start: 930, minutes: 60, cost: 0, owner: 'Tunde', food: false, note: '' });
  assert.deepEqual(checkState(s).problems.map((p) => p.rule).sort(), ['overlap', 'window']);
});
test('memory search finds the right thing without Pinecone', () => {
  const { db, home } = fresh(); assert.equal(localSearch(store.listMemories(db, home.id), 'homemade trifle dessert')[0].id, 'mem_trifle');
});
test('two visitors never see each other, other sites cannot press buttons, no model is said plainly', async (t) => {
  const db = store.openDb(':memory:'); const srv = makeServer({ db }); t.after(() => { srv.close(); srv.closeAllConnections(); }); await new Promise((r) => srv.listen(0, r)); const u = `http://127.0.0.1:${srv.address().port}`;
  const enter = async () => (await fetch(u + '/api/state?demo')).headers.get('set-cookie').split(';')[0];
  const post = (p, c, b, h = {}) => fetch(u + p, { method: 'POST', headers: { cookie: c, 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
  const [a, b] = [await enter(), await enter()];
  assert.equal((await post('/api/memory', a, { text: 'The spare key is under the gnome' }, { 'x-desk': 'demo' })).status, 200); assert.equal((await post('/api/memory', a, { text: 'No holiday is open yet' })).status, 409);
  assert.ok(!(await (await fetch(u + '/api/state', { headers: { cookie: b } })).text()).includes('gnome'));
  assert.equal((await post('/api/undo', a, {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/api/undo', '', {})).status, 401);
  assert.equal((await fetch(u + '/../server/db.js')).status, 404);
  assert.match(await (await post('/api/crisis', a, { text: CRISIS }, { 'x-desk': 'demo' })).text(), /not plugged in/);
});

test('approve, receipt and undo work through the real web address', async (t) => {
  const { db } = fresh(), server = makeServer({ db, askModel: script(LOOK, GOOD) }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); t.after(() => { server.close(); server.closeAllConnections(); });
  const base = `http://127.0.0.1:${server.address().port}`, first = await fetch(`${base}/api/state?demo`), cookie = first.headers.get('set-cookie').split(';')[0], before = (await first.json()).tasks;
  const post = (p, b = {}) => fetch(base + p, { method: 'POST', headers: { cookie, 'x-desk': 'demo', 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const lines = (await (await post('/api/crisis', { text: CRISIS })).text()).trim().split('\n').map((l) => JSON.parse(l)), p = lines.at(-1).proposal; assert.ok(p, JSON.stringify(lines.at(-1)));
  const yes = await post('/api/approve', { proposal_id: p.id, idempotency_key: 'web' }); assert.equal(yes.status, 200); const s = (await yes.json()).state; assert.equal(s.receipts.length, 1); assert.equal(s.sweater.length, 1); assert.notDeepEqual(s.tasks, before);
  assert.equal((await fetch(`${base}/api/receipt/${s.receipts[0].id}.txt?demo`, { headers: { cookie } })).status, 200);
  const no = await post('/api/undo'); assert.equal(no.status, 200); assert.deepEqual((await no.json()).state.tasks, before);
});
