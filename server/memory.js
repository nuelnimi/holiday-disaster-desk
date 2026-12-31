// Long-term memory. Pinecone finds memories by meaning; SQLite keeps the originals.
import { call, status } from './connectors.js';
import { log } from './log.js';

const INDEX = process.env.PINECONE_INDEX ?? 'disaster-desk';
const EMBED = 'multilingual-e5-large';
const STOP = new Set('a an and are at be but by do for from has have i in is it me my not of on or our she he that the they this to us was we what with you your left at'.split(' '));

const words = (s) => s.toLowerCase().replace(/[^a-z0-9₦ ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(ing|es|s)$/, ''));

export function localSearch(memories, query, k = 5) {
  const q = new Set(words(query));
  return memories.map((m) => ({ m, n: words(`${m.text} ${m.tag}`).filter((w) => q.has(w)).length }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, k).map(({ m }) => ({ id: m.id, text: m.text, tag: m.tag }));
}

// The index is made the first time it is needed, so nobody has to set it up by hand.
let ready = null;
const ensureIndex = (trace) => (ready ??= (async () => {
  const has = async () => (await (await call('pinecone', '/indexes', { method: 'GET', trace })).json()).indexes?.find((i) => i.name === INDEX);
  if (!(await has())) await call('pinecone', '/indexes', { trace, json: { name: INDEX, dimension: 1024, metric: 'cosine', spec: { serverless: { cloud: 'aws', region: 'us-east-1' } } } });
  for (let i = 0; i < 20; i++) { if ((await has())?.status?.ready) return; await new Promise((r) => setTimeout(r, 1000)); }
  throw new Error('the Pinecone index is not ready yet');
})().catch((e) => { ready = null; throw e; }));

async function embed(texts, type, trace) {
  const r = await call('pinecone', '/embed', { trace, json: { model: EMBED, parameters: { input_type: type, truncate: 'END' }, inputs: texts.map((text) => ({ text })) } });
  return (await r.json()).data.map((d) => d.values);
}

export async function sync(db, home, trace) {
  if (!(await status()).pinecone) return 0;
  const rows = db.prepare('SELECT id, text, tag FROM memories_local WHERE home_id=? AND synced=0').all(home);
  await ensureIndex(trace);
  if (!rows.length) return 0;
  const vecs = await embed(rows.map((r) => r.text), 'passage', trace);
  await call('pinecone', `/indexes/${INDEX}/vectors/upsert`, { trace,
    json: { namespace: home, vectors: rows.map((r, i) => ({ id: r.id, values: vecs[i], metadata: { tag: r.tag } })) } });
  const mark = db.prepare('UPDATE memories_local SET synced=1 WHERE home_id=? AND id=?');
  for (const r of rows) mark.run(home, r.id);
  return rows.length;
}

/** Returns memories and where they came from. Says so plainly when Pinecone could not be used. */
export async function recall(db, home, query, trace) {
  const all = db.prepare('SELECT id, text, tag FROM memories_local WHERE home_id=? ORDER BY rowid').all(home);
  if ((await status()).pinecone) {
    try {
      await sync(db, home, trace);
      const [vector] = await embed([query], 'query', trace);
      const r = await call('pinecone', `/indexes/${INDEX}/query`, { trace, json: { namespace: home, vector, topK: 5, includeMetadata: false } });
      const byId = new Map(all.map((m) => [m.id, m]));
      const hits = ((await r.json()).matches ?? []).map((m) => byId.get(m.id)).filter(Boolean);
      return { via: 'pinecone', memories: hits.map((m) => ({ ...m })) };
    } catch (e) {
      log('memory_fallback', { trace, why: e.message });
      return { via: 'local', degraded: true, memories: localSearch(all, query) };
    }
  }
  return { via: 'local', memories: localSearch(all, query) };
}
