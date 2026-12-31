// The Sprites gateway. This process never holds a provider key: it calls a local
// address and the gateway adds the credential on the way out.
import { log } from './log.js';

const GATEWAY = process.env.SPRITES_GATEWAY ?? 'http://sprite.internal/v1/gateway';
let cache = { at: 0, map: new Map(), reachable: false };

export async function discover(force = false) {
  if (!force && Date.now() - cache.at < 60_000) return cache;
  const map = new Map();
  let reachable = false;
  try {
    const r = await fetch(`${GATEWAY}/list`, { signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    reachable = r.ok;
    for (const c of j.connections ?? []) {
      const provider = String(c.provider ?? '').toLowerCase();
      if (provider && c.gateway_base_url && !map.has(provider)) map.set(provider, { provider, base: c.gateway_base_url.replace(/\/$/, '') });
    }
  } catch { /* not on a Sprite, or the gateway is down: every connector reads as off */ }
  cache = { at: Date.now(), map, reachable };
  return cache;
}

export async function call(provider, path, { method = 'POST', headers = {}, body, json, timeout = 20_000, trace } = {}) {
  const { map } = await discover();
  const c = map.get(provider);
  if (!c) throw new Error(`${provider} is not connected`);
  const t0 = Date.now();
  const res = await fetch(c.base + path, {
    method, headers: json ? { 'content-type': 'application/json', ...headers } : headers,
    body: json ? JSON.stringify(json) : body, signal: AbortSignal.timeout(timeout),
  });
  log('connector', { provider, path: path.split('?')[0], status: res.status, ms: Date.now() - t0, trace });
  if (!res.ok) throw Object.assign(new Error(`${provider} answered ${res.status}`), { status: res.status });
  return res;
}

export async function status() {
  const { map, reachable } = await discover();
  const on = (p) => map.has(p);
  return { on_sprite: reachable, pinecone: on('pinecone'), deepgram: on('deepgram'), mail: on('resend'), hears: on('deepgram') || on('gemini'),
    model: ['anthropic', 'claude', 'openrouter', 'openai', 'gemini'].find(on) ?? null };
}
