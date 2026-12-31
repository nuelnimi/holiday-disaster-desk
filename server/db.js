// Everything Purl knows lives in one SQLite file on the Sprite's disk.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { seedFor } from './seed.js';

export const newId = (p) => `${p}_${randomBytes(5).toString('hex')}`;
export const hashKey = (key) => createHash('sha256').update(key).digest('hex');
const now = () => new Date().toISOString();

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS owners (id TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, active TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices (key_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS invites (token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, until INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS homes (
  id TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, event_name TEXT NOT NULL, event_date TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT '₦', version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, seen_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT NOT NULL, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, title TEXT NOT NULL, start INTEGER NOT NULL,
  minutes INTEGER NOT NULL, cost INTEGER, owner TEXT NOT NULL, food INTEGER NOT NULL DEFAULT 0, hands_off INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', PRIMARY KEY (home_id, id));
CREATE TABLE IF NOT EXISTS constraints (
  id TEXT NOT NULL, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, kind TEXT NOT NULL, text TEXT NOT NULL,
  data TEXT NOT NULL, PRIMARY KEY (home_id, id));
CREATE TABLE IF NOT EXISTS memories_local (
  id TEXT NOT NULL, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, text TEXT NOT NULL, tag TEXT NOT NULL,
  created_at TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (home_id, id));
CREATE TABLE IF NOT EXISTS plan_proposals (
  id TEXT PRIMARY KEY, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, crisis TEXT NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL, base_version INTEGER NOT NULL, plan TEXT NOT NULL, trace TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS plan_revisions (
  id TEXT PRIMARY KEY, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, proposal_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL, crisis TEXT NOT NULL, summary TEXT NOT NULL, motif TEXT NOT NULL, actions TEXT NOT NULL,
  before_state TEXT NOT NULL, after_state TEXT NOT NULL, version_after INTEGER NOT NULL, created_at TEXT NOT NULL, undone_at TEXT,
  UNIQUE (home_id, idempotency_key), UNIQUE (proposal_id));
CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, revision_id TEXT NOT NULL UNIQUE,
  number INTEGER NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, body TEXT NOT NULL,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS alerts (owner_id TEXT PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE, zone TEXT NOT NULL, lead INTEGER NOT NULL DEFAULT 30,
  email TEXT, email_ok INTEGER NOT NULL DEFAULT 0, code TEXT, code_until INTEGER, code_tries INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sent (home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, key TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (home_id, key));
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
`;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA); db.exec('PRAGMA busy_timeout = 4000');
  // Columns that came later. Older files get them here, with everything in them kept.
  const add = (table, col, type) => { if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`); };
  add('tasks', 'done', 'INTEGER NOT NULL DEFAULT 0'); add('tasks', 'tag', "TEXT NOT NULL DEFAULT ''");
  add('homes', 'owner_id', 'TEXT'); add('homes', 'sample', 'INTEGER NOT NULL DEFAULT 0'); add('homes', 'share', 'TEXT');
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export const bump = (db, name) =>
  db.prepare('INSERT INTO counters VALUES (?,1) ON CONFLICT(name) DO UPDATE SET n=n+1 RETURNING n').get(name).n;
export const count = (db, name) => db.prepare('SELECT n FROM counters WHERE name=?').get(name)?.n ?? 0;

const toTask = (r) => ({ id: r.id, title: r.title, start: r.start, minutes: r.minutes, cost: r.cost, owner: r.owner,
  food: !!r.food, hands_off: !!r.hands_off, locked: !!r.locked, paid: !!r.paid, note: r.note, done: !!r.done, tag: r.tag });
const toConstraint = (r) => ({ id: r.id, kind: r.kind, text: r.text, data: JSON.parse(r.data) });

export const listTasks = (db, home) =>
  db.prepare('SELECT * FROM tasks WHERE home_id=? ORDER BY start, id').all(home).map(toTask);
export const listConstraints = (db, home) =>
  db.prepare('SELECT * FROM constraints WHERE home_id=? ORDER BY rowid').all(home).map(toConstraint);
export const listMemories = (db, home) =>
  db.prepare('SELECT id, text, tag, synced FROM memories_local WHERE home_id=? ORDER BY created_at DESC, rowid').all(home).map((r) => ({ ...r }));

export function writeState(db, home, { tasks, constraints }) {
  db.prepare('DELETE FROM tasks WHERE home_id=?').run(home);
  db.prepare('DELETE FROM constraints WHERE home_id=?').run(home);
  const t = db.prepare('INSERT INTO tasks (id,home_id,title,start,minutes,cost,owner,food,hands_off,locked,paid,note,done,tag) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  for (const x of tasks) t.run(x.id, home, x.title, x.start, x.minutes, x.cost ?? null, x.owner, +!!x.food, +!!x.hands_off, +!!x.locked, +!!x.paid, x.note ?? '', +!!x.done, x.tag ?? '');
  const c = db.prepare('INSERT INTO constraints VALUES (?,?,?,?,?)');
  for (const x of constraints) c.run(x.id, home, x.kind, x.text, JSON.stringify(x.data));
}

export const readState = (db, home) => ({ tasks: listTasks(db, home), constraints: listConstraints(db, home) });
export const bumpVersion = (db, home) =>
  db.prepare('UPDATE homes SET version=version+1 WHERE id=? RETURNING version').get(home).version;

/** A person is a secret key in a cookie. They can keep several holidays, and one is open at a time. */
export function createOwner(db) {
  const key = randomBytes(18).toString('base64url'), id = newId('own');
  db.prepare('INSERT INTO owners VALUES (?,?,NULL,?)').run(id, hashKey(key), now());
  return { key, owner: { id, active: null } };
}
export function ownerByKey(db, key) {
  if (!key || key.length > 64) return null;
  const h = hashKey(key), r = db.prepare('SELECT id, active FROM owners WHERE key_hash=?').get(h) ?? db.prepare('SELECT o.id, o.active FROM devices d JOIN owners o ON o.id=d.owner_id WHERE d.key_hash=?').get(h);
  if (r) return { ...r };
  // Desks from before holidays had owners: the first visit gives them one.
  const old = db.prepare('SELECT id FROM homes WHERE key_hash=? AND owner_id IS NULL').get(hashKey(key));
  if (!old) return null;
  const id = newId('own');
  tx(db, () => { db.prepare('INSERT INTO owners VALUES (?,?,NULL,?)').run(id, hashKey(key), now()); db.prepare('UPDATE homes SET owner_id=?, sample=1 WHERE id=?').run(id, old.id); });
  return { id, active: null };
}
/** A link that signs one more device in to the same holidays. It works once, for fifteen minutes. */
export function inviteDevice(db, owner) {
  const token = randomBytes(18).toString('base64url');
  db.prepare('DELETE FROM invites WHERE until<? OR owner_id=?').run(Date.now(), owner);
  db.prepare('INSERT INTO invites VALUES (?,?,?)').run(hashKey(token), owner, Date.now() + 9e5);
  return token;
}
/** @returns {string|null} the new device's own key */
export function joinDevice(db, token) {
  if (typeof token !== 'string' || token.length > 64) return null;
  const r = db.prepare('DELETE FROM invites WHERE token_hash=? RETURNING owner_id, until').get(hashKey(token));
  if (!r || r.until < Date.now()) return null;
  const key = randomBytes(18).toString('base64url'); db.prepare('INSERT INTO devices VALUES (?,?)').run(hashKey(key), r.owner_id);
  return key;
}
export const openHome = (db, owner, id) => db.prepare('UPDATE owners SET active=? WHERE id=?').run(id, owner);
export const activeOf = (db, owner) => db.prepare('SELECT active FROM owners WHERE id=?').get(owner)?.active ?? null;
export const listHomes = (db, owner) => db.prepare('SELECT id, event_name, event_date, sample FROM homes WHERE owner_id=? ORDER BY sample, event_date, rowid').all(owner).map((r) => ({ id: r.id, name: r.event_name, date: r.event_date, sample: !!r.sample }));

/** Writes a new holiday. `seed` has event_name, event_date, currency, tasks, constraints and memories. */
export function addHome(db, owner, seed, sample = false) {
  const id = newId('home');
  tx(db, () => {
    db.prepare('INSERT INTO homes (id,key_hash,event_name,event_date,currency,created_at,seen_at,owner_id,sample) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(id, `of:${id}`, seed.event_name, seed.event_date, seed.currency, now(), now(), owner, +sample);
    writeState(db, id, seed);
    const m = db.prepare('INSERT INTO memories_local (id,home_id,text,tag,created_at) VALUES (?,?,?,?,?)');
    for (const x of seed.memories ?? []) m.run(x.id ?? newId('mem'), id, x.text, x.tag, now());
  });
  return getHome(db, id);
}
/** The made-up family, for the front page and for looking around. One for each visitor. */
export function sampleHome(db, owner, today = new Date()) {
  const r = db.prepare('SELECT id FROM homes WHERE owner_id=? AND sample=1 ORDER BY rowid DESC LIMIT 1').get(owner);
  return r ? touchHome(db, r.id) : addHome(db, owner, seedFor(today), true);
}
export function touchHome(db, id) { db.prepare('UPDATE homes SET seen_at=? WHERE id=?').run(now(), id); return getHome(db, id); }
export function createHome(db, today = new Date()) {
  const { key, owner } = createOwner(db), home = sampleHome(db, owner.id, today);
  openHome(db, owner.id, home.id);
  return { key, home };
}

export const getHome = (db, id) => { const r = db.prepare('SELECT * FROM homes WHERE id=?').get(id); return r && { ...r }; };
export function addMemory(db, home, text, tag = 'you told me') {
  const id = newId('mem');
  db.prepare('INSERT INTO memories_local (id,home_id,text,tag,created_at) VALUES (?,?,?,?,?)').run(id, home, text, tag, now());
  return { id, text, tag, synced: 0 };
}
