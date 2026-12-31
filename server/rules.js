// Plain rules, no AI. The model proposes; this file decides whether a plan is allowed.
export const ACTION_KINDS = ['reschedule', 'replace', 'cancel', 'add', 'message'];
export const MOTIFS = ['plane', 'cake', 'snowflake', 'tree', 'gift', 'car', 'bulb', 'turkey', 'house', 'heart', 'clock', 'star', 'fire', 'phone'];

export const parseTime = (s) => {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(s ?? ''));
  if (!m) return null;
  const v = +m[1] * 60 + +m[2];
  return +m[1] < 24 && +m[2] < 60 ? v : null;
};
export const clock = (min) => {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const money = (cur, n) => `${cur}${Math.round(n).toLocaleString('en-US')}`;

const ALLERGENS = {
  nuts: ['nut', 'nuts', 'peanut', 'peanuts', 'groundnut', 'groundnuts', 'almond', 'almonds', 'cashew', 'cashews', 'walnut', 'walnuts',
    'pecan', 'pecans', 'hazelnut', 'hazelnuts', 'pistachio', 'pistachios', 'praline', 'marzipan', 'nutella', 'frangipane', 'macaron', 'macarons'],
  dairy: ['milk', 'cheese', 'butter', 'cream', 'yoghurt', 'yogurt', 'custard'],
  gluten: ['wheat', 'flour', 'bread', 'pastry', 'cake', 'pasta'],
  eggs: ['egg', 'eggs', 'meringue', 'mayonnaise'],
  shellfish: ['shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish'],
};

/** Finds a forbidden ingredient in text, ignoring "nut-free", "no nuts", "without nuts". */
export function findAllergen(text, avoid) {
  const words = ALLERGENS[avoid] ?? [avoid];
  const clean = text.toLowerCase()
    .replace(/\b(?:no|without|avoid|free of|zero)\s+(?:any\s+)?[a-z]+(?:\s*(?:,|or|and)\s*[a-z]+)*/g, ' ')
    .replace(/\b[a-z]+[- ]free\b/g, ' ');
  return words.find((w) => new RegExp(`\\b${w.replace(/[^a-z]/g, '')}\\b`).test(clean)) ?? null;
}

/** Applies chosen actions and stated facts to a copy of the state. Pure: writes nothing. */
export function applyPlan(state, actions, facts = [], idFor = (i) => `tsk_new_${i}`) {
  const tasks = state.tasks.map((t) => ({ ...t }));
  const constraints = state.constraints.map((c) => ({ ...c, data: { ...c.data } }));
  for (const f of facts) {
    if (f.key !== 'budget_left') continue;
    const b = constraints.find((c) => c.kind === 'budget');
    if (b) { b.data.left = f.value; b.text = f.text; }
    else constraints.push({ id: 'con_budget', kind: 'budget', text: f.text, data: { left: f.value } });
  }
  actions.forEach((a, i) => {
    const at = tasks.findIndex((t) => t.id === a.target_task_id);
    const p = a.proposed;
    if (a.kind === 'cancel' && at >= 0) tasks.splice(at, 1);
    if ((a.kind === 'reschedule' || a.kind === 'replace') && at >= 0) {
      const old = tasks[at];
      tasks[at] = { ...old, title: p.title ?? old.title, start: p.start ?? old.start, minutes: p.minutes ?? old.minutes,
        cost: a.kind === 'replace' ? p.cost : (p.cost ?? old.cost), owner: p.owner ?? old.owner,
        food: p.food ?? old.food, note: p.note ?? old.note, paid: a.kind === 'replace' ? false : old.paid };
    }
    if (a.kind === 'add') tasks.push({ id: idFor(a.key ?? i), title: p.title, start: p.start, minutes: p.minutes ?? 30, cost: p.cost,
      owner: p.owner ?? 'You', food: !!p.food, hands_off: false, locked: false, paid: false, note: p.note ?? '' });
  });
  tasks.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  return { tasks, constraints };
}

/** Every problem in a state. `block` stops approval, `warn` is shown but allowed. */
export function checkState(state, currency = '₦') {
  const { tasks, constraints } = state;
  const out = [];
  const add = (level, rule, text, ids = []) => out.push({ level, rule, text, ids });
  const budget = constraints.find((c) => c.kind === 'budget');
  const open = tasks.filter((t) => !t.paid), ahead = tasks.filter((t) => !t.done);
  const spent = tasks.reduce((n, t) => n + (t.paid ? t.cost ?? 0 : 0), 0);
  const spend = open.reduce((n, t) => n + (t.cost ?? 0), 0);
  if (budget && spend > budget.data.left) {
    add('block', 'budget', budget.data.left < 0 ? `You have spent ${money(currency, -budget.data.left)} more than your budget.` : `This costs ${money(currency, spend)} and you have ${money(currency, budget.data.left)}. That is ${money(currency, spend - budget.data.left)} too much.`, [budget.id]);
  }
  for (const t of open) if (!t.done) if (t.cost === null || t.cost === undefined) add('warn', 'price', `No known price for “${t.title}”. Check it before you buy.`, [t.id]);
  for (const c of constraints.filter((x) => x.kind === 'allergy')) {
    for (const t of ahead.filter((x) => x.food)) {
      const hit = findAllergen(`${t.title} ${t.note}`, c.data.avoid);
      if (hit) add('block', 'allergy', `“${t.title}” mentions ${hit}. ${c.text}.`, [t.id, c.id]);
    }
  }
  const dl = constraints.find((c) => c.kind === 'deadline');
  if (dl) for (const t of ahead) if (!t.locked && t.start + t.minutes > dl.data.by && t.start <= dl.data.by) {
    add('block', 'deadline', `“${t.title}” finishes at ${clock(t.start + t.minutes)}, after the ${clock(dl.data.by)} deadline.`, [t.id, dl.id]);
  }
  for (const c of constraints.filter((x) => x.kind === 'window')) {
    for (const t of ahead.filter((x) => x.owner === c.data.owner && !x.locked && (!c.data.words || c.data.words.some((w) => x.title.toLowerCase().includes(w))))) {
      if (t.start < (c.data.from ?? 0)) add('block', 'window', `“${t.title}” starts at ${clock(t.start)}. ${c.text}.`, [t.id, c.id]);
      else if (t.start + t.minutes > (c.data.until ?? 1440)) add('block', 'window', `“${t.title}” ends at ${clock(t.start + t.minutes)}. ${c.text}.`, [t.id, c.id]);
    }
  }
  const busy = ahead.filter((t) => !t.hands_off && t.owner !== 'Everyone');
  for (let i = 0; i < busy.length; i++) for (let j = i + 1; j < busy.length; j++) {
    const a = busy[i], b = busy[j];
    if (a.owner === b.owner && a.start < b.start + b.minutes && b.start < a.start + a.minutes) {
      add('block', 'overlap', `${a.owner === 'You' ? 'You are' : `${a.owner} is`} booked twice: “${a.title}” and “${b.title}”.`, [a.id, b.id]);
    }
  }
  return { problems: out, spend, spent, left: budget?.data.left ?? null, ok: !out.some((p) => p.level === 'block') };
}

const str = (v, max) => {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (s.length <= max) return s || null;
  const cut = s.slice(0, max - 1), end = Math.max(cut.lastIndexOf('. ') + 1, 0);
  return end > max * 0.5 ? cut.slice(0, end) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
};
const list = (v, n, max) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);

/** A price counts only if one record states that number and is about that thing. A trifle's price is not a stir fry's. */
const COMMON = new Set(['make', 'home', 'made', 'from', 'with', 'collect', 'pick', 'prepare', 'quick', 'instead', 'ready', 'fresh', 'your', 'some', 'dish', 'dinner', 'dessert', 'food', 'cost', 'left', 'have', 'last', 'year', 'that', 'this', 'minutes', 'and', 'for', 'the', 'buy', 'get', 'at']);
const words = (s) => (String(s).toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.replace(/s$/, ''));
const about = (title, text) => { const w = new Set(words(title)); return words(text).some((x) => w.has(x)); };
const plain = (t) => String(t).replace(/(\d)[,\s](?=\d{3}\b)/g, '$1');
export function priceIsStated(cost, title, texts) {
  return texts.some((t) => (plain(t).match(/\d+/g) ?? []).includes(String(cost)) && about(title, t));
}

/** Turns whatever the model wrote into a safe plan, or explains what is wrong with it. */
export function validatePlan(raw, { state, crisis, seen, currency, now = null }) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { errors: ['The plan was not a JSON object.'] };
  const ids = new Set(state.tasks.map((t) => t.id));
  const actions = [];
  const touched = new Set();
  for (const [i, a] of (Array.isArray(raw.actions) ? raw.actions : []).slice(0, 10).entries()) {
    const n = `Action ${i + 1}`;
    if (!ACTION_KINDS.includes(a?.kind)) { errors.push(`${n}: unknown kind "${a?.kind}".`); continue; }
    const needs = ['reschedule', 'replace', 'cancel'].includes(a.kind);
    if (needs && !ids.has(a.target_task_id)) { errors.push(`${n}: target_task_id "${a.target_task_id}" does not exist.`); continue; }
    if (needs && state.tasks.find((t) => t.id === a.target_task_id).locked) { errors.push(`${n}: that task is locked and cannot change.`); continue; }
    if (needs && state.tasks.find((t) => t.id === a.target_task_id).done) { errors.push(`${n}: that job is already done and cannot change.`); continue; }
    if (needs && touched.has(a.target_task_id)) { errors.push(`${n}: two actions change ${a.target_task_id}. Use one.`); continue; }
    if (needs) touched.add(a.target_task_id);
    const p = a.proposed ?? {};
    const start = p.start === undefined || p.start === null ? null : parseTime(p.start);
    if (p.start && start === null) errors.push(`${n}: start must look like "14:30".`);
    if (now !== null && start !== null && start < now) errors.push(`${n}: it is already ${hhmm(now)}, so nothing can start at ${p.start}.`);
    if (a.kind === 'add' && (start === null || !str(p.title, 90))) { errors.push(`${n}: a new task needs a title and a start time.`); continue; }
    if (a.kind === 'reschedule' && start === null && !p.owner) { errors.push(`${n}: a reschedule needs a new start or owner.`); continue; }
    if (a.kind === 'replace' && !str(p.title, 90)) { errors.push(`${n}: a replacement needs a title.`); continue; }
    if (a.kind === 'message' && (!str(p.to, 40) || !str(p.body, 400))) { errors.push(`${n}: a message needs "to" and "body".`); continue; }
    let cost = Number.isFinite(p.cost) && p.cost >= 0 ? Math.round(p.cost) : null;
    const source_ids = [...new Set(list(a.source_ids, 6, 40))];
    const fake = source_ids.filter((s) => !seen.has(s));
    if (fake.length) errors.push(`${n}: source_ids ${fake.join(', ')} were never returned by a tool.`);
    const real = source_ids.filter((s) => seen.has(s));
    if (a.kind !== 'message' && a.kind !== 'cancel' && cost > 0 && !real.length) errors.push(`${n}: a price needs a source_id that states it, or use null.`);
    const old = state.tasks.find((t) => t.id === a.target_task_id);
    if (cost > 0 && real.length && !(a.kind === 'reschedule' && cost === old?.cost)) {
      const what = p.title ?? old?.title ?? '', says = ([, r]) => priceIsStated(cost, what, [`${r?.text ?? ''} ${r?.cost ?? ''}`]);
      const proof = [...seen].filter(says).map(([id]) => id);
      if (proof.length && !proof.some((id) => real.includes(id))) real.push(proof[0]); // she knew it, she just forgot to say where from
      if (!proof.length && !priceIsStated(cost, what, [crisis])) cost = null; // shown as unknown, never guessed
    }
    const cited = real.map((s) => seen.get(s)?.text ?? '');
    if (cost === null && (a.kind === 'replace' || a.kind === 'add')) { // a price she was told is filled in, not left out
      const known = cited.filter((t) => about(p.title, t)).map((t) => plain(t).split(currency)[1]?.match(/^\d+/)?.[0]).find(Boolean);
      if (known) cost = Number(known);
    }
    if (cost !== null && old?.cost > cost && ['reschedule', 'replace'].includes(a.kind)) {
      const who = `${p.owner ?? ''} ${p.title ?? old.title}`;
      const ok = cost === 0 ? cited.some((t) => /\b(free|nothing)\b/i.test(t) && about(who, t)) : priceIsStated(cost, p.title ?? old.title, [...cited, crisis]);
      if (!ok) errors.push(`${n}: “${old.title}” costs ${money(currency, old.cost)}. It cannot become ${money(currency, cost)} unless a memory you cite says so.`);
    }
    const clean = { title: str(p.title, 90) ?? undefined, start: start ?? undefined,
      minutes: Number.isFinite(p.minutes) ? Math.min(600, Math.max(5, Math.round(p.minutes))) : undefined,
      owner: str(p.owner, 24) ?? undefined, food: typeof p.food === 'boolean' ? p.food : undefined, note: str(p.note, 160) ?? undefined,
      cost: a.kind === 'reschedule' ? (cost ?? undefined) : cost };
    actions.push({ key: `a${i + 1}`, kind: a.kind, target_task_id: needs ? a.target_task_id : null,
      proposed: a.kind === 'message' ? { to: str(p.to, 40), body: String(p.body).trim().slice(0, 400) } : clean,
      reason: str(a.reason, 220) ?? 'No reason given.', source_ids: real, assumptions: list(a.assumptions, 3, 140) });
  }
  const facts = [];
  const flat = (s) => s.toLowerCase().replace(/[\s,]+/g, '');
  for (const f of Array.isArray(raw.facts) ? raw.facts.slice(0, 4) : []) {
    if (f?.key !== 'budget_left' || !Number.isFinite(f.value) || f.value < 0) continue;
    if (!/\d{3}/.test(flat(crisis))) continue; // they said nothing about money, so the saved amount stands
    const quote = str(f.quote, 120);
    if (!quote || !flat(crisis).includes(flat(quote)) || !flat(quote).includes(String(Math.round(f.value)))) {
      errors.push('facts: budget_left must quote the exact words and number from the crisis.'); continue;
    }
    facts.push({ key: 'budget_left', value: Math.round(f.value), quote, text: `${money(currency, f.value)} left to spend` });
  }
  if (!actions.length && !list(raw.questions, 3, 160).length) errors.push('The plan has no actions and no questions.');
  return { errors, plan: { summary: str(raw.summary, 260) ?? 'Here is what I would do.', motif: MOTIFS.includes(raw.motif) ? raw.motif : 'star',
    facts, actions, warnings: list(raw.warnings, 4, 240), questions: list(raw.questions, 3, 160) } };
}
