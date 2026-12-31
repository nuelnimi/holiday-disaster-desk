// The working desk. Shows the day, the plan on top of it, and asks before anything changes.
import gsap from 'gsap';
import { get, post, crisis, desk } from './api.js';
desk.demo = true;
import { bandRows, cloth } from './knit.js';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clock = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m % 1440 < 720 ? 'am' : 'pm'}`;
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const EGS = [['Aunt Ruth is early', 'Aunt Ruth arrives at 3 p.m. instead of 6 p.m.; the dessert shop is sold out; I have ₦20,000 left.'], ['The turkey is burnt', 'The turkey is completely burnt and it is already 2 pm. Uncle Femi is bringing three friends.'], ['The power is out', 'The power went out at noon, the turkey is still raw, and Tunde has crashed the car. He is fine.']];
const short = (t) => (t.length > 40 ? `${t.slice(0, 40).replace(/\s+\S*$/, '')}…` : t);
const strip = (motif, st = 6) => { const c = cloth(bandRows(motif, 12), st * 2, Math.round(st * 1.72)); return `background-image:url(${c.toDataURL()});background-size:${c.width / 2}px ${c.height / 2}px`; };

export function createDesk({ purl, world, onState }) {
  let S = null, plan = null, off = new Set(), check = null, busy = false, voice = false;
  const day = $('#p-day'), mem = $('#p-mem'), rec = $('#p-rec'), bubble = $('.bubble'), foot = $('.foot'), form = $('.ask'), box = $('#crisis');
  const money = (n) => `${S.currency}${Math.round(n).toLocaleString('en-US')}`;
  const say = (html, bad = false) => { bubble.classList.toggle('bad', bad); bubble.innerHTML = `<p>${html}</p>`; };
  const oops = (e) => { say(esc(e.message), true); purl.setMood('oops'); };

  function tab(name, focus) { for (const t of ['day', 'mem', 'rec']) { const b = $(`#t-${t}`), on = t === name; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(`#p-${t}`).hidden = !on; if (on && focus) b.focus(); } }
  $('.tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) tab(b.id.slice(2)); });
  $('.tabs').addEventListener('keydown', (e) => { const o = ['day', 'mem', 'rec'], i = o.findIndex((t) => $(`#t-${t}`).tabIndex === 0), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) tab(o[(i + d + 3) % 3], true); });

  const gauge = (c) => { const left = c.left ?? 0, k = left ? Math.min(1, c.spend / left) : 1; return `<div class="gauge ${c.spend > left ? 'over' : ''}"><b>${money(c.spend)}</b> to pay, out of <b>${money(left)}</b><button data-act="budget">Change</button><div class="mt"><i style="transform:scaleX(${k})"></i></div></div>`; };
  const meta = (t) => [t.owner, t.locked ? 'fixed' : null, t.cost === null ? 'price unknown' : t.cost ? money(t.cost) : null, t.paid ? 'paid' : null].filter(Boolean).map(esc).join(' · ');
  const ev = (a) => { const src = a.source_ids.map((id) => plan.plan.sources[id]).filter(Boolean); return src.length || a.assumptions.length ? `<div class="ev">${src.map((s) => `<button type="button" aria-expanded="false" data-ev="${esc(s.text)}">${{ memory: 'Remembered', rule: 'House rule', task: 'On the list' }[s.kind]}: ${esc(short(s.text))}</button>`).join('')}${a.assumptions.map((x) => `<span class="ass">Guess: ${esc(x)}</span>`).join('')}</div>` : ''; };
  const tick = (a) => `<input class="tick" type="checkbox" data-key="${a.key}" ${off.has(a.key) ? '' : 'checked'} aria-label="Include this change">`;
  const plain = (t, dim) => `<li class="row ${dim ? 'dim' : ''}"><time>${clock(t.start)}</time><div><span class="tt">${esc(t.title)}</span><div class="mm">${meta(t)}</div></div>${dim || t.locked ? '<span></span>' : `<button class="ed" data-edit="${t.id}" aria-label="Edit ${esc(t.title)}">Edit</button>`}</li>`;
  function changed(a) {
    const t = S.tasks.find((x) => x.id === a.target_task_id), p = a.proposed, cls = `row chg ${off.has(a.key) ? 'off' : ''} ${a.kind === 'cancel' ? 'cut' : ''}`;
    if (a.kind === 'cancel') return [t.start, `<li class="${cls}"><time>${clock(t.start)}</time><div><span class="tt"><del>${esc(t.title)}</del></span><div class="mm">Dropped</div></div>${tick(a)}<p class="why">${esc(a.reason)}</p>${ev(a)}</li>`];
    const start = p.start ?? t?.start, moved = t && start !== t.start, swap = a.kind === 'replace', n = { ...(t ?? { owner: 'You' }), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) }; if (swap) n.cost = p.cost;
    const who = t && n.owner !== t.owner ? `<del>${esc(t.owner)}</del> ` : '', cost = t && (n.cost ?? null) !== (t.cost ?? null) && t.cost ? ` <del>${money(t.cost)}</del>` : '';
    return [start, `<li class="${cls}"><time>${moved ? `<del>${clock(t.start)}</del>` : ''}${clock(start)}</time><div><span class="tt">${swap && p.title !== t.title ? `<del>${esc(t.title)}</del><br>` : ''}${esc(n.title)}</span><div class="mm">${a.kind === 'add' ? 'New job · ' : ''}${who}${meta(n)}${cost}</div></div>${tick(a)}<p class="why">${esc(a.reason)}</p>${ev(a)}</li>`];
  }

  function drawDay() {
    if (plan) {
      const hit = new Set(plan.plan.actions.map((a) => a.target_task_id)), rows = [...S.tasks.filter((t) => !hit.has(t.id)).map((t) => [t.start, plain(t, true)]), ...plan.plan.actions.filter((a) => a.kind !== 'message').map(changed)].sort((a, b) => a[0] - b[0]);
      const msgs = plan.plan.actions.filter((a) => a.kind === 'message'), blocks = check.problems.filter((p) => p.level === 'block'), heads = [...plan.plan.questions, ...plan.plan.warnings, ...check.problems.filter((p) => p.level === 'warn').map((p) => p.text)], n = plan.plan.actions.length - off.size;
      day.innerHTML = `${gauge(check)}<ol class="day">${rows.map((r) => r[1]).join('')}</ol>${msgs.map((a) => `<div class="msg"><b>A message for ${esc(a.proposed.to)}, for you to send</b><p>${esc(a.proposed.body)}</p><button class="plain" data-copy="${esc(a.proposed.body)}">Copy it</button></div>`).join('')}
        <ul class="heads">${blocks.map((p) => `<li class="bad">${esc(p.text)}</li>`).join('')}${heads.slice(0, 5).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>${working(plan)}
        <div class="decide"><p>${check.ok ? `<b>${n} change${n === 1 ? '' : 's'}</b><br>Nothing has happened yet.` : `<b>Not like this</b><br>${esc(blocks[0].text)}`}</p><button class="plain" data-act="dismiss">No thanks</button><button class="go" data-act="approve" ${check.ok && n ? '' : 'disabled'}>Save the holiday</button></div>`;
      return;
    }
    const probs = S.check.problems, note = S.note ? `<div class="sticky">${esc(S.note.body)}<small>Purl’s round, ${new Date(S.note.created_at).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })}</small></div>` : '';
    day.innerHTML = `${note}${gauge(S.check)}<ol class="day">${S.tasks.map((t) => plain(t)).join('') || '<li class="row"><span></span><div>No jobs yet. Add the first one.</div></li>'}</ol>${probs.length ? `<ul class="heads">${probs.map((p) => `<li class="${p.level === 'block' ? 'bad' : ''}">${esc(p.text)}</li>`).join('')}</ul>` : ''}
      <div class="addrow"><button class="plain" data-act="add">Add a job</button></div>
      <div class="glass">${S.drill ? `<div><b>In case of emergency, break glass</b><span>Purl sealed a plan B in here. ${esc(S.drill.crisis)}</span></div><button class="plain" data-act="smash">Break glass</button>` : `<div><b>In case of emergency</b><span>Purl can find the weakest job in your day and seal a plan B before you need it.</span></div><button class="plain" data-act="worry" ${busy ? 'disabled' : ''}>Worry for me</button>`}</div>`;
  }
  const working = (p) => `<details class="work"><summary>Show her working (${(p.meta.ms / 1000).toFixed(0)} seconds)</summary><ol>${p.meta.steps.filter((s) => s.type !== 'think').map((s) => `<li>${stepText(s)}</li>`).join('')}</ol></details>`;
  function stepText(s) {
    if (s.type === 'think') return `${esc(s.text)}…`;
    if (s.type === 'check') return s.ok ? 'Checked money, allergies, clashes and deadlines. All fine.' : `The rules said no: ${esc(s.issues[0])}`;
    if (s.name === 'list_tasks') return `Read ${s.found.length} jobs from the list`; if (s.name === 'get_constraints') return `Read ${s.found.length} house rules`; if (s.name === 'get_previous_plan') return 'Looked at the last plan';
    return `Remembered ${s.found.length} thing${s.found.length === 1 ? '' : 's'} about “${esc(s.query)}”${s.degraded ? ' (Pinecone did not answer, so she used her notebook)' : s.via === 'pinecone' ? ' with Pinecone' : ''}`;
  }
  function drawMem() {
    mem.innerHTML = `<p class="hint">Tell Purl things worth remembering. She looks here before she plans.</p><form class="tell"><input aria-label="Something to remember" maxlength="300" placeholder="Grandma always arrives an hour early" autocomplete="off"><button class="go">Remember</button></form><ul class="knows">${S.memories.map((m) => `<li><div>${esc(m.text)}<small>${esc(m.tag)}</small></div><button data-forget="${m.id}" aria-label="Forget: ${esc(m.text)}">Forget</button></li>`).join('')}</ul>`;
  }
  function drawRec(print) {
    const r = S.receipts; if (!r.length) { rec.innerHTML = '<p class="hint">No receipts yet. Fix a disaster and one prints here.</p>'; return; }
    rec.innerHTML = r.map((x, i) => `${i ? '' : '<div class="slot"></div>'}<div class="roll"><article class="paper ${x.status === 'superseded' ? 'void' : ''}" data-id="${x.id}"><h3>Disaster averted</h3><p class="c">Receipt ${x.number}, ${esc(x.body.event)}</p><div class="kn" style="${strip(S.motifs?.[x.revision_id] ?? 'star', 4)}"></div><p><b>What went wrong</b><br>${esc(x.body.crisis)}</p><hr><ul>${x.body.lines.map((l) => `<li><b>${esc(l.text)}</b><br>${esc(l.why)}</li>`).join('')}</ul><hr><p class="tot"><span>Still to pay</span><span>${esc(x.body.spend)}</span></p>${x.body.left ? `<p class="tot"><span>Left over</span><span>${esc(x.body.left)}</span></p>` : ''}</article></div><div class="rc-act"><button class="plain" data-print="${x.id}">Print</button><a class="plain" style="text-decoration:none" href="/api/receipt/${x.id}.txt?demo" download>Download</a>${x.revision_id === S.sweater.at(-1)?.id ? '<button class="undo" data-act="undo">Oh no, undo</button>' : ''}</div>`).join('');
    if (print) { const p = $('.paper', rec); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.from(p, { yPercent: -101, duration: 2.3, ease: 'steps(26)' }); }
  }
  function drawFoot() {
    const n = S.sweater.length; foot.innerHTML = `<span>${n ? `${n} disaster${n === 1 ? '' : 's'} knitted into the sweater` : 'No disasters yet. Give it a minute.'}</span>${n ? '<button class="undo" data-act="undo">Oh no, undo</button>' : ''}`;
  }
  function draw() { $('.bar-t').innerHTML = `${esc(S.event.name)}<small>${new Date(`${S.event.date}T12:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</small>`; drawDay(); drawMem(); drawRec(); drawFoot(); $('.mic').hidden = !S.status.deepgram || !navigator.mediaDevices; }
  function take(s, { keep } = {}) { S = s; S.motifs = { ...(S.motifs ?? {}), ...Object.fromEntries(s.sweater.map((b) => [b.id, b.motif])) }; if (!keep) { plan = s.proposal; off = new Set(); } if (plan) check = null; onState(S); }
  async function show(p) { plan = p; off = new Set(); check = (await post('/api/preview', { proposal_id: p.id })).check; draw(); tab('day'); say(esc(p.plan.summary) + (S.status.deepgram ? ' <button class="plain say" data-act="speak">Say it</button>' : '')); purl.setMood('offer'); gsap.from('.row.chg', { x: -26, opacity: 0, duration: .7, stagger: .09, ease: 'power3.out', clearProps: 'transform,opacity' }); }

  async function run(body) {
    if (busy) return; busy = true; form.querySelector('.big').disabled = true; document.body.classList.add('alarm'); purl.setMood('alarm'); world.ring(1.3); say(body.drill ? 'Let me worry about that for you.' : 'Oh! Oh dear. Hold on.');
    const t = setTimeout(() => { document.body.classList.remove('alarm'); purl.setMood('thinking'); }, 1500);
    try {
      const p = await crisis(body, (s) => say(stepText(s)));
      if (body.drill) { S = { ...(await get('/api/state')), motifs: S.motifs }; draw(); say('Done. I sealed a plan B behind the glass. I hope we never need it.'); purl.setMood('idle'); purl.jump(1); }
      else { box.value = ''; await show(p); }
    } catch (e) { oops(e); } finally { clearTimeout(t); document.body.classList.remove('alarm'); busy = false; form.querySelector('.big').disabled = false; if (S && !plan) drawDay(); }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); if (box.value.trim().length < 8) { say('Tell me a little more. What happened?'); box.focus(); return; } run({ text: box.value.trim() }); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  $('.egs').innerHTML = EGS.map((e, i) => `<button type="button" data-eg="${i}">${e[0]}</button>`).join('');
  $('.egs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { box.value = EGS[b.dataset.eg][1]; box.focus({ preventScroll: true }); } });

  day.addEventListener('change', async (e) => { const k = e.target.dataset.key; if (!k) return; e.target.checked ? off.delete(k) : off.add(k); check = (await post('/api/preview', { proposal_id: plan.id, actions: plan.plan.actions.filter((a) => !off.has(a.key)).map((a) => a.key) })).check; const y = scrollY; drawDay(); scrollTo(0, y); $(`[data-key="${k}"]`)?.focus({ preventScroll: true }); });
  const acts = {
    async approve(b) { b.disabled = true; const key = `${plan.id}:${[...off].sort().join()}`, r = await post('/api/approve', { proposal_id: plan.id, actions: plan.plan.actions.filter((a) => !off.has(a.key)).map((a) => a.key), idempotency_key: key }); plan = null; S = { ...r.state, motifs: S.motifs }; take(S); draw(); tab('rec'); drawRec(true); world.print(); say('Saved! I am knitting this one in. Your receipt is printing.'); purl.setMood('joy'); setTimeout(() => purl.mood === 'joy' && purl.setMood('idle'), 5200); $('.win').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
    async undo() { let r; try { r = await post('/api/undo'); } catch (e) { if (e.code !== 'edited') throw e; say(`${esc(e.message)} <button class="plain" data-act="force">Undo anyway</button>`, true); purl.setMood('oops'); return; } acts.undone(r); },
    async force() { acts.undone(await post('/api/undo', { force: true })); },
    undone(r) { plan = null; take({ ...r.state, motifs: S.motifs }); draw(); tab('day'); say('Unravelled. Your day is exactly how it was before.'); purl.setMood('oops'); setTimeout(() => purl.mood === 'oops' && purl.setMood('idle'), 3600); },
    async dismiss() { S = { ...(await post('/api/dismiss', { proposal_id: plan.id })), motifs: S.motifs }; plan = null; draw(); say('No problem. Nothing was changed.'); purl.setMood('idle'); },
    async smash(b) { const g = b.closest('.glass'), w = g.clientWidth, h = g.clientHeight, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); let d = ''; for (let i = 0; i < 15; i++) { let a = i / 15 * 6.28 + Math.random() * .3, x = w * .7, y = h * .5; d += `M${x} ${y}`; for (let j = 0; j < 4; j++) { x += Math.cos(a) * w * .16; y += Math.sin(a) * h * .3; a += Math.random() * .6 - .3; d += `L${x} ${y}`; } } svg.innerHTML = `<path d="${d}"/>`; g.append(svg); purl.jump(1); const len = 700; await gsap.fromTo(svg.firstChild, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: .35, ease: 'power3.out' }); await gsap.to(g, { y: 40, rotation: 3, opacity: 0, duration: .35, ease: 'power2.in' }); await show(S.drill); },
    worry: () => run({ drill: true }),
    add: () => edit(null), budget: () => editBudget(),
    async speak(b) { b.disabled = true; const r = await fetch('/api/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: plan.plan.summary }) }); if (r.ok) new Audio(URL.createObjectURL(await r.blob())).play(); b.disabled = false; },
  };
  $('.win').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    try {
      if (d.act) await acts[d.act](b);
      if (d.edit) edit(S.tasks.find((t) => t.id === d.edit));
      if (d.ev) { const open = b.getAttribute('aria-expanded') === 'true'; b.setAttribute('aria-expanded', !open); b.dataset.lab ??= b.textContent; b.textContent = open ? b.dataset.lab : `${b.dataset.lab.split(':')[0]}: ${d.ev}`; }
      if (d.copy) { await navigator.clipboard.writeText(d.copy); b.textContent = 'Copied'; }
      if (d.forget) { S = { ...(await post('/api/memory/forget', { id: d.forget })), motifs: S.motifs }; drawMem(); }
      if (d.print) { document.querySelectorAll('.paper').forEach((p) => p.classList.toggle('print', p.dataset.id === d.print)); print(); }
    } catch (x) { oops(x); }
  });
  mem.addEventListener('submit', async (e) => { e.preventDefault(); const i = $('input', e.target); try { S = { ...(await post('/api/memory', { text: i.value })), motifs: S.motifs }; drawMem(); $('input', mem).focus(); say('Got it. I never forget. It is a curse.'); } catch (x) { oops(x); } });

  // add, edit, budget
  const dlg = $('#dlg-task'), f = $('form', dlg); let editing = null, mode = 'task'; const jobHtml = f.innerHTML;
  function edit(t) { mode = 'task'; f.innerHTML = jobHtml; editing = t; $('h3', f).textContent = t ? 'Change this job' : 'Add a job'; if (t) { f.title.value = t.title; f.start.value = hhmm(t.start); f.minutes.value = t.minutes; f.owner.value = t.owner; f.cost.value = t.cost ?? ''; f.food.checked = t.food; $('.rm', f).hidden = false; } dlg.showModal(); }
  function editBudget() { mode = 'budget'; f.innerHTML = `<h3 id="dlg-t">Money left</h3><label>How much can you still spend?<input name="left" type="number" min="0" inputmode="numeric" required value="${S.check.left ?? ''}"></label><p class="err" role="alert"></p><div class="dlg-row"><span></span><button class="plain" type="button" data-close>Cancel</button><button class="go">Save</button></div>`; dlg.showModal(); }
  f.addEventListener('submit', async (e) => { e.preventDefault(); try { const s = mode === 'budget' ? await post('/api/budget', { left: f.left.value }) : await post('/api/task', { id: editing?.id, title: f.title.value, start: f.start.value, minutes: f.minutes.value, owner: f.owner.value, cost: f.cost.value, food: f.food.checked }); plan = null; take({ ...s, motifs: S.motifs }); draw(); dlg.close(); } catch (x) { $('.err', f).textContent = x.message; } });
  f.addEventListener('click', async (e) => { if (e.target.closest('[data-close]')) dlg.close(); if (e.target.closest('.rm')) { plan = null; take({ ...(await post('/api/task/remove', { id: editing.id })), motifs: S.motifs }); draw(); dlg.close(); } });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  // hold to talk
  const mic = $('.mic'); let recd = null;
  mic.addEventListener('pointerdown', async (e) => { e.preventDefault(); mic.setPointerCapture(e.pointerId); voice = true; try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); if (!voice) return st.getTracks().forEach((t) => t.stop()); recd = new MediaRecorder(st); const parts = []; recd.ondataavailable = (x) => parts.push(x.data); recd.onstop = async () => { st.getTracks().forEach((t) => t.stop()); mic.classList.remove('on'); $('span', mic).textContent = 'Listening back'; try { const r = await fetch('/api/listen', { method: 'POST', headers: { 'content-type': recd.mimeType }, body: new Blob(parts) }), j = await r.json(); if (!r.ok) throw new Error(j.error); box.value = j.text; say(j.text ? 'Did I hear that right? Fix it if not, then press the button.' : 'I could not hear that. Try again?'); } catch (x) { oops(x); } $('span', mic).textContent = 'Hold to talk'; }; recd.start(); mic.classList.add('on'); $('span', mic).textContent = 'I am listening'; } catch { say('I cannot hear you without the microphone. Typing works too.'); } });
  for (const x of ['pointerup', 'pointercancel']) mic.addEventListener(x, () => { voice = false; if (recd?.state === 'recording') recd.stop(); });

  return { async load() { const s = await get('/api/state'); S = s; take(s); if (plan) { check = (await post('/api/preview', { proposal_id: plan.id })).check; say(esc(plan.plan.summary)); } draw(); return S; }, get state() { return S; }, get waiting() { return !!plan; }, get busy() { return busy; } };
}
