// The connectors, against a stand-in for the Sprites gateway on a local port.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const seen = []; let broken = ''; let made = null; let brains = ['openrouter'];
const gateway = http.createServer(async (req, res) => {
  const parts = []; for await (const c of req) parts.push(c);
  const body = Buffer.concat(parts).toString(); const path = req.url.split('?')[0];
  seen.push({ path, body, auth: req.headers.authorization });
  const send = (j, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
  const base = `http://127.0.0.1:${gateway.address().port}`;
  if (path === '/list') return send({ connections: ['pinecone', ...brains].map((provider) => ({ provider, gateway_base_url: `${base}/${provider}/1` })) });
  if (broken && path.startsWith(`/${broken}/`)) return send({}, 503);
  if (path.endsWith('/embed')) return send({ data: JSON.parse(body).inputs.map(() => ({ values: [0.1, 0.2] })) });
  if (path.endsWith('/vectors/upsert')) return send({ upsertedCount: 1 });
  if (path.endsWith('/query')) return send({ matches: [{ id: 'mem_trifle', score: 0.9 }, { id: 'mem_of_someone_else', score: 0.8 }] });
  if (path.endsWith('/indexes')) { if (req.method === 'POST') made = JSON.parse(body); return send({ indexes: made ? [{ name: made.name, status: { ready: true } }] : [] }); }
  if (path.endsWith('/chat/completions')) return send({ choices: [{ message: { content: '{"hello":1}' } }] });
  if (path.endsWith('gemini-3.5-flash-lite:generateContent')) return send({}, 429);
  if (path.endsWith(':generateContent')) return send({ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: '{"hello":2}' }] } }] });
  send({}, 404);
});
await new Promise((r) => gateway.listen(0, '127.0.0.1', r));
after(() => gateway.close());
process.env.LOG = 'off'; delete process.env.MODEL_PROVIDER;
process.env.SPRITES_GATEWAY = `http://127.0.0.1:${gateway.address().port}`;

const store = await import('../server/db.js');
const { discover } = await import('../server/connectors.js');
const { recall } = await import('../server/memory.js');
const { ask } = await import('../server/model.js');
const fresh = () => { const db = store.openDb(':memory:'); return { db, home: store.createHome(db).home }; };

test('memories go to Pinecone once, in a private namespace, and only this home’s come back', async () => {
  const { db, home } = fresh();
  const a = await recall(db, home.id, 'something sweet');
  assert.equal(a.via, 'pinecone'); assert.deepEqual(a.memories.map((m) => m.id), ['mem_trifle']);
  await recall(db, home.id, 'something sweet');
  const up = seen.filter((s) => s.path.endsWith('/vectors/upsert'));
  assert.equal(made.name, 'disaster-desk'); assert.equal(made.dimension, 1024);
  assert.equal(up.length, 1); assert.equal(JSON.parse(up[0].body).namespace, home.id);
});

test('when Pinecone is down she searches locally and says so', async () => {
  const { db, home } = fresh(); broken = 'pinecone';
  const a = await recall(db, home.id, 'fruit trifle dessert'); broken = '';
  assert.equal(a.via, 'local'); assert.equal(a.degraded, true); assert.ok(a.memories.some((m) => m.id === 'mem_trifle'));
});

test('the model is reached through the gateway and no key is ever sent', async () => {
  assert.equal(await ask('system', [{ role: 'user', content: 'hi' }]), '{"hello":1}');
  assert.ok(seen.every((s) => s.auth === undefined));
});

test('when one Gemini model has used its free allowance, the next one answers', async () => {
  brains = ['gemini']; await discover(true);
  assert.equal(await ask('system', [{ role: 'user', content: 'hi' }]), '{"hello":2}');
  const tried = seen.filter((s) => s.path.endsWith(':generateContent')).map((s) => s.path.split('/').at(-1));
  assert.equal(tried.length, 2); assert.ok(tried[0].startsWith('gemini-3.5-flash-lite')); assert.ok(tried[1].startsWith('gemini-3.1-flash-lite'));
  brains = ['openrouter']; await discover(true);
});

test('when Google is overloaded she waits and asks again, and says so if it stays that way', async () => {
  const { askGemini } = await import('../server/model.js'); brains = ['gemini']; await discover(true); const talk = [{ role: 'user', content: 'hi' }];
  broken = 'gemini'; setTimeout(() => { broken = ''; }, 60); const n = seen.length;
  assert.equal(await askGemini(['gemini-a', 'gemini-b'], 'be kind', talk, 't', { waits: [150] }), '{"hello":2}'); assert.equal(seen.length - n - seen.slice(n).filter((s) => s.path === '/list').length, 3);
  broken = 'gemini'; await assert.rejects(askGemini(['gemini-a'], 'be kind', talk, 't', { waits: [5, 5] }), (e) => e.code === 'model_busy'); broken = ''; brains = ['openrouter']; await discover(true);
});
