// The night shift. A Sprite automation wakes the machine each morning and runs this file:
// Purl checks every recent desk, leaves a note, and seals a plan B for the job most likely to go wrong.
import { openDb } from './db.js';
import { morningNote, weakestTask, drillText } from './desk.js';
import { listTasks } from './db.js';
import { rescue } from './agent.js';
import { log } from './log.js';

const db = openDb(process.env.DB_PATH ?? 'data/desk.db');
const since = new Date(Date.now() - 3 * 864e5).toISOString();
const homes = db.prepare('SELECT * FROM homes WHERE seen_at>? ORDER BY seen_at DESC LIMIT ?').all(since, Number(process.env.ROUND_LIMIT ?? 5));
let sealed = 0;
for (const h of homes) {
  morningNote(db, h);
  const w = weakestTask(listTasks(db, h.id));
  const has = db.prepare("SELECT 1 FROM plan_proposals WHERE home_id=? AND kind='drill' AND status='waiting' AND base_version=?").get(h.id, h.version);
  if (w && !has) try { await rescue(db, h, drillText(w), { kind: 'drill' }); sealed++; } catch (e) { log('drill_failed', { why: e.message }); }
}
// Desks nobody has opened for a month are thrown away, with everything in them.
const gone = db.prepare('DELETE FROM homes WHERE seen_at<?').run(new Date(Date.now() - 30 * 864e5).toISOString()).changes;
db.prepare('DELETE FROM owners WHERE created_at<? AND id NOT IN (SELECT owner_id FROM homes WHERE owner_id IS NOT NULL)').run(new Date(Date.now() - 30 * 864e5).toISOString());
log('round', { homes: homes.length, sealed, gone });
