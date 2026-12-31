// Reminders: when to nudge somebody, and how. No AI in here, so a nudge is never late because a model is busy.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { hashKey, listTasks } from './db.js';
import { call, status } from './connectors.js';
import { goodSub, sendPush, siteKeys } from './push.js';
import { clock } from './rules.js';
import { Bad } from './holiday.js';
import { log } from './log.js';

const MIN = 60_000, LEADS = [10, 30, 60], SITE = process.env.SITE_URL ?? 'https://disaster-desk-cavf3.sprites.app';
// Resend's own test address only reaches the person who owns the Resend account. Deploy with MAIL_FROM=purl@your-domain once a domain is verified there.
const from = (db) => `Purl <${db.prepare("SELECT value FROM settings WHERE name='mail_from'").get()?.value ?? 'onboarding@resend.dev'}>`;

// ---- the clock on the wall, anywhere in the world ----
export const goodZone = (z) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return typeof z === 'string' && z.length < 60; } catch { return false; } };
const offset = (at, zone) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at / MIN) * MIN;
};
/** The real moment when a clock in `zone` shows this many minutes into this date. */
export function moment(date, minutes, zone) {
  const guess = Date.parse(`${date}T00:00:00Z`) + minutes * MIN, first = guess - offset(guess, zone);
  return guess - offset(first, zone);
}

// ---- what somebody chose ----
const row = (db, owner) => db.prepare('SELECT * FROM alerts WHERE owner_id=?').get(owner) ?? null;
const ensure = (db, owner, zone) => { db.prepare("INSERT OR IGNORE INTO alerts (owner_id, zone) VALUES (?,'UTC')").run(owner); if (goodZone(zone)) db.prepare('UPDATE alerts SET zone=? WHERE owner_id=?').run(zone, owner); };
export function alertsOf(db, owner, { mail = false } = {}) {
  const a = row(db, owner), devices = db.prepare('SELECT COUNT(*) n FROM push_subs WHERE owner_id=?').get(owner).n;
  return { devices, lead: a?.lead ?? 30, email: a?.email ?? null, email_ok: !!a?.email_ok, can_mail: mail, key: siteKeys(db).pub };
}
export function setLead(db, owner, lead) { if (!LEADS.includes(Number(lead))) throw new Bad('Pick 10, 30 or 60 minutes.'); ensure(db, owner); db.prepare('UPDATE alerts SET lead=? WHERE owner_id=?').run(Number(lead), owner); }
export function addDevice(db, owner, { endpoint, p256dh, auth, zone } = {}) {
  const sub = { endpoint, p256dh, auth }; if (!goodSub(sub)) throw new Bad('This browser gave an address Purl does not know how to reach.');
  ensure(db, owner, zone);
  db.prepare('INSERT INTO push_subs VALUES (?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET owner_id=excluded.owner_id, p256dh=excluded.p256dh, auth=excluded.auth').run(endpoint, owner, p256dh, auth);
  db.prepare('DELETE FROM push_subs WHERE owner_id=? AND rowid NOT IN (SELECT rowid FROM push_subs WHERE owner_id=? ORDER BY rowid DESC LIMIT 8)').run(owner, owner);
  return sub;
}
/** The first notification comes at once, so you can see that it works. */
export const hello = (db, sub, lead) => sendPush(siteKeys(db), sub, { title: 'Purl can reach you here', body: `I will nudge you ${lead} minutes before each job.`, url: '/app#today', tag: 'hello' }, SITE);
export const dropDevice = (db, owner, endpoint) => db.prepare('DELETE FROM push_subs WHERE owner_id=? AND endpoint=?').run(owner, String(endpoint));

// ---- email, only to an address whose owner typed the code we sent there ----
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Without an address on a verified domain, Resend delivers only to its own account, so email is not offered to visitors. */
export const canMail = (db) => !!db.prepare("SELECT 1 FROM settings WHERE name='mail_from'").get();
const secret = (db) => siteKeys(db).d;
export const stopToken = (db, owner) => `${owner}.${createHmac('sha256', secret(db)).update(`stop:${owner}`).digest('base64url')}`;
/** The link at the bottom of every email. It works without signing in. */
export function stopMail(db, token) {
  const owner = String(token ?? '').split('.')[0], want = Buffer.from(stopToken(db, owner)), got = Buffer.from(String(token ?? ''));
  if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
  forgetMail(db, owner); return true;
}
export const forgetMail = (db, owner) => db.prepare('UPDATE alerts SET email=NULL, email_ok=0, code=NULL WHERE owner_id=?').run(owner);
async function mail(db, owner, to, { title, body, url = '/app' }) {
  const stop = `${SITE}/stop?t=${stopToken(db, owner)}`;
  await call('resend', '/emails', { timeout: 15_000, json: { from: from(db), to: [to], subject: title, text: `${body}\n\nOpen your day: ${SITE}${url}\n\nStop these emails: ${stop}`,
    headers: { 'List-Unsubscribe': `<${stop}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    html: `<div style="background:#f3f0f4;padding:28px 14px;font-family:Helvetica,Arial,sans-serif;color:#211d26"><div style="max-width:480px;margin:auto;background:#fff;border-radius:18px;padding:28px"><p style="margin:0 0 14px;color:#c8102e;font-weight:700;font-size:14px">Purl, from the Holiday Disaster Desk</p><h1 style="margin:0 0 10px;font-size:23px;line-height:1.25">${esc(title)}</h1><p style="margin:0 0 22px;font-size:16px;line-height:1.55;white-space:pre-line">${esc(body)}</p><a href="${SITE}${url}" style="display:inline-block;background:#211d26;color:#fff;text-decoration:none;border-radius:99px;padding:12px 22px;font-weight:600;font-size:15px">Open my day</a></div><p style="text-align:center;font-size:12px;color:#6d6673"><a href="${stop}" style="color:#6d6673">Stop these emails</a></p></div>` } });
}
export async function askMail(db, owner, { email, zone }) {
  const to = String(email ?? '').trim().toLowerCase(); if (!/^[^\s@<>,;"]{1,64}@[^\s@<>,;"]{1,190}\.[a-z]{2,24}$/.test(to)) throw new Bad('That email address does not look right.');
  const code = String(randomInt(1e6)).padStart(6, '0'); ensure(db, owner, zone);
  try { await mail(db, owner, to, { title: `${code} is your code`, body: `Type ${code} on the Holiday Disaster Desk to get reminders at this address. It works for 15 minutes.\n\nIf you did not ask for this, do nothing and you will hear no more.` }); }
  catch (e) { log('mail_failed', { why: e.message }); throw new Bad(e.status === 403 ? 'Purl’s post office will not deliver to that address yet. Notifications on this device still work.' : 'That email could not be sent. Try again in a minute.', 502); }
  db.prepare('UPDATE alerts SET email=?, email_ok=0, code=?, code_until=?, code_tries=0 WHERE owner_id=?').run(to, hashKey(`${owner}:${code}`), Date.now() + 15 * MIN, owner);
}
export function proveMail(db, owner, code) {
  const a = row(db, owner); if (!a?.code || a.code_until < Date.now() || a.code_tries >= 5) throw new Bad('That code is too old. Ask for a new one.');
  if (hashKey(`${owner}:${String(code ?? '').replace(/\D/g, '')}`) !== a.code) { db.prepare('UPDATE alerts SET code_tries=code_tries+1 WHERE owner_id=?').run(owner); throw new Bad('That is not the code. Check the email again.'); }
  db.prepare('UPDATE alerts SET email_ok=1, code=NULL WHERE owner_id=?').run(owner);
}

// ---- which nudges a day needs ----
/** Every nudge for one holiday, oldest first: the evening before, the morning, before each job, and after a job that nobody ticked. */
export function nudges(home, tasks, { zone, lead }) {
  const at = (m) => moment(home.event_date, m, zone), J = tasks.filter((t) => !t.locked && !t.done).sort((a, b) => a.start - b.start), out = [];
  const big = tasks.find((t) => t.locked), end = big ? `Everything has to be ready by ${clock(big.start)}.` : '', who = (t) => (t.owner === 'You' ? '' : `${t.owner} has this one. `), first = J[0];
  if (first) {
    const n = `${J.length} job${J.length === 1 ? '' : 's'}`, start = `The first is “${first.title}” at ${clock(first.start)}.`;
    out.push({ key: 'eve', at: at(18 * 60 - 1440), until: at(-120), title: `Tomorrow: ${home.event_name}`, body: `${n} on the list. ${start} ${end}`.trim() });
    if (first.start - lead > 420) out.push({ key: 'day', at: at(420), until: at(first.start), title: `Today is ${home.event_name}`, body: `${n} to do. ${start} ${end}`.trim() });
  }
  for (const t of J) {
    out.push({ key: `job:${t.id}:${t.start}`, at: at(t.start - lead), until: at(t.start + 5), title: `${clock(t.start)}: ${t.title}`, body: `${who(t)}${t.minutes >= 60 ? 'This is a long one. ' : ''}Something in the way? Tell me and I will fix the plan.` });
    if (!t.hands_off) out.push({ key: `late:${t.id}:${t.start}`, at: at(t.start + t.minutes + 10), until: at(t.start + t.minutes + 90), title: `Is “${t.title}” done?`, body: `${who(t)}Tick it off, or tell me what went wrong and I will move things around.` });
  }
  return out.sort((a, b) => a.at - b.at);
}
/** Nudges that are due now, and when the next one is. Only people who turned something on are looked at. */
export function agenda(db, now = Date.now()) {
  const day = (d) => new Date(now + d * 864e5).toISOString().slice(0, 10), due = []; let next = null;
  const homes = db.prepare(`SELECT h.*, a.zone, a.lead FROM homes h JOIN alerts a ON a.owner_id=h.owner_id WHERE h.sample=0 AND h.event_date>=? AND (a.email_ok=1 OR EXISTS (SELECT 1 FROM push_subs p WHERE p.owner_id=h.owner_id))`).all(day(-2));
  const sent = db.prepare('SELECT 1 FROM sent WHERE home_id=? AND key=?');
  for (const h of homes) for (const n of nudges(h, listTasks(db, h.id), h)) {
    if (n.until <= now || sent.get(h.id, n.key)) continue;
    if (n.at <= now + 2000) due.push({ home: h, ...n }); else if (next === null || n.at < next) next = n.at;
  }
  return { due, next };
}

/** Sends one message everywhere this person asked for it. */
export async function deliver(db, owner, message, { push = sendPush, post = mail, mailToo = true } = {}) {
  const keys = siteKeys(db), a = row(db, owner), subs = db.prepare('SELECT * FROM push_subs WHERE owner_id=?').all(owner); let ok = 0;
  await Promise.all([...subs.map(async (s) => {
    try { const code = await push(keys, s, message, SITE); if ([404, 410].includes(code)) db.prepare('DELETE FROM push_subs WHERE endpoint=?').run(s.endpoint); else if (code < 300) ok++; else log('push_refused', { code, host: new URL(s.endpoint).hostname }); }
    catch (e) { log('push_failed', { why: e.message }); }
  }), ...(mailToo && a?.email_ok ? [post(db, owner, a.email, message).then(() => { ok++; }, (e) => log('mail_failed', { why: e.message }))] : [])]);
  return ok;
}
const claim = (db, home, key) => db.prepare('INSERT OR IGNORE INTO sent VALUES (?,?,?)').run(home, key, new Date().toISOString()).changes === 1;
/** The family link ticked a job. The person running the day hears about it at once, but only the first time. */
export const ticked = (db, home, t, how) => (home.owner_id && claim(db, home.id, `tick:${t.id}:${t.start}`) ? deliver(db, home.owner_id, { title: `Done: ${t.title}`, body: `${t.owner === 'You' ? 'Somebody in the family' : t.owner} ticked it off on the family link.`, url: '/app#today', tag: `tick-${t.id}` }, { mailToo: false, ...how }) : 0);

/** Sends what is due, then says when to look again. Two copies running at once never send the same nudge twice. */
export async function round(db, how = {}) {
  const { due } = agenda(db, how.now); let n = 0;
  for (const d of due) if (claim(db, d.home.id, d.key)) n += await deliver(db, d.home.owner_id, { title: d.title, body: d.body, url: '/app#today', tag: d.key }, how);
  if (due.length) log('nudged', { due: due.length, sent: n });
  return agenda(db, how.now).next;
}

// ---- waking up in time ----
const TOOL = '/.sprite/bin/sprite-env', NAME = 'next-reminder'; let set; // undefined until we know what the alarm says
const tool = (...args) => new Promise((ok) => execFile(TOOL, ['automation', ...args], { timeout: 15_000 }, (e, out, err) => { if (e && args[0] !== 'get') log('alarm_failed', { why: String(err || e.message).slice(0, 160) }); ok(!e); }));
export const cronFor = (at) => { const d = new Date(at); return `${d.getUTCMinutes()} ${d.getUTCHours()} ${d.getUTCDate()} ${d.getUTCMonth() + 1} *`; };
/** A Sprite sleeps when nobody visits. This sets its alarm clock to the minute of the next nudge, so it wakes only when it is needed. */
export async function setAlarm(next) {
  if (!existsSync(TOOL) || process.env.NO_ALARM) return;
  const cron = next === null ? null : cronFor(next); if (cron === set) return;
  const did = cron === null ? (await tool('get', NAME)) ? await tool('pause', NAME) : true
    : await tool('create', NAME, '--cron', cron, '--exec', '--timeout', '120', '--after', 'sleep_if_woken', '--', 'sh', '-lc', 'cd /home/sprite/desk && DB_PATH=/home/sprite/desk-data/desk.db node --no-warnings server/remind.js');
  if (did) set = cron;
}
/** While the server is awake it does its own rounds. Call `poke` after anything changes. */
export function startRounds(db) {
  if (process.env.MAIL_FROM) db.prepare("INSERT INTO settings VALUES ('mail_from',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").run(process.env.MAIL_FROM);
  let timer, soon, stopped = false;
  const go = async () => { clearTimeout(timer); let next = null; try { next = await round(db); await setAlarm(next); } catch (e) { log('round_failed', { why: e.message }); } if (!stopped) { timer = setTimeout(go, Math.min(30 * MIN, Math.max(1000, (next ?? Infinity) - Date.now()))); timer.unref(); } };
  const poke = () => { clearTimeout(soon); soon = setTimeout(go, 1500); soon.unref(); };
  poke(); return { poke, stop: () => { stopped = true; clearTimeout(timer); clearTimeout(soon); } };
}
