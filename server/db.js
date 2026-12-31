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
  number INTEGER NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, box_file_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, job TEXT NOT NULL,
  receipt_id TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued', tries INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE, body TEXT NOT NULL,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
`;

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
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
  food: !!r.food, hands_off: !!r.hands_off, locked: !!r.locked, paid: !!r.paid, note: r.note });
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
  const t = db.prepare('INSERT INTO tasks VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
  for (const x of tasks) t.run(x.id, home, x.title, x.start, x.minutes, x.cost ?? null, x.owner, +!!x.food, +!!x.hands_off, +!!x.locked, +!!x.paid, x.note ?? '');
  const c = db.prepare('INSERT INTO constraints VALUES (?,?,?,?,?)');
  for (const x of constraints) c.run(x.id, home, x.kind, x.text, JSON.stringify(x.data));
}

export const readState = (db, home) => ({ tasks: listTasks(db, home), constraints: listConstraints(db, home) });
export const bumpVersion = (db, home) =>
  db.prepare('UPDATE homes SET version=version+1 WHERE id=? RETURNING version').get(home).version;

export function createHome(db, today = new Date()) {
  const key = randomBytes(18).toString('base64url');
  const id = newId('home');
  const seed = seedFor(today);
  tx(db, () => {
    db.prepare('INSERT INTO homes (id,key_hash,event_name,event_date,currency,created_at,seen_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, hashKey(key), seed.event_name, seed.event_date, seed.currency, now(), now());
    writeState(db, id, seed);
    const m = db.prepare('INSERT INTO memories_local (id,home_id,text,tag,created_at) VALUES (?,?,?,?,?)');
    for (const x of seed.memories) m.run(x.id, id, x.text, x.tag, now());
  });
  return { key, home: getHome(db, id) };
}

export const getHome = (db, id) => { const r = db.prepare('SELECT * FROM homes WHERE id=?').get(id); return r && { ...r }; };
export function homeByKey(db, key) {
  if (!key || key.length > 64) return null;
  const r = db.prepare('SELECT * FROM homes WHERE key_hash=?').get(hashKey(key));
  if (!r) return null;
  db.prepare('UPDATE homes SET seen_at=? WHERE id=?').run(now(), r.id);
  return { ...r };
}

export function addMemory(db, home, text, tag = 'you told me') {
  const id = newId('mem');
  db.prepare('INSERT INTO memories_local (id,home_id,text,tag,created_at) VALUES (?,?,?,?,?)').run(id, home, text, tag, now());
  return { id, text, tag, synced: 0 };
}
