/** The front page plays with a made-up family. It says so on every call, so nobody's own holiday is touched. */
export const desk = { demo: false };
const head = (h = {}) => (desk.demo ? { ...h, 'x-desk': 'demo' } : h);
async function read(r) { const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error ?? 'The line went dead. Try again.'), { code: j.code, status: r.status }); return j; }
export const get = (p) => fetch(p, { credentials: 'same-origin', headers: head() }).then(read);
export const post = (p, body = {}) => fetch(p, { method: 'POST', headers: head({ 'content-type': 'application/json' }), body: JSON.stringify(body) }).then(read);
/** Sends a crisis and reads Purl's progress line by line. */
export async function crisis(body, onStep) {
  const r = await fetch('/api/crisis', { method: 'POST', headers: head({ 'content-type': 'application/json' }), body: JSON.stringify(body) });
  if (!r.ok) return read(r);
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', out = null;
  for (;;) {
    const { done, value } = await rd.read(); buf += dec.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) { if (!l) continue; const j = JSON.parse(l); if (j.step) onStep(j.step); if (j.error) throw new Error(j.error); if (j.proposal) out = j.proposal; }
    if (done) break;
  }
  if (!out) throw new Error('The line went dead. Nothing was changed.');
  return out;
}
