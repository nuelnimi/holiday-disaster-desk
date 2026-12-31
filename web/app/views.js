// What each screen looks like. These only draw. Everything that changes something is in main.js.
import { esc, clock, hhmm, people, yarnOf, span, plural, longDate, isoDay, minutesNow, cap, sample, cars, TAGS } from './ui.js';
import { bandRows, cloth } from '../knit.js';
import { boardHtml } from './board.js';
import { talkButton } from '../talk.js';

export const money = (S, n) => `${n < 0 ? '-' : ''}${S.currency}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const pics = new Map();
export function strip(motif, st = 6) { const k = `${motif}|${st}`; if (!pics.has(k)) { const c = cloth(bandRows(motif, 12), st * 2, Math.round(st * 1.72)); pics.set(k, `background-image:url(${c.toDataURL()});background-size:${c.width / 2}px ${c.height / 2}px`); } return pics.get(k); }
export const badge = (motif) => { const c = cloth(bandRows(motif, 12), 10, 9); return `<i class="badge" style="background-image:url(${c.toDataURL()})"></i>`; };
const short = (t, n = 44) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}…` : t);
const moment = (S) => S.tasks.find((t) => t.locked);
export const jobs = (S) => S.tasks.filter((t) => !t.locked);
export const nextUp = (S) => jobs(S).filter((t) => !t.done)[0] ?? null;

/** How long there is, in words: [big, small]. */
export function countdown(S) {
  const m = moment(S), days = Math.round((Date.parse(S.event.date) - Date.parse(isoDay())) / 864e5), what = m ? m.title : 'the big moment';
  if (days > 1) return [`${days} days`, 'to go']; if (days === 1) return ['Tomorrow', m ? `${what}, ${clock(m.start)}` : ''];
  if (days < 0) return ['All over', `${plural(-days, 'day')} ago`];
  const left = (m?.start ?? 1140) - minutesNow(); return left > 0 ? [span(left), `until ${clock(m?.start ?? 1140)}`] : ['Now', what];
}
/** One honest sentence about the day, for the bubble. */
export function purlSays(S) {
  const J = jobs(S), left = J.filter((t) => !t.done), bad = S.check.problems.filter((p) => p.level === 'block'), n = nextUp(S), today = S.event.date === isoDay();
  if (S.proposal) return 'I have a plan for you. Have a look and say yes, or no thanks.';
  if (!J.length) return 'A blank day! Type a job, or tell me the messy version and I will sort it out.';
  if (bad.length) return `Something is tangled. ${bad[0].text}`;
  if (!left.length) return `Every job is done. Go and enjoy ${moment(S)?.title.toLowerCase() ?? 'it'}!`;
  if (today && n.start + n.minutes < minutesNow()) return `“${n.title}” should be done by now. Tick it off, or tell me what went wrong.`;
  return `${plural(left.length, 'job')} left and nothing clashes. Next is “${n.title}” at ${clock(n.start)}${n.owner === 'You' ? '' : `, and ${n.owner} has it`}.`;
}

const side = (S, extra = '') => `<aside class="side">${purlCard(S)}${extra}</aside>`;
const panicBtn = '<button class="go red" data-do="ask">Something went wrong</button>';
const who = (S, name) => `<span class="dot" style="--y:${name === 'Everyone' ? '#211d26' : yarnOf(S, name).yarn}">${esc(name)}</span>`;
const meta = (S, t) => [who(S, t.owner), t.minutes && !t.locked ? `<span>${span(t.minutes)}</span>` : '', t.cost === null ? '<button class="link" data-do="edit" data-id="' + t.id + '">add the price</button>' : t.cost ? `<span>${money(S, t.cost)}${t.paid ? ' paid' : ''}</span>` : '', t.tag ? `<span class="tag">${esc(t.tag)}</span>` : ''].filter(Boolean).join(' ');

export function row(S, t, { tick = true, edit = true, now = null } = {}) {
  const late = now !== null && !t.done && !t.locked && t.start + t.minutes < now;
  const knot = t.locked ? '<span class="knot big" aria-hidden="true"></span>' : tick ? `<button class="knot ${t.done ? 'on' : ''}" data-do="tick" data-id="${t.id}" data-k="tick-${t.id}" role="checkbox" aria-checked="${t.done}" aria-label="${esc(t.title)} is done"></button>` : `<span class="knot ${t.done ? 'on' : ''}"></span>`;
  return `<li class="row ${t.done ? 'done' : ''} ${t.locked ? 'fixed' : ''} ${late ? 'late' : ''}"><time>${clock(t.start)}</time><div><span class="tt">${esc(t.title)}</span><div class="mm">${meta(S, t)}${late ? ' <span class="lt">late</span>' : ''}</div></div>${edit ? `<button class="ed" data-do="${t.locked ? 'settings' : 'edit'}" data-id="${t.id}" data-k="ed-${t.id}" aria-label="Edit ${esc(t.title)}">Edit</button>` : '<span></span>'}${knot}</li>`;
}
export function worries(S) {
  const P = S.check.problems.filter((p) => p.rule !== 'price' || p.level === 'block'); if (!P.length) return '';
  return `<ul class="heads" id="worries">${P.map((p) => `<li class="${p.level === 'block' ? 'bad' : ''}"><span>${esc(p.text)}</span><button class="plain sm" data-do="fixthis" data-text="${esc(p.text)}">Ask Purl to fix it</button></li>`).join('')}</ul>`;
}
export function scarf(S, list = jobs(S)) {
  const done = list.filter((t) => t.done).length, k = list.length ? done / list.length : 0, st = strip(S.sweater?.at(-1)?.motif ?? 'heart', 3);
  return `<div class="scarf" style="--k:${k}" role="img" aria-label="${done} of ${list.length} jobs done"><i class="todo" style="${st}"></i><i class="knit" style="${st}"></i><svg class="pins" viewBox="0 0 60 90" aria-hidden="true"><g stroke-linecap="round"><path d="M8 84 48 8" stroke="#b27a32" stroke-width="6"/><path d="M52 84 12 8" stroke="#d9a45a" stroke-width="6"/><circle cx="7" cy="85" r="5" fill="#d81f2a"/><circle cx="53" cy="85" r="5" fill="#d81f2a"/></g></svg></div>`;
}

/** How much of the day each person is carrying. */
function load(S) {
  const P = people(S).map((p) => ({ ...p, list: jobs(S).filter((t) => t.owner === p.name) })), most = Math.max(60, ...P.map((p) => p.list.reduce((n, t) => n + t.minutes, 0)));
  return `<section class="card load"><h2>Who is doing what</h2><ul>${P.map((p) => { const all = p.list.reduce((n, t) => n + t.minutes, 0), done = p.list.filter((t) => t.done); return `<li style="--y:${p.yarn};--a:${all / most};--d:${all ? done.reduce((n, t) => n + t.minutes, 0) / all : 0}"><b>${esc(p.name)}</b><span>${p.list.length ? `${done.length} of ${p.list.length} done` : 'Free'}</span><i><u></u></i></li>`; }).join('')}</ul><a class="link" href="#plan">Move jobs around</a></section>`;
}
export const purlCard = (S, cls = '') => `<div class="purl-card ${cls}"><div class="bubble" role="status" aria-live="polite"><p>${esc(purlSays(S))}</p></div><div class="slot-purl" ${cls === 'bust' ? 'data-crop="bust"' : ''}></div></div>`;

/** Offered once, on a real holiday that is still to come. */
const nudgeCard = (S) => { let no = 0; try { no = localStorage.noNudge; } catch { /* private window */ } return S.sample || no || S.alerts.devices || S.alerts.email_ok || !jobs(S).length || S.event.date < isoDay() ? '' : `<div class="card nudge">${cars.bell}<p><b>Want a reminder before each job?</b><br>Purl can tell you on this device${S.alerts.can_mail ? ' or by email' : ''}.</p><button class="link" data-do="later">Not now</button><button class="go" data-do="reminders">Turn on</button></div>`; };

export function today(S, ui) {
  const J = jobs(S), c = S.check, [big, small] = countdown(S), n = nextUp(S), m = moment(S), isDay = S.event.date === isoDay(), bad = c.problems.filter((p) => p.level === 'block').length, spare = c.left === null ? null : c.left - c.spend;
  const tags = [...new Set(J.map((t) => t.tag).filter(Boolean))], shown = S.tasks.filter((t) => !ui.tag || t.tag === ui.tag || t.locked), done = J.filter((t) => t.done).length;
  const stat = (label, value, note = '', cls = '') => `<div class="${cls}"><dt>${label}</dt><dd>${value}</dd><span>${note}</span></div>`;
  return `<div class="dash"><header class="pagehead"><div><h1>${esc(S.event.name)}</h1><p>${longDate(S.event.date)}</p></div>${J.length ? `<div class="acts"><a class="plain ico" href="#notes">${cars.note}Paste a note</a><a class="plain ico" href="/api/day.ics" download>${cars.cal}Add to calendar</a></div>` : ''}</header>
    ${S.sample ? '<p class="note-bar">This is a made-up family, so press anything. <button class="link" data-do="new">Plan my own holiday</button></p>' : ''}
    <section class="card stats" aria-label="Where things stand"><dl>${stat('Countdown', esc(big), esc(small === 'to go' && m ? `${m.title}, ${clock(m.start)}` : small))}${stat('Jobs done', J.length ? `${done}<small> of ${J.length}</small>` : '0', J.length ? `${Math.round(done / J.length * 100)}%` : 'Add your first job')}${stat('Still to pay', money(S, c.spend), c.spent ? `${money(S, c.spent)} paid` : 'Nothing paid yet')}${spare === null ? stat('Budget', '<button class="link" data-do="budget">Set one</button>', 'Purl will stay inside it') : stat(spare < 0 ? 'Over budget' : 'To spare', money(S, Math.abs(spare)), `<button class="link" data-do="budget">of ${money(S, c.left + c.spent)}</button>`, spare < 0 ? 'bad' : '')}${stat('Problems', bad, bad ? '<a class="link" href="#worries" data-do="see">See below</a>' : 'Nothing clashes', bad ? 'bad' : 'ok')}</dl>${J.length ? scarf(S) : ''}</section>
    <div class="grid"><div class="col">
      ${S.proposal ? '<div class="card wait-plan"><p><b>Purl has a plan for you</b><br>Nothing changes until you say yes.</p><a class="go" href="#fix">Review it</a></div>' : ''}${nudgeCard(S)}${worries(S)}
      <section class="card jobs"><div class="card-h"><h2>Jobs</h2>${tags.length > 1 ? `<div class="tags" role="group" aria-label="Show only">${['', ...tags].map((t) => `<button data-do="tag" data-tag="${esc(t)}" data-k="tag-${esc(t)}" aria-pressed="${ui.tag === t}">${t ? esc(cap(t)) : 'All'}</button>`).join('')}</div>` : ''}</div>
        <form class="quick" data-form="quick"><label class="sr" for="q">Add a job</label><div><input id="q" data-k="q" name="line" autocomplete="off" maxlength="160" placeholder="Add a job, like “${esc(quickHint(S))}”">${talkButton('#q', S.status.hears, '')}<button class="go">Add job</button></div><p class="read" aria-live="polite"></p></form>
        ${J.length ? '' : `<div class="blank"><p><b>Got it all in a messy note?</b><br>Paste it as it is. Purl turns it into jobs and you check them.</p><a class="plain ico" href="#notes">${cars.note}Paste a note</a></div>`}
        <ol class="day">${shown.map((t) => row(S, t, { now: isDay ? minutesNow() : null })).join('')}</ol></section>
      ${J.length ? `<div class="glass">${S.drill ? `<div><b>In case of emergency, break glass</b><span>Purl sealed a plan B in here. ${esc(S.drill.crisis)}</span></div><button class="plain" data-do="smash">Break glass</button>` : '<div><b>Plan B</b><span>Purl can find the weakest job in your day and seal a backup plan before you need it.</span></div><button class="plain" data-do="worry">Make a plan B</button>'}</div>` : ''}
    </div><aside class="rail">${purlCard(S, 'bust')}
      ${n ? `<section class="card next"><small>Next up</small><b>${esc(n.title)}</b><span>${who(S, n.owner)}, ${clock(n.start)}, ${span(n.minutes)}</span><button class="go" data-do="tick" data-id="${n.id}">Mark as done</button></section>` : ''}${J.length ? load(S) : ''}
      ${S.note ? `<div class="sticky">${esc(S.note.body)}<small>Purl’s morning round, ${new Date(S.note.created_at).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}</small></div>` : ''}</aside></div></div>`;
}
export function quickHint(S) { const p = people(S)[1]?.name; return p ? `${p} collects the drinks at 4pm ${sample(S.currency, 30)}` : `Collect the drinks at 4pm ${sample(S.currency, 30)}`; }

export function plan(S, ui) {
  const tags = [...new Set([...jobs(S).map((t) => t.tag).filter(Boolean)])];
  return `<section class="sheet wide"><header class="head row-head"><div><h1>Who does what, when</h1><p>Drag a job along to change the time, or onto somebody else to hand it over. Press an empty spot to add one.</p></div><div class="acts"><button class="plain" data-do="person">Add a person</button><button class="go" data-do="add">Add a job</button></div></header>
    ${worries(S)}${tags.length > 1 ? `<div class="tags" role="group" aria-label="Highlight">${['', ...tags].map((t) => `<button data-do="tag" data-tag="${esc(t)}" data-k="tag-${esc(t)}" aria-pressed="${ui.tag === t}">${t ? esc(cap(t)) : 'Everything'}</button>`).join('')}</div>` : ''}
    <div class="scroll" data-keep="board">${boardHtml(S, ui.tag)}</div></section>`;
}

export function family(S) {
  const P = people(S), A = S.constraints.filter((c) => c.kind === 'allergy'), c = S.check, total = c.left === null ? null : c.left + c.spent, link = S.share ? `${location.origin}/family#${S.share}` : '';
  const hours = (p) => { const h = p.hours?.data; return p.car ? esc(p.car.text) : !h ? 'Free all day' : h.from && h.until ? `Free from ${clock(h.from)} to ${clock(h.until)}` : h.from ? `Free from ${clock(h.from)}` : `Free until ${clock(h.until)}`; };
  return `<div class="two-col"><section class="sheet fam"><header class="head"><h1>Family and rules</h1><p>Purl checks every plan against this page.</p></header>
    <div class="blk"><h2>Who is helping</h2><ul class="ppl">${P.map((p) => { const n = S.tasks.filter((t) => t.owner === p.name); return `<li style="--y:${p.yarn}"><i></i><div><b>${esc(p.name)}</b><span>${n.length ? `${n.filter((t) => t.done).length} of ${plural(n.length, 'job')} done` : 'No jobs yet'}. ${hours(p)}.</span></div><button class="link" data-do="hours" data-name="${esc(p.name)}">Hours</button>${p.rule ? `<button class="link" data-do="unrule" data-id="${p.rule.id}" aria-label="Remove ${esc(p.name)}">Remove</button>` : '<span></span>'}</li>`; }).join('')}</ul>
      <form class="line" data-form="person"><input name="name" data-k="person" maxlength="24" required placeholder="Name" aria-label="Name of a helper" autocomplete="off"><button class="plain">Add</button></form></div>
    <div class="blk"><h2>What nobody may serve</h2>${A.length ? `<ul class="alg">${A.map((a) => `<li><span>${esc(a.text)}</span><button class="link" data-do="unrule" data-id="${a.id}" aria-label="Remove: ${esc(a.text)}">Remove</button></li>`).join('')}</ul>` : '<p class="hint">No allergies yet. If there is one, Purl will never plan that food.</p>'}
      <form class="line" data-form="allergy"><input name="who" data-k="al-who" maxlength="24" required placeholder="Who" aria-label="Who has the allergy" autocomplete="off"><span>cannot have</span><input name="avoid" maxlength="24" required list="avoid" placeholder="nuts" aria-label="What they cannot have" autocomplete="off"><datalist id="avoid"><option>nuts<option>dairy<option>gluten<option>eggs<option>shellfish</datalist><button class="plain">Add</button></form></div>
    <div class="blk"><h2>Money</h2>${total === null ? '<p class="hint">No budget yet. Set one and Purl will never plan past it.</p>' : `<div class="purse" style="--a:${total > 0 ? Math.min(1, c.spent / total) : 1};--b:${total > 0 ? Math.min(1, (c.spent + c.spend) / total) : 1}"><i></i></div><dl class="nums sm"><div><dt>budget</dt><dd>${money(S, total)}</dd></div><div><dt>paid</dt><dd>${money(S, c.spent)}</dd></div><div><dt>still to pay</dt><dd>${money(S, c.spend)}</dd></div><div class="${c.left - c.spend < 0 ? 'bad' : ''}"><dt>${c.left - c.spend < 0 ? 'too much' : 'to spare'}</dt><dd>${money(S, Math.abs(c.left - c.spend))}</dd></div></dl>`}<button class="plain" data-do="budget">${total === null ? 'Set a budget' : 'Change the budget'}</button></div>
    <div class="blk"><h2>A link for the family</h2><p class="hint">They see the jobs and can tick them off on their own phone. They never see your money, your notes or Purl’s plans.</p>${S.share ? `<div class="line"><input readonly value="${esc(link)}" aria-label="Family link" data-do="pick"><button class="go" data-do="copy" data-text="${esc(link)}">Copy</button></div><button class="link" data-do="share" data-on="">Switch the link off</button>` : '<button class="plain" data-do="share" data-on="1">Make a family link</button>'}</div>
    <div class="blk"><h2>What Purl remembers</h2><p class="hint">Prices, habits, who can help. She looks here before she plans.</p><form class="line" data-form="memory"><input name="text" data-k="mem" maxlength="300" required placeholder="Grandma always arrives an hour early" aria-label="Something to remember" autocomplete="off"><button class="plain">Remember</button></form><ul class="knows">${S.memories.map((m) => `<li><div>${esc(m.text)}</div><button data-do="forget" data-id="${m.id}" aria-label="Forget: ${esc(m.text)}">Forget</button></li>`).join('')}</ul></div>
  </section>${side(S)}</div>`;
}

export function sweater(S) {
  const R = S.receipts, motifs = Object.fromEntries([...(S.sweater ?? [])].map((b) => [b.id, b.motif]));
  return `<div class="two-col"><section class="sheet"><header class="head"><h1>Disasters averted</h1><p>${S.sweater.length ? `${plural(S.sweater.length, 'disaster')} knitted into the sweater. Undo takes the last one out again.` : 'Every disaster you get through becomes a row in Purl’s sweater, with a receipt.'}</p></header>
    ${R.length ? `<div class="rolls">${R.map((x, i) => `<div>${i ? '' : '<div class="slot"></div>'}<div class="roll"><article class="paper ${x.status === 'superseded' ? 'void' : ''}" data-id="${x.id}"><h3>Disaster averted</h3><p class="c">Receipt ${x.number}, ${esc(x.body.event)}</p><div class="kn" style="${strip(motifs[x.revision_id] ?? 'star', 4)}"></div><p><b>What went wrong</b><br>${esc(x.body.crisis)}</p><hr><ul>${x.body.lines.map((l) => `<li><b>${esc(l.text)}</b><br>${esc(l.why)}</li>`).join('')}</ul><hr><p class="tot"><span>Still to pay</span><span>${esc(x.body.spend)}</span></p>${x.body.left ? `<p class="tot"><span>Left over</span><span>${esc(x.body.left)}</span></p>` : ''}</article></div><div class="rc-act"><button class="plain" data-do="print" data-id="${x.id}">Print</button><a class="plain" href="/api/receipt/${x.id}.txt" download>Download</a>${x.revision_id === S.sweater.at(-1)?.id ? '<button class="undo" data-do="undo">Oh no, undo</button>' : ''}</div></div>`).join('')}</div>` : `<div class="blank"><p><b>Nothing has gone wrong yet.</b> When it does, press the red button and tell Purl in your own words.</p>${panicBtn}</div>`}
  </section>${side(S, S.sweater.length ? `<ol class="bands">${[...S.sweater].reverse().slice(0, 5).map((b) => `<li><div class="st" style="${strip(b.motif, 5)}"></div><p>${esc(short(b.crisis, 70))}</p></li>`).join('')}</ol><button class="plain" data-do="picture">Save my sweater as a picture</button>` : '')}</div>`;
}

// ---- Purl's plan, waiting for a yes ----
export function stepText(s) {
  if (s.type === 'think') return `${esc(s.text)}…`;
  if (s.type === 'check') return s.ok ? 'Checked money, allergies, clashes and deadlines. All fine.' : `The rules said no: ${esc(s.issues[0])}`;
  if (s.name === 'list_tasks') return `Read ${plural(s.found.length, 'job')} from the list`; if (s.name === 'get_constraints') return `Read ${plural(s.found.length, 'house rule')}`; if (s.name === 'get_previous_plan') return 'Looked at the last plan';
  return `Remembered ${plural(s.found.length, 'thing')} about “${esc(s.query)}”${s.degraded ? ' (Pinecone did not answer, so she used her notebook)' : s.via === 'pinecone' ? ' with Pinecone' : ''}`;
}
export function fix(S, ui) {
  const p = ui.plan, off = ui.off, check = ui.check; if (!p || !check) return '';
  const A = p.plan.actions, evid = (a) => { const src = a.source_ids.map((id) => p.plan.sources[id]).filter(Boolean); return src.length || a.assumptions.length ? `<div class="ev">${src.map((s) => `<button type="button" data-do="ev" aria-expanded="false" data-full="${esc(s.text)}">${{ memory: 'Remembered', rule: 'House rule', task: 'On the list' }[s.kind]}: ${esc(short(s.text, 40))}</button>`).join('')}${a.assumptions.map((x) => `<span class="ass">Guess: ${esc(x)}</span>`).join('')}</div>` : ''; };
  const item = (a) => {
    const t = S.tasks.find((x) => x.id === a.target_task_id), q = a.proposed, on = !off.has(a.key), tick = `<label class="sw"><input class="tick" type="checkbox" data-pick="${a.key}" data-k="pick-${a.key}" ${on ? 'checked' : ''}><span class="sr">Include this change</span></label>`;
    if (a.kind === 'cancel') return [t?.start ?? 0, `<li class="chg cut ${on ? '' : 'off'}"><div class="was"><time>${clock(t?.start ?? 0)}</time><b>${esc(t?.title)}</b></div><div class="is"><b>Dropped</b></div>${tick}<p class="why">${esc(a.reason)}</p>${evid(a)}</li>`];
    const n = { owner: 'You', ...(t ?? {}), ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)) }; if (a.kind === 'replace') n.cost = q.cost;
    const cost = (x) => (x.cost === null || x.cost === undefined ? 'price unknown' : x.cost ? money(S, x.cost) : 'free');
    return [n.start, `<li class="chg ${on ? '' : 'off'}">${t ? `<div class="was"><time>${clock(t.start)}</time><b>${esc(t.title)}</b><span>${esc(t.owner)}, ${cost(t)}</span></div>` : '<div class="was"><b>New job</b></div>'}<div class="is"><time>${clock(n.start)}</time><b>${esc(n.title)}</b><span>${who(S, n.owner)}, ${cost(n)}</span></div>${tick}<p class="why">${esc(a.reason)}</p>${evid(a)}</li>`];
  };
  const list = A.filter((a) => a.kind !== 'message').map(item).sort((a, b) => a[0] - b[0]), msgs = A.filter((a) => a.kind === 'message'), blocks = check.problems.filter((x) => x.level === 'block'), heads = [...p.plan.questions, ...p.plan.warnings, ...check.problems.filter((x) => x.level === 'warn').map((x) => x.text)], n = A.length - off.size, same = S.tasks.filter((t) => !A.some((a) => a.target_task_id === t.id)), spare = check.left === null ? null : check.left - check.spend;
  return `<div class="two-col"><section class="sheet"><header class="head"><h1>Here is the plan</h1><p>What went wrong: ${esc(p.crisis)}</p></header>
    <ol class="chgs">${list.map((x) => x[1]).join('')}</ol>
    ${msgs.map((a) => `<div class="msg"><b>A message for ${esc(a.proposed.to)}, for you to send</b><p>${esc(a.proposed.body)}</p><button class="plain sm" data-do="copy" data-text="${esc(a.proposed.body)}">Copy it</button></div>`).join('')}
    <ul class="heads">${blocks.map((x) => `<li class="bad"><span>${esc(x.text)}</span></li>`).join('')}${heads.slice(0, 5).map((h) => `<li><span>${esc(h)}</span></li>`).join('')}</ul>
    <details class="work"><summary>${plural(same.length, 'job')} stay${same.length === 1 ? 's' : ''} the same</summary><ol>${same.map((t) => `<li>${clock(t.start)}, ${esc(t.title)}</li>`).join('')}</ol></details>
    <details class="work"><summary>Show her working (${plural(Math.max(1, Math.round(p.meta.ms / 1000)), 'second')})</summary><ol>${p.meta.steps.filter((s) => s.type !== 'think').map((s) => `<li>${stepText(s)}</li>`).join('')}</ol></details>
    <div class="decide"><p>${check.ok ? `<b>${plural(n, 'change')}</b><br>${money(S, check.spend)} to pay${spare === null ? '' : `, ${money(S, spare)} to spare`}` : `<b>Not like this</b><br>${esc(blocks[0]?.text ?? '')}`}</p><button class="plain" data-do="dismiss">No thanks</button><button class="go" data-do="approve" ${check.ok && n ? '' : 'disabled'}>Save the holiday</button></div>
  </section><aside class="side"><div class="purl-card"><div class="bubble" role="status"><p>${esc(p.plan.summary)}${S.status.deepgram ? ' <button class="plain sm" data-do="speak">Say it</button>' : ''}</p></div><div class="slot-purl"></div></div></aside></div>`;
}

// ---- starting ----
export { homeCurrency } from './money.js';
export function notes(S, ui) {
  const d = ui.draft;
  if (!d) return `<div class="two-col"><section class="sheet"><header class="head"><h1>Tell Purl the messy version</h1><p>Type it or say it, the way it is in your head. She turns it into jobs, and nothing is saved until you have checked them.</p></header>
    <form class="messy" data-form="draft"><textarea id="messy" name="text" data-k="messy" rows="9" maxlength="3000" required aria-label="Your messy plan" placeholder="Turkey in the oven by 11, it takes 4 hours. Someone has to get Grandma from the station at 3, probably Tunde. The cake is ${esc(sample(S.currency, 40))} from the bakery and they close at 2. House needs a clean, and the lights are still in a box…">${esc(ui.messy ?? '')}</textarea><p class="err" role="alert"></p><div class="under"><button class="go">Turn it into jobs</button>${talkButton('#messy', S.status.hears)}<a class="link" href="#today">I will add them myself</a></div></form></section>${side(S)}</div>`;
  const P = people(S).map((p) => p.name), names = [...new Set([...P, ...d.people, ...d.jobs.map((j) => j.owner)])];
  return `<div class="two-col"><section class="sheet"><header class="head"><h1>Did she get it right?</h1><p>Fix anything that is wrong, untick what you do not want, then save.</p></header>
    <form data-form="keep"><ul class="drafts">${d.jobs.map((j, i) => `<li><input type="checkbox" class="tick" name="on${i}" checked aria-label="Keep this job"><input type="time" name="start${i}" value="${j.start}" required aria-label="Time" class="${j.guessed ? 'guess' : ''}"><input name="title${i}" value="${esc(j.title)}" required maxlength="90" aria-label="Job"><select name="owner${i}" aria-label="Who">${names.map((n) => `<option ${n === j.owner ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><span class="price"><i>${esc(S.currency)}</i><input type="number" min="0" inputmode="numeric" name="cost${i}" value="${j.cost ?? ''}" placeholder="price" aria-label="Price"></span></li>`).join('')}</ul>
    ${d.jobs.some((j) => j.guessed) ? '<p class="hint">Times in yellow are Purl’s guess, because the note did not say.</p>' : ''}
    ${d.allergies.length || d.remember.length ? `<div class="also"><b>She will also remember</b><ul>${d.allergies.map((a) => `<li>${esc(a.who)} cannot have ${esc(a.avoid)}</li>`).join('')}${d.remember.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
    <p class="err" role="alert"></p><div class="under"><button class="go">Save these jobs</button><button class="link" type="button" data-do="redraft">Change my note</button></div></form></section>${side(S)}</div>`;
}

// ---- what the family sees through the link ----
export function guest(F, ui) {
  const S = { ...F, constraints: [], currency: '', sweater: [], check: { problems: [] } }, names = people(S).map((p) => p.name).filter((n) => F.tasks.some((t) => t.owner === n)), list = F.tasks.filter((t) => !ui.me || t.owner === ui.me || t.locked), [big, small] = countdown(S);
  return `<div class="two-col"><section class="sheet"><header class="head"><h1>${esc(F.event.name)}</h1><p>${longDate(F.event.date)}. ${esc(big)}${/days|h|min/.test(big) && !/^T/.test(big) ? ' ' : ', '}${esc(small)}.</p></header>${scarf(S)}
    <div class="tags" role="group" aria-label="Show jobs for">${['', ...names].map((n) => `<button data-do="me" data-name="${esc(n)}" data-k="me-${esc(n)}" aria-pressed="${(ui.me ?? '') === n}">${n === 'You' ? 'The host' : n ? esc(n) : 'Everyone'}</button>`).join('')}</div>
    ${F.allergies.length ? `<ul class="heads">${F.allergies.map((a) => `<li><span>${esc(a)}.</span></li>`).join('')}</ul>` : ''}
    <ol class="day">${list.map((t) => row(S, { ...t, cost: 0, owner: t.owner === 'You' ? 'The host' : t.owner }, { edit: false, now: F.event.date === isoDay() ? minutesNow() : null })).join('')}</ol></section>
    <aside class="side"><div class="purl-card"><div class="bubble" role="status"><p>Tick a job when it is done. The whole family sees it.</p></div><div class="slot-purl"></div></div></aside></div>`;
}
export { TAGS, hhmm };
