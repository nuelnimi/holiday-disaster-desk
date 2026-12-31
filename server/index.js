import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as store from './db.js';
import * as desk from './desk.js';
import { rescue } from './agent.js';
import { call, status } from './connectors.js';
import { whichModel } from './model.js';
import { sync } from './memory.js';
import { checkState, parseTime } from './rules.js';
import { log } from './log.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' };
const HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'permissions-policy': 'camera=(), geolocation=(), microphone=(self)',
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };

class Http extends Error { constructor(code, message, extra) { super(message); this.status = code; this.extra = extra; } }

export function makeServer({ db, dist = resolve('dist'), askModel, limits = {} } = {}) {
  const L = { plansPerHome: 12, plansPerDay: 400, homesPerIp: 20, ...limits };
  const hits = new Map();
  const take = (key, max, ms) => {
    const t = Date.now(); const h = hits.get(key);
    if (!h || t > h.until) { hits.set(key, { n: 1, until: t + ms }); return true; }
    return ++h.n <= max;
  };
  const sweep = setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (t > v.until) hits.delete(k); desk.drainOutbox(db).catch(() => {}); }, 60_000);
  sweep.unref();
  const busy = new Set();

  const readBody = async (req, max) => {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw new Http(413, 'That is too long.'); parts.push(c); }
    return Buffer.concat(parts);
  };
  const json = async (req) => { const b = await readBody(req, 20_000); try { return b.length ? JSON.parse(b) : {}; } catch { throw new Http(400, 'That was not valid JSON.'); } };
  const ip = (req) => String(req.headers['fly-client-ip'] ?? req.socket.remoteAddress);
  const keyOf = (req) => /(?:^|;\s*)desk=([\w-]{10,64})/.exec(req.headers.cookie ?? '')?.[1];
  const setKey = (req, key) => `desk=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=7776000${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;

  const fullState = async (home) => {
    const h = store.getHome(db, home.id), s = store.readState(db, h.id);
    const row = db.prepare("SELECT id FROM plan_proposals WHERE home_id=? AND status='waiting' AND base_version=? AND kind=? ORDER BY rowid DESC LIMIT 1");
    const open = row.get(h.id, h.version, 'crisis'), sealed = row.get(h.id, h.version, 'drill');
    const m = await whichModel();
    return { event: { name: h.event_name, date: h.event_date }, currency: h.currency, version: h.version, ...s, check: checkState(s, h.currency),
      memories: store.listMemories(db, h.id), sweater: desk.sweater(db, h.id), receipts: desk.listReceipts(db, h.id),
      proposal: open ? desk.getProposal(db, h.id, open.id) : null, drill: sealed ? desk.getProposal(db, h.id, sealed.id) : null,
      note: db.prepare('SELECT body, created_at FROM notes WHERE home_id=? ORDER BY id DESC LIMIT 1').get(h.id) ?? null,
      status: { ...(await status()), thinks_with: m?.name ?? null }, visitors: store.count(db, 'homes'), averted: store.count(db, 'averted') };
  };

  const routes = {
    'GET /api/state': async ({ home }) => fullState(home),
    'POST /api/crisis': async ({ home, req, res }) => {
      const { text, drill } = await json(req);
      let crisis = String(text ?? '').trim();
      if (drill) { const w = desk.weakestTask(store.listTasks(db, home.id)); if (!w) throw new Http(400, 'There is nothing to worry about yet.'); crisis = desk.drillText(w); }
      if (crisis.length < 8) throw new Http(400, 'Tell Purl a little more about what went wrong.');
      if (crisis.length > 800) throw new Http(400, 'Keep it under 800 letters. Purl has other families.');
      if (busy.has(home.id)) throw new Http(409, 'Purl is already working on one for you.');
      if (!take(`p:${home.id}`, L.plansPerHome, 36e5) || !take('p:all', L.plansPerDay, 864e5)) throw new Http(429, 'Purl needs a cocoa break. Try again in a little while.');
      busy.add(home.id);
      res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const send = (o) => res.write(JSON.stringify(o) + '\n');
      try {
        const p = await rescue(db, store.getHome(db, home.id), crisis, { say: (s) => send({ step: s }), kind: drill ? 'drill' : 'crisis', askModel });
        send({ proposal: p });
      } catch (e) {
        log('rescue_failed', { why: e.message });
        send({ error: e.code === 'no_model' ? 'Purl’s brain is not plugged in right now, so she will not pretend. Your words are still in the box.'
          : 'Purl could not find a plan that passes her own checks. Nothing was changed. Try saying it another way.' });
      } finally { busy.delete(home.id); res.end(); }
    },
    'POST /api/preview': async ({ home, req }) => { const b = await json(req); return desk.preview(db, home, b.proposal_id, b.actions); },
    'POST /api/approve': async ({ home, req }) => {
      const r = desk.approve(db, home, await json(req));
      if (!r.repeated) store.bump(db, 'averted');
      desk.drainOutbox(db).catch(() => {});
      return { ...r, state: await fullState(home) };
    },
    'POST /api/undo': async ({ home, req }) => { const r = desk.undo(db, home, await json(req)); desk.drainOutbox(db).catch(() => {}); return { ...r, state: await fullState(home) }; },
    'POST /api/dismiss': async ({ home, req }) => {
      const { proposal_id } = await json(req);
      db.prepare("UPDATE plan_proposals SET status='dismissed' WHERE home_id=? AND id=? AND status='waiting'").run(home.id, String(proposal_id));
      return fullState(home);
    },
    'POST /api/task': async ({ home, req }) => {
      const b = await json(req), title = String(b.title ?? '').trim().slice(0, 90), start = parseTime(b.start);
      if (!title || start === null) throw new Http(400, 'A job needs a name and a time.');
      const cost = b.cost === '' || b.cost === null || b.cost === undefined ? null : Number(b.cost);
      if (cost !== null && !(cost >= 0 && cost < 1e9)) throw new Http(400, 'That price does not look right.');
      const s = store.readState(db, home.id);
      if (s.tasks.length >= 40 && !b.id) throw new Http(400, 'Forty jobs is plenty for one day.');
      const old = s.tasks.find((t) => t.id === b.id);
      const t = { id: old?.id ?? store.newId('tsk'), title, start, minutes: Math.min(600, Math.max(5, Number(b.minutes) || 30)), cost, owner: String(b.owner ?? 'You').trim().slice(0, 24) || 'You',
        food: !!b.food, hands_off: !!old?.hands_off, locked: !!old?.locked, paid: !!b.paid, note: old?.note ?? '' };
      store.tx(db, () => { store.writeState(db, home.id, { ...s, tasks: [...s.tasks.filter((x) => x.id !== t.id), t] }); store.bumpVersion(db, home.id); });
      return fullState(home);
    },
    'POST /api/task/remove': async ({ home, req }) => {
      const { id } = await json(req); const s = store.readState(db, home.id);
      store.tx(db, () => { store.writeState(db, home.id, { ...s, tasks: s.tasks.filter((t) => t.id !== id) }); store.bumpVersion(db, home.id); });
      return fullState(home);
    },
    'POST /api/budget': async ({ home, req }) => {
      const n = Number((await json(req)).left);
      if (!(n >= 0 && n < 1e10)) throw new Http(400, 'That amount does not look right.');
      const s = store.readState(db, home.id), text = `${home.currency}${Math.round(n).toLocaleString('en-US')} left to spend`;
      const c = { id: 'con_budget', kind: 'budget', text, data: { left: Math.round(n) } };
      store.tx(db, () => { store.writeState(db, home.id, { ...s, constraints: [c, ...s.constraints.filter((x) => x.kind !== 'budget')] }); store.bumpVersion(db, home.id); });
      return fullState(home);
    },
    'POST /api/memory': async ({ home, req }) => {
      const text = String((await json(req)).text ?? '').trim();
      if (text.length < 4 || text.length > 300) throw new Http(400, 'One sentence is perfect.');
      if (store.listMemories(db, home.id).length >= 200) throw new Http(400, 'Purl’s head is full.');
      store.addMemory(db, home.id, text);
      sync(db, home.id).catch(() => {});
      return fullState(home);
    },
    'POST /api/memory/forget': async ({ home, req }) => {
      const { id } = await json(req);
      db.prepare('DELETE FROM memories_local WHERE home_id=? AND id=?').run(home.id, String(id));
      return fullState(home);
    },
    'POST /api/worry': async ({ home }) => { desk.morningNote(db, store.getHome(db, home.id)); return fullState(home); },
    'POST /api/listen': async ({ home, req }) => {
      if (!(await status()).deepgram) throw new Http(503, 'Purl’s ears are not connected. Typing works.');
      if (!take(`v:${home.id}`, 20, 36e5)) throw new Http(429, 'That is a lot of shouting. Try typing.');
      const body = await readBody(req, 6_000_000);
      const r = await call('deepgram', '/v1/listen?model=nova-3&smart_format=true', { body, headers: { 'content-type': req.headers['content-type'] ?? 'audio/webm' }, timeout: 40_000 });
      return { text: (await r.json()).results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '' };
    },
    'POST /api/speak': async ({ home, req, res }) => {
      if (!(await status()).deepgram) throw new Http(503, 'Purl’s voice is not connected.');
      if (!take(`s:${home.id}`, 20, 36e5)) throw new Http(429, 'Purl has lost her voice for a bit.');
      const { text } = await json(req);
      const r = await call('deepgram', '/v1/speak?model=aura-2-thalia-en&encoding=mp3', { json: { text: String(text).slice(0, 600) }, timeout: 40_000 });
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(200, { ...HEADERS, 'content-type': 'audio/mpeg', 'content-length': buf.length }); res.end(buf);
    },
  };

  const file = (res, url) => {
    let p = normalize(join(dist, url === '/' ? 'index.html' : url));
    if (!p.startsWith(dist) || !existsSync(p) || !statSync(p).isFile()) p = null;
    if (!p) { res.writeHead(404, { ...HEADERS, 'content-type': 'text/plain' }); return res.end('Nothing here but tinsel.'); }
    res.writeHead(200, { ...HEADERS, 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'cache-control': url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    createReadStream(p).pipe(res);
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'); const t0 = Date.now();
    try {
      if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
      if (!url.pathname.startsWith('/api/')) { if (req.method !== 'GET' && req.method !== 'HEAD') throw new Http(405, 'No.'); return file(res, decodeURIComponent(url.pathname)); }
      const receipt = /^\/api\/receipt\/(rcp_\w+)\.txt$/.exec(url.pathname);
      const run = receipt ? true : routes[`${req.method} ${url.pathname}`];
      if (!run) throw new Http(404, 'There is no such button.');
      // Browsers always send Origin on a cross-site POST, so another website cannot press the buttons.
      if (req.method === 'POST' && req.headers.origin && new URL(req.headers.origin).host !== (req.headers['x-forwarded-host'] ?? req.headers.host)) throw new Http(403, 'Wrong door.');
      let home = store.homeByKey(db, keyOf(req)), cookie;
      if (!home) {
        if (url.pathname !== '/api/state') throw new Http(401, 'Reload the page to get a desk.');
        if (!take(`h:${ip(req)}`, L.homesPerIp, 36e5)) throw new Http(429, 'Too many new desks from here. Try later.');
        const made = store.createHome(db); home = made.home; cookie = setKey(req, made.key); store.bump(db, 'homes');
      }
      if (receipt) {
        const r = desk.listReceipts(db, home.id).find((x) => x.id === receipt[1]);
        if (!r) throw new Http(404, 'No such receipt.');
        res.writeHead(200, { ...HEADERS, 'content-type': TYPES['.txt'], 'content-disposition': `attachment; filename="disaster-averted-${r.number}.txt"` });
        return res.end(desk.receiptText(r.body, r.status));
      }
      const out = await run({ home, req, res });
      if (res.headersSent) return;
      res.writeHead(200, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie && { 'set-cookie': cookie }) });
      res.end(JSON.stringify(out));
    } catch (e) {
      const refused = e instanceof desk.Refused; const code = e.status ?? (refused ? 409 : 500);
      if (code === 500) log('error', { path: url.pathname, why: e.message, ms: Date.now() - t0 });
      if (res.headersSent) return res.end();
      res.writeHead(code, { ...HEADERS, 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: code === 500 ? 'Something fell off the shelf. Nothing was changed.' : e.message, code: refused ? e.code : undefined, check: e.check }));
    }
  }).on('close', () => clearInterval(sweep));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const db = store.openDb(process.env.DB_PATH ?? 'data/desk.db');
  const port = Number(process.env.PORT ?? 8080);
  makeServer({ db }).listen(port, '0.0.0.0', () => log('open', { port }));
}
