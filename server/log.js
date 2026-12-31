// One JSON line per event. Never logs what people typed, only ids, counts and timings.
export function log(event, fields = {}) {
  if (process.env.LOG === 'off') return;
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...fields }));
}
