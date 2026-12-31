import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as store from './db.js';
import * as desk from './desk.js';
import * as hol from './holiday.js';
import { draft, wholePlan } from './draft.js';
import { rescue } from './agent.js';
import { call, status } from './connectors.js';
import { hear, whichModel } from './model.js';
import * as alerts from './alerts.js';
import { sync } from './memory.js';
import { checkState, parseTime } from './rules.js';
import { log } from './log.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' };
const PAGES = { '/': 'index.html', '/app': 'app.html', '/family': 'app.html' };
const HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'permissions-policy': 'camera=(), geolocation=(), microphone=(self)',
  'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };

class Http extends Error { constructor(code, message, extra) { super(message); this.status = code; this.extra = extra; } }

export function makeServer({ db, dist = resolve('dist'), askModel, askEars, limits = {}, rounds } = {}) {
  const L = { plansPerHome: 20, plansPerDay: 400, homesPerIp: 20, ...limits };
  const hits = new Map();
  const take = (key, max, ms) => {
    const t = Date.now(); const h = hits.get(key);
    if (!h || t > h.until) { hits.set(key, { n: 1, until: t + ms }); return true; }
    return ++h.n <= max;
  };
  const sweep = setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (t > v.until) hits.delete(k); }, 60_000);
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

  /** What the person has: their holidays, and what is plugged in. The open holiday is added when there is one. */
  const lobby = async (owner) => { const m = await whichModel(), st = await status(); st.mail &&= alerts.canMail(db); return { holidays: store.listHomes(db, owner.id), status: { ...st, hears: st.hears || !!askEars, thinks_with: m?.name ?? null }, alerts: alerts.alertsOf(db, owner.id, { mail: st.mail }), visitors: store.count(db, 'homes'), averted: store.count(db, 'averted') }; };
  const fullState = async (home, owner) => {
    if (!home) return { home: null, ...(await lobby(owner)) };
    const h = store.getHome(db, home.id), s = store.readState(db, h.id);
    const row = db.prepare("SELECT id FROM plan_proposals WHERE home_id=? AND status='waiting' AND base_version=? AND kind=? ORDER BY rowid DESC LIMIT 1");
    const open = row.get(h.id, h.version, 'crisis'), sealed = row.get(h.id, h.version, 'drill');
    return { home: h.id, sample: !!h.sample, share: h.share, event: { name: h.event_name, date: h.event_date }, currency: h.currency, version: h.version, ...s, check: checkState(s, h.currency),
      memories: store.listMemories(db, h.id), sweater: desk.sweater(db, h.id), receipts: desk.listReceipts(db, h.id),
      proposal: open ? desk.getProposal(db, h.id, open.id) : null, drill: sealed ? desk.getProposal(db, h.id, sealed.id) : null,
      note: db.prepare('SELECT body, created_at FROM notes WHERE home_id=? ORDER BY id DESC LIMIT 1').get(h.id) ?? null, ...(await lobby(owner)) };
  };
  // Most buttons change one thing and then show the whole day again.
  const does = (fn) => async ({ home, owner, req }) => { fn(home, await json(req)); return fullState(home, owner); };
  const goes = (fn) => async ({ owner, req }) => { fn(owner, await json(req)); const id = store.activeOf(db, owner.id); return fullState(id ? store.getHome(db, id) : null, owner); };

  const routes = {
    'GET /api/state': async ({ home, owner }) => fullState(home, owner),
    'POST /api/holiday': goes((owner, b) => { if (!take(`n:${owner.id}`, 30, 36e5)) throw new Http(429, 'That is a lot of holidays for one hour.'); hol.create(db, owner, b); }),
    'POST /api/holiday/open': goes((owner, b) => hol.open(db, owner, String(b.id))),
    'POST /api/holiday/sample': goes((owner) => store.openHome(db, owner.id, store.sampleHome(db, owner.id).id)),
    'POST /api/holiday/delete': goes((owner, b) => hol.remove(db, owner, b.id)),
    'POST /api/holiday/update': does((home, b) => hol.update(db, home, b)),
    'POST /api/plan': async ({ owner, req }) => {
      const b = await json(req), note = String(b.text ?? '').trim();
      if (note.length < 8) throw new Http(400, 'Tell Purl a little more, like when dinner is and who is coming.'); if (note.length > 1200) throw new Http(400, 'Keep it under 1,200 letters. You can add the rest after.');
      if (!take(`d:${owner.id}`, 20, 36e5) || !take('p:all', L.plansPerDay, 864e5)) throw new Http(429, 'Purl needs a cocoa break.');
      const day = Date.now(), near = typeof b.today === 'string' && Math.abs(Date.parse(b.today) - day) < 2 * 864e5 ? b.today : new Date(day).toISOString().slice(0, 10), t0 = Date.now();
      try { const p = await wholePlan(note, { today: near, currency: /^[^\s\d]{1,4}$/.test(b.currency ?? '') ? b.currency : '$', now: Number.isFinite(b.now) ? Math.min(1439, Math.max(0, b.now)) : 0 }, askModel); log('whole_plan', { ms: Date.now() - t0, jobs: p.jobs.length }); return p; }
      catch (e) { log('whole_plan_failed', { why: e.message }); throw new Http(502, e.code === 'model_busy' ? 'Google’s AI is very busy right now. Please press the button again in a minute.' : 'Purl could not write a plan from that.'); }
    },
    'POST /api/draft': async ({ home, owner, req }) => {
      const note = String((await json(req)).text ?? '').trim();
      if (note.length < 8) throw new Http(400, 'Tell Purl a little more.'); if (note.length > 3000) throw new Http(400, 'Keep it under 3,000 letters. Do it in two goes.');
      if (!take(`d:${owner.id}`, 20, 36e5) || !take('p:all', L.plansPerDay, 864e5)) throw new Http(429, 'Purl needs a cocoa break. Add jobs by hand, or try again in a little while.');
      try { return await draft(home, store.readState(db, home.id), note, askModel); }
      catch (e) { log('draft_failed', { why: e.message }); throw new Http(502, e.code === 'no_model' ? 'Purl’s brain is not plugged in right now. You can still add jobs by hand.' : e.code === 'model_busy' ? 'Google’s AI is very busy right now. Please try again in a minute.' : 'Purl could not find any jobs in that. Try saying it another way, or add jobs by hand.'); }
    },
    'POST /api/jobs': async ({ home, owner, req }) => { hol.addMany(db, home, await json(req)); sync(db, home.id).catch(() => {}); return fullState(home, owner); },
    'POST /api/task/move': does((home, b) => hol.moveTask(db, home, b)),
    'POST /api/task/done': does((home, b) => hol.tickTask(db, home, b)),
    'POST /api/person': does((home, b) => hol.addPerson(db, home, b)),
    'POST /api/hours': does((home, b) => hol.setHours(db, home, b)),
    'POST /api/allergy': does((home, b) => hol.addAllergy(db, home, b)),
    'POST /api/rule/remove': does((home, b) => hol.removeRule(db, home, b.id)),
    'POST /api/share': does((home, b) => hol.share(db, home, !!b.on)),
    'POST /api/device': async ({ owner }) => { if (!take(`v:${owner.id}`, 20, 36e5)) throw new Http(429, 'That is a lot of devices. Try again later.'); return { token: store.inviteDevice(db, owner.id) }; },
    'POST /api/device/join': async ({ req, give }) => {
      if (!take(`j:${ip(req)}`, 30, 36e5)) throw new Http(429, 'Slow down a little.');
      const key = store.joinDevice(db, (await json(req)).token); if (!key) throw new Http(404, 'That link has been used or is too old. Make a new one on your other device.');
      give(key); const owner = store.ownerByKey(db, key); return fullState(owner.active ? store.getHome(db, owner.active) : null, owner);
    },
    'POST /api/family': async () => null, 'POST /api/family/done': async () => null, // answered before the cookie check
    'GET /api/pulse': async ({ home }) => ({ version: home.version }),
    'GET /api/day.ics': async ({ home, res }) => { res.writeHead(200, { ...HEADERS, 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="holiday.ics"' }); res.end(hol.calendar(home, store.listTasks(db, home.id))); },
    'POST /api/crisis': async ({ home, owner, req, res }) => {
      const { text, drill, now } = await json(req);
      let crisis = String(text ?? '').trim();
      if (drill) { const w = desk.weakestTask(store.listTasks(db, home.id)); if (!w) throw new Http(400, 'There is nothing to worry about yet.'); crisis = desk.drillText(w); }
      if (crisis.length < 8) throw new Http(400, 'Tell Purl a little more about what went wrong.');
      if (crisis.length > 800) throw new Http(400, 'Keep it under 800 letters. Purl has other families.');
      if (busy.has(home.id)) throw new Http(409, 'Purl is already working on one for you.');
      if (!take(`p:${owner.id}`, L.plansPerHome, 36e5) || !take('p:all', L.plansPerDay, 864e5)) throw new Http(429, 'Purl needs a cocoa break. Try again in a little while.');
      busy.add(home.id);
      res.writeHead(200, { ...HEADERS, 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const send = (o) => res.write(JSON.stringify(o) + '\n');
      try {
        const p = await rescue(db, store.getHome(db, home.id), crisis, { say: (s) => send({ step: s }), kind: drill ? 'drill' : 'crisis', now: parseTime(now), askModel });
        send({ proposal: p });
      } catch (e) {
        log('rescue_failed', { why: e.message });
        send({ error: e.code === 'no_model' ? 'Purl’s brain is not plugged in right now, so she will not pretend. Your words are still in the box.'
          : e.code === 'model_busy' ? 'Google’s AI is very busy right now, so Purl could not think. Nothing was changed. Please press the button again in a minute.'
          : 'Purl could not find a plan that passes her own checks. Nothing was changed. Try saying it another way.' });
      } finally { busy.delete(home.id); res.end(); }
    },
    'POST /api/preview': async ({ home, req }) => { const b = await json(req); return desk.preview(db, home, b.proposal_id, b.actions); },
    'POST /api/approve': async ({ home, owner, req }) => {
      const r = desk.approve(db, home, await json(req));
      if (!r.repeated) store.bump(db, 'averted');
      return { ...r, state: await fullState(home, owner) };
    },
    'POST /api/undo': async ({ home, owner, req }) => { const r = desk.undo(db, home, await json(req)); return { ...r, state: await fullState(home, owner) }; },
    'POST /api/dismiss': does((home, b) => db.prepare("UPDATE plan_proposals SET status='dismissed' WHERE home_id=? AND id=? AND status='waiting'").run(home.id, String(b.proposal_id))),
    'POST /api/task': does((home, b) => hol.saveTask(db, home, b)),
    'POST /api/task/remove': does((home, b) => hol.removeTask(db, home, b.id)),
    'POST /api/budget': does((home, b) => hol.setBudget(db, home, b)),
    'POST /api/memory': async ({ home, owner, req }) => {
      const text = String((await json(req)).text ?? '').trim();
      if (text.length < 4 || text.length > 300) throw new Http(400, 'One sentence is perfect.');
      if (store.listMemories(db, home.id).length >= 200) throw new Http(400, 'Purl’s head is full.');
      store.addMemory(db, home.id, text);
      sync(db, home.id).catch(() => {});
      return fullState(home, owner);
    },
    'POST /api/memory/forget': does((home, b) => db.prepare('DELETE FROM memories_local WHERE home_id=? AND id=?').run(home.id, String(b.id))),
    'POST /api/worry': does((home) => desk.morningNote(db, store.getHome(db, home.id))),
    'POST /api/listen': async ({ owner, req }) => {
      const st = await status(); if (!st.hears && !askEars) throw new Http(503, 'Purl’s ears are not connected. Typing works.');
      if (!take(`v:${owner.id}`, 30, 36e5) || !take('v:all', 400, 864e5)) throw new Http(429, 'Purl’s ears need a rest. Typing still works.');
      const body = await readBody(req, 4_000_000); if (body.length < 2000 || body.toString('latin1', 0, 4) !== 'RIFF') throw new Http(400, 'That recording was empty. Try again.');
      try {
        if (!st.deepgram) return { text: await hear(body, 'listen', askEars) };
        const r = await call('deepgram', '/v1/listen?model=nova-3&smart_format=true&detect_language=true', { body, headers: { 'content-type': 'audio/wav' }, timeout: 40_000 });
        return { text: (await r.json()).results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '' };
      } catch (e) { log('listen_failed', { why: e.message }); throw new Http(502, e.code === 'model_busy' ? 'Google’s AI is very busy right now. Try again in a minute, or type it.' : 'Purl could not make that out. Try again, or type it.'); }
    },
    'POST /api/alerts/device': async ({ home, owner, req }) => {
      const b = await json(req); if (!take(`a:${owner.id}`, 20, 36e5)) throw new Http(429, 'Slow down a little.');
      const sub = alerts.addDevice(db, owner.id, b), lead = alerts.alertsOf(db, owner.id).lead; rounds?.poke();
      const knock = () => alerts.hello(db, sub, lead).catch((e) => { log('push_failed', { why: e.message }); return 0; }); let code = await knock();
      if (code !== 410 && !(code >= 200 && code < 300)) { await new Promise((r) => setTimeout(r, 1500)); code = await knock(); } // 410 means this address is dead, and the browser asks for a new one
      if (!(code >= 200 && code < 300)) { alerts.dropDevice(db, owner.id, sub.endpoint); throw new Http(502, 'Your browser said yes, but the first notification did not go through. Try again in a minute.'); }
      return fullState(home, owner);
    },
    'POST /api/alerts/device/off': async ({ home, owner, req }) => { alerts.dropDevice(db, owner.id, (await json(req)).endpoint); return fullState(home, owner); },
    'POST /api/alerts/lead': async ({ home, owner, req }) => { alerts.setLead(db, owner.id, (await json(req)).lead); return fullState(home, owner); },
    'POST /api/alerts/email': async ({ home, owner, req }) => {
      if (!(await status()).mail || !alerts.canMail(db)) throw new Http(503, 'Email is not connected yet. Notifications on this device work.');
      const b = await json(req), to = String(b.email ?? '').trim().toLowerCase();
      if (!take(`m:${owner.id}`, 5, 36e5) || !take(`m:${ip(req)}`, 8, 36e5) || !take(`m:${to}`, 3, 36e5) || !take('m:all', 60, 864e5)) throw new Http(429, 'That is a lot of codes. Try again in an hour.');
      await alerts.askMail(db, owner.id, b); return fullState(home, owner);
    },
    'POST /api/alerts/email/code': async ({ home, owner, req }) => { alerts.proveMail(db, owner.id, (await json(req)).code); return fullState(home, owner); },
    'POST /api/alerts/email/off': async ({ home, owner }) => { alerts.forgetMail(db, owner.id); return fullState(home, owner); },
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
    let p = normalize(join(dist, PAGES[url.replace(/(.)\/$/, '$1')] ?? url));
    if (!p.startsWith(dist) || !existsSync(p) || !statSync(p).isFile()) p = null;
    if (!p) { res.writeHead(404, { ...HEADERS, 'content-type': 'text/plain' }); return res.end('Nothing here but tinsel.'); }
    res.writeHead(200, { ...HEADERS, 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'cache-control': url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    createReadStream(p).pipe(res);
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'); const t0 = Date.now();
    try {
      if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
      if (url.pathname === '/stop') { // the link at the bottom of an email. Looking at it changes nothing, because mail scanners open links.
        const t = url.searchParams.get('t'), done = req.method === 'POST' && alerts.stopMail(db, t);
        res.writeHead(req.method === 'POST' && !done ? 404 : 200, { ...HEADERS, 'content-type': 'text/html; charset=utf-8' });
        return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Reminder emails</title><body style="font:17px/1.5 system-ui;max-width:26em;margin:18vh auto;padding:0 20px;text-align:center"><h1 style="font-size:26px">${done ? 'Stopped. No more emails.' : req.method === 'POST' ? 'That link does not work.' : 'Stop reminder emails?'}</h1>${req.method === 'POST' ? '<p><a href="/app">Back to my day</a></p>' : '<form method="post"><button style="font:600 16px system-ui;padding:13px 24px;border:0;border-radius:99px;background:#211d26;color:#fff;cursor:pointer">Stop them</button></form>'}`);
      }
      if (!url.pathname.startsWith('/api/')) { if (req.method !== 'GET' && req.method !== 'HEAD') throw new Http(405, 'No.'); return file(res, decodeURIComponent(url.pathname)); }
      const receipt = /^\/api\/receipt\/(rcp_\w+)\.txt$/.exec(url.pathname);
      const run = receipt ? true : routes[`${req.method} ${url.pathname}`];
      if (!run) throw new Http(404, 'There is no such button.');
      // Browsers always send Origin on a cross-site POST, so another website cannot press the buttons.
      if (req.method === 'POST' && req.headers.origin && new URL(req.headers.origin).host !== (req.headers['x-forwarded-host'] ?? req.headers.host)) throw new Http(403, 'Wrong door.');
      // The family link opens one day for anyone who has it. It needs no cookie and gives no money, notes or plans.
      if (url.pathname.startsWith('/api/family')) {
        if (!take(`f:${ip(req)}`, 600, 36e5)) throw new Http(429, 'Slow down a little.');
        const b = await json(req), fam = hol.family(db, b.t); if (url.pathname === '/api/family/done') { hol.tickTask(db, fam, b); const t = b.done && store.listTasks(db, fam.id).find((x) => x.id === b.id); if (t) alerts.ticked(db, fam, t).catch?.(() => {}); rounds?.poke(); }
        res.writeHead(200, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(JSON.stringify(hol.familyView(db, fam)));
      }
      let owner = store.ownerByKey(db, keyOf(req)), cookie;
      if (!owner) {
        if (url.pathname !== '/api/state') throw new Http(401, 'Reload the page to get a desk.');
        if (!take(`h:${ip(req)}`, L.homesPerIp, 36e5)) throw new Http(429, 'Too many new desks from here. Try later.');
        const made = store.createOwner(db); owner = made.owner; cookie = setKey(req, made.key); store.bump(db, 'homes');
      } else if (url.pathname === '/api/state') cookie = setKey(req, keyOf(req)); // coming back keeps it for another 90 days
      // The front page plays with a made-up family. The app opens your own holiday.
      const demo = req.headers['x-desk'] === 'demo' || url.searchParams.has('demo');
      const home = demo ? store.sampleHome(db, owner.id) : owner.active ? store.touchHome(db, owner.active) : null;
      if (!home && !receipt && !/^\/api\/(state|holiday|device|alerts|plan$|listen$)/.test(url.pathname)) throw new Http(409, 'Make a holiday first.');
      if (receipt && !home) throw new Http(404, 'No such receipt.');
      if (receipt) {
        const r = desk.listReceipts(db, home.id).find((x) => x.id === receipt[1]);
        if (!r) throw new Http(404, 'No such receipt.');
        res.writeHead(200, { ...HEADERS, 'content-type': TYPES['.txt'], 'content-disposition': `attachment; filename="disaster-averted-${r.number}.txt"` });
        return res.end(desk.receiptText(r.body, r.status));
      }
      const out = await run({ home, owner, req, res, give: (key) => { cookie = setKey(req, key); } });
      if (req.method === 'POST') rounds?.poke();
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
  makeServer({ db, rounds: alerts.startRounds(db) }).listen(port, '0.0.0.0', () => log('open', { port }));
}
