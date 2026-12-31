// Everything that changes the family's plan. Only these functions write, and only a person can trigger them.
import { tx, readState, writeState, bumpVersion, newId, getHome } from './db.js';
import { applyPlan, checkState, clock, money } from './rules.js';
import { call, status } from './connectors.js';
import { log } from './log.js';

export class Refused extends Error { constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); } }
const now = () => new Date().toISOString();

export function getProposal(db, home, id) {
  const r = db.prepare('SELECT * FROM plan_proposals WHERE home_id=? AND id=?').get(home, id);
  return r ? { id: r.id, crisis: r.crisis, kind: r.kind, status: r.status, base_version: r.base_version, plan: JSON.parse(r.plan), meta: JSON.parse(r.trace), created_at: r.created_at } : null;
}

const pick = (plan, keys) => (Array.isArray(keys) ? plan.actions.filter((a) => keys.includes(a.key)) : plan.actions);

/** What the day would look like with only the ticked changes. Writes nothing. */
export function preview(db, home, id, keys) {
  const p = getProposal(db, home.id, id);
  if (!p) throw new Refused('missing', 'That plan does not exist.');
  const after = applyPlan(readState(db, home.id), pick(p.plan, keys), p.plan.facts);
  return { after: after.tasks, check: checkState(after, home.currency) };
}

const change = (a, before, cur) => {
  const old = before.tasks.find((t) => t.id === a.target_task_id);
  const p = a.proposed;
  if (a.kind === 'cancel') return `Dropped: ${old?.title}`;
  if (a.kind === 'add') return `Added: ${p.title}, ${clock(p.start)}`;
  if (a.kind === 'replace') return `Swapped: ${old?.title} for ${p.title}`;
  if (a.kind === 'message') return `Message drafted for ${p.to}`;
  const bits = [];
  if (p.start !== undefined && p.start !== old?.start) bits.push(`now ${clock(p.start)}`);
  if (p.owner && p.owner !== old?.owner) bits.push(`${p.owner} takes it`);
  if (p.cost !== undefined && p.cost !== old?.cost) bits.push(p.cost ? money(cur, p.cost) : 'costs nothing');
  return `Moved: ${old?.title}${bits.length ? ` (${bits.join(', ')})` : ''}`;
};

function receiptBody({ home, number, revision, crisis, summary, actions, before, after }) {
  const c = checkState(after, home.currency);
  return { title: 'DISASTER AVERTED', number, revision, event: home.event_name, date: home.event_date, crisis, summary,
    lines: actions.map((a) => ({ text: change(a, before, home.currency), why: a.reason })),
    messages: actions.filter((a) => a.kind === 'message').map((a) => a.proposed),
    spend: money(home.currency, c.spend), left: c.left === null ? null : money(home.currency, c.left - c.spend),
    day: after.tasks.map((t) => ({ at: clock(t.start), title: t.title, owner: t.owner })) };
}

export function receiptText(b, status) {
  const rule = '='.repeat(44), thin = '-'.repeat(44);
  return [rule, 'THE HOLIDAY DISASTER DESK', status === 'superseded' ? 'SUPERSEDED BY UNDO' : b.title, rule,
    `Receipt no. ${b.number}   ${b.date}`, b.event, thin, 'WHAT WENT WRONG', b.crisis, thin, 'WHAT CHANGED',
    ...b.lines.map((l) => `* ${l.text}\n  ${l.why}`), thin, 'THE DAY NOW', ...b.day.map((d) => `${d.at.padStart(8)}  ${d.title} (${d.owner})`), thin,
    `Still to pay: ${b.spend}`, b.left === null ? '' : `Left over: ${b.left}`, `Plan version ${b.revision}`, rule, ''].filter((x) => x !== '').join('\n');
}

const queue = (db, home, job, receipt) =>
  db.prepare('INSERT INTO outbox (home_id,job,receipt_id,created_at) VALUES (?,?,?,?)').run(home, job, receipt, now());

/** Applies the ticked actions once. The same key twice gives the same answer, not a second change. */
export function approve(db, home, { proposal_id, actions: keys, idempotency_key }) {
  if (!idempotency_key || String(idempotency_key).length > 80) throw new Refused('bad_request', 'Missing idempotency key.');
  return tx(db, () => {
    const done = db.prepare('SELECT id FROM plan_revisions WHERE home_id=? AND (idempotency_key=? OR proposal_id=?)').get(home.id, idempotency_key, proposal_id);
    if (done) return { revision_id: done.id, repeated: true };
    const p = getProposal(db, home.id, proposal_id);
    if (!p) throw new Refused('missing', 'That plan does not exist.');
    if (p.status !== 'waiting') throw new Refused('closed', 'That plan was already dealt with.');
    if (getHome(db, home.id).version !== p.base_version) throw new Refused('stale', 'Your day changed since Purl made this plan. Ask her again.');
    const chosen = pick(p.plan, keys);
    if (!chosen.length) throw new Refused('empty', 'Tick at least one change first.');
    const before = readState(db, home.id);
    const after = applyPlan(before, chosen, p.plan.facts, () => newId('tsk'));
    const check = checkState(after, home.currency);
    if (!check.ok) throw new Refused('blocked', check.problems.find((x) => x.level === 'block').text, { check });
    writeState(db, home.id, after);
    const version = bumpVersion(db, home.id);
    const rev = newId('rev');
    db.prepare('INSERT INTO plan_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL)').run(rev, home.id, p.id, idempotency_key, p.crisis, p.plan.summary,
      p.plan.motif, JSON.stringify(chosen), JSON.stringify(before), JSON.stringify(after), version, now());
    db.prepare("UPDATE plan_proposals SET status='approved' WHERE id=?").run(p.id);
    db.prepare("UPDATE plan_proposals SET status='stale' WHERE home_id=? AND status='waiting'").run(home.id);
    const number = db.prepare('SELECT COUNT(*) n FROM receipts WHERE home_id=?').get(home.id).n + 1;
    const rcp = newId('rcp');
    const body = receiptBody({ home, number, revision: version, crisis: p.crisis, summary: p.plan.summary, actions: chosen, before, after });
    db.prepare("INSERT INTO receipts (id,home_id,revision_id,number,body,status,created_at) VALUES (?,?,?,?,?,'valid',?)").run(rcp, home.id, rev, number, JSON.stringify(body), now());
    queue(db, home.id, 'upload', rcp);
    log('approved', { revision: rev, proposal: p.id, trace: p.meta.trace, actions: chosen.length });
    return { revision_id: rev, repeated: false };
  });
}

/** Puts back the exact day from before the last approved plan. */
export function undo(db, home, { force = false } = {}) {
  return tx(db, () => {
    const r = db.prepare('SELECT * FROM plan_revisions WHERE home_id=? AND undone_at IS NULL ORDER BY rowid DESC LIMIT 1').get(home.id);
    if (!r) throw new Refused('nothing', 'There is nothing to undo.');
    if (getHome(db, home.id).version !== r.version_after && !force) {
      throw new Refused('edited', 'You edited the day after that plan. Undoing will lose those edits too.');
    }
    writeState(db, home.id, JSON.parse(r.before_state));
    bumpVersion(db, home.id);
    db.prepare('UPDATE plan_revisions SET undone_at=? WHERE id=?').run(now(), r.id);
    db.prepare("UPDATE plan_proposals SET status='stale' WHERE home_id=? AND status='waiting'").run(home.id);
    const rcp = db.prepare("UPDATE receipts SET status='superseded' WHERE revision_id=? RETURNING id").get(r.id);
    if (rcp) queue(db, home.id, 'supersede', rcp.id);
    // Earlier plans can be undone next, so their version has to match the day again.
    db.prepare('UPDATE plan_revisions SET version_after=(SELECT version FROM homes WHERE id=?) WHERE id=(SELECT id FROM plan_revisions WHERE home_id=? AND undone_at IS NULL ORDER BY rowid DESC LIMIT 1)').run(home.id, home.id);
    log('undone', { revision: r.id });
    return { revision_id: r.id };
  });
}

export const listReceipts = (db, home) =>
  db.prepare('SELECT * FROM receipts WHERE home_id=? ORDER BY number DESC').all(home).map((r) => ({ id: r.id, revision_id: r.revision_id, number: r.number,
    status: r.status, body: JSON.parse(r.body), in_box: !!r.box_file_id,
    box: db.prepare('SELECT state FROM outbox WHERE receipt_id=? ORDER BY id DESC LIMIT 1').get(r.id)?.state ?? null }));

export const sweater = (db, home) =>
  db.prepare('SELECT id, motif, crisis, created_at FROM plan_revisions WHERE home_id=? AND undone_at IS NULL ORDER BY rowid').all(home).map((r) => ({ ...r }));

async function boxUpload(name, text, fileId) {
  const form = new FormData();
  form.append('attributes', JSON.stringify(fileId ? { name } : { name, parent: { id: process.env.BOX_FOLDER_ID ?? '0' } }));
  form.append('file', new Blob([text], { type: 'text/plain' }), name);
  const path = fileId ? `/api/2.0/files/${fileId}/content` : '/api/2.0/files/content';
  const r = await call('box', (process.env.BOX_UPLOAD_PREFIX ?? '') + path, { body: form });
  return (await r.json()).entries[0].id;
}

/** Sends waiting receipts to Box. A failure stays queued and is tried again later. */
export async function drainOutbox(db, limit = 5) {
  if (!(await status()).box) return 0;
  const jobs = db.prepare("SELECT * FROM outbox WHERE state='queued' AND tries<8 ORDER BY id LIMIT ?").all(limit);
  let sent = 0;
  for (const j of jobs) {
    const r = db.prepare('SELECT * FROM receipts WHERE id=?').get(j.receipt_id);
    try {
      const superseded = j.job === 'supersede';
      const text = receiptText(JSON.parse(r.body), superseded ? 'superseded' : 'valid');
      const id = await boxUpload(`disaster-averted-${r.id}.txt`, text, r.box_file_id);
      db.prepare('UPDATE receipts SET box_file_id=? WHERE id=?').run(id, r.id);
      db.prepare("UPDATE outbox SET state='sent', tries=tries+1, last_error=NULL WHERE id=?").run(j.id);
      sent++;
    } catch (e) {
      db.prepare('UPDATE outbox SET tries=tries+1, last_error=? WHERE id=?').run(e.message.slice(0, 200), j.id);
      log('box_retry', { job: j.id, why: e.message });
      break;
    }
  }
  return sent;
}

/** The job most likely to ruin the day: costly, long, and resting on one person or shop. */
export function weakestTask(tasks) {
  const open = tasks.filter((t) => !t.locked && !t.paid && !t.hands_off);
  const score = (t) => (t.cost ?? 4000) / 1000 + t.minutes / 15 + (/collect|pick up|airport|deliver/i.test(t.title) ? 6 : 0);
  return open.sort((a, b) => score(b) - score(a))[0] ?? null;
}
export const drillText = (t) => /pick up|airport/i.test(t.title)
  ? `What if “${t.title}” goes wrong and ${t.owner === 'You' ? 'I' : t.owner} cannot make it?`
  : `What if “${t.title}” falls through completely?`;

export function morningNote(db, home) {
  const s = readState(db, home.id);
  const c = checkState(s, home.currency);
  const w = weakestTask(s.tasks);
  const parts = [`${s.tasks.length} jobs on the list, ${money(home.currency, c.spend)} still to pay.`];
  parts.push(c.problems.length ? `I am worried about this: ${c.problems[0].text}` : 'Nothing clashes. I checked twice.');
  if (w) parts.push(`If anything goes wrong today it will be “${w.title}”.`);
  const body = parts.join(' ');
  db.prepare('INSERT INTO notes (home_id, body, created_at) VALUES (?,?,?)').run(home.id, body, now());
  return body;
}
