// Talk instead of typing. Press once to start and again to stop. Any button with data-talk="#box" fills that box.
// The recording becomes a small WAV in the browser, so every phone and laptop sends the same kind of sound.
const MAX = 90, RATE = 16000, MIC = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="6" height="10" rx="3"/><path d="M4 9.5a6 6 0 0 0 12 0M10 15.5v2.5"/></svg>';
export const canTalk = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.AudioContext);
export const talkButton = (box, on, label = 'Talk') => (on && canTalk() ? `<button class="mic" type="button" data-talk="${box}" data-label="${label}" aria-label="Talk instead of typing">${MIC}<span>${label}</span></button>` : '');

/** Shows the buttons that are already on the page. */
export const showMics = (on) => document.querySelectorAll('.mic').forEach((b) => { b.hidden = !on || !canTalk(); if (!b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', MIC); });

let now = null, busy = '', tell = () => {}, changed = () => {};
const find = (box) => document.querySelector(`[data-talk="${box}"]`);
/** Draws the button again from what is really happening, because the page around it may have been redrawn. */
function paint(box, text, cls = '') { const b = find(box); if (!b) return; b.className = `mic ${cls}`; b.querySelector('span').textContent = text || b.dataset.label || 'Talk'; b.setAttribute('aria-label', cls === 'on' ? 'Stop recording' : cls === 'wait' ? 'Writing it down' : 'Talk instead of typing'); b.toggleAttribute('aria-busy', cls === 'wait'); }

export function wav(samples, rate = RATE) {
  const v = new DataView(new ArrayBuffer(44 + samples.length * 2)), w = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Blob([v], { type: 'audio/wav' });
}
async function shrink(ctx, blob) {
  const full = await ctx.decodeAudioData(await blob.arrayBuffer()), off = new OfflineAudioContext(1, Math.max(1, Math.ceil(Math.min(full.duration, MAX + 2) * RATE)), RATE), src = off.createBufferSource();
  src.buffer = full; src.connect(off.destination); src.start(); return (await off.startRendering()).getChannelData(0);
}

async function start(box) {
  busy = box; let st;
  try { st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { busy = ''; tell(box, e.name === 'NotFoundError' ? 'I cannot find a microphone. Typing works too.' : 'I cannot hear you until you allow the microphone for this site. Typing works too.', true); return; }
  const ctx = new AudioContext(), ear = ctx.createAnalyser(), rec = new MediaRecorder(st), parts = [], bins = new Uint8Array(256), me = { box, rec, keep: true }; ear.fftSize = 256; ctx.createMediaStreamSource(st).connect(ear); ctx.resume?.();
  let loud = 0, t0 = performance.now(), raf = 0, last = -1; busy = ''; now = me;
  const look = () => {
    if (now !== me) return; const b = find(box), s = Math.floor((performance.now() - t0) / 1000);
    if (!b || !b.offsetParent) { me.keep = false; return rec.stop(); } // the box was closed, so nothing is sent
    ear.getByteTimeDomainData(bins); let peak = 0; for (const x of bins) peak = Math.max(peak, Math.abs(x - 128) / 128); loud = Math.max(loud, peak);
    if (s !== last || !b.classList.contains('on')) { last = s; paint(box, `Stop, 0:${String(s).padStart(2, '0')}`.replace(/0:(6\d|7\d|8\d|90)$/, (_, n) => `1:${String(n - 60).padStart(2, '0')}`), 'on'); }
    b.style.setProperty('--v', Math.min(1, peak * 2.4).toFixed(2)); if (s >= MAX) return stop(); raf = requestAnimationFrame(look);
  };
  rec.ondataavailable = (x) => parts.push(x.data);
  rec.onstop = async () => {
    cancelAnimationFrame(raf); st.getTracks().forEach((t) => t.stop()); now = null;
    try {
      if (!me.keep) return;
      if (loud < 0.02 || performance.now() - t0 < 600) { tell(box, 'I did not hear anything. Press Talk, say it, then press Stop.', true); return; }
      busy = box; paint(box, 'Writing it down…', 'wait');
      const r = await fetch('/api/listen', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'audio/wav' }, body: wav(await shrink(ctx, new Blob(parts, { type: rec.mimeType }))) }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'The line went dead. Try again.');
      if (!j.text) { tell(box, 'I could not make out any words. Try again a little closer.', true); return; }
      const el = document.querySelector(box); if (!el) return; const was = el.value.trim(), max = el.maxLength > 0 ? el.maxLength : 1e4;
      el.value = (was ? `${was} ${j.text}` : j.text).slice(0, max); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus({ preventScroll: true }); el.scrollTop = 1e5; el.setSelectionRange?.(el.value.length, el.value.length);
      tell(box, 'Did I hear that right? Change anything, then press the button.', false); changed(box);
    } catch (e) { tell(box, e.message, true); } finally { busy = ''; ctx.close().catch(() => {}); paint(box, ''); }
  };
  rec.start(); look();
}
const stop = () => { if (now?.rec.state === 'recording') now.rec.stop(); };
export function wireTalk(say, done) {
  if (say) tell = say; if (done) changed = done;
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-talk]'); if (!b || busy) return; if (now) return stop(); start(b.dataset.talk); });
}
