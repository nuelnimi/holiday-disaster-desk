// Web Push without a library: the message is encrypted for one browser (RFC 8291) and signed with this site's own key (RFC 8292).
import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';

const b64 = (b) => Buffer.from(b).toString('base64url'), raw = (s) => Buffer.from(String(s), 'base64url');
// Browsers hand us the address to send to, so only the real push services are allowed.
const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
export function goodSub(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && s.endpoint.length < 1000 && HOSTS.some((h) => h.test(u.hostname)) && raw(s.p256dh).length === 65 && raw(s.p256dh)[0] === 4 && raw(s.auth).length === 16;
  } catch { return false; }
}

/** The site's own key pair. It is made once and kept in the database on the Sprite. */
export function siteKeys(db) {
  const old = db.prepare("SELECT value FROM settings WHERE name='push_keys'").get();
  if (old) return JSON.parse(old.value);
  const { x, y, d } = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  db.prepare("INSERT OR IGNORE INTO settings VALUES ('push_keys',?)").run(JSON.stringify({ x, y, d, pub: b64(Buffer.concat([Buffer.from([4]), raw(x), raw(y)])) }));
  return JSON.parse(db.prepare("SELECT value FROM settings WHERE name='push_keys'").get().value);
}

export function encrypt(text, { p256dh, auth }, { salt = randomBytes(16), secret } = {}) {
  const me = createECDH('prime256v1'); if (secret) me.setPrivateKey(secret); else me.generateKeys();
  const ua = raw(p256dh), as = me.getPublicKey(), hk = (key, slt, info, n) => Buffer.from(hkdfSync('sha256', key, slt, info, n));
  const ikm = hk(me.computeSecret(ua), raw(auth), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const c = createCipheriv('aes-128-gcm', hk(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hk(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const size = Buffer.alloc(5); size.writeUInt32BE(4096); size[4] = as.length;
  return Buffer.concat([salt, size, as, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

export function passport(keys, endpoint, site, now = Date.now()) {
  const part = (o) => b64(JSON.stringify(o)), body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const key = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', x: keys.x, y: keys.y, d: keys.d }, format: 'jwk' });
  return `vapid t=${body}.${b64(sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }))}, k=${keys.pub}`;
}

/** @returns {Promise<number>} what the push service answered. 404 and 410 mean the browser has gone. */
export async function sendPush(keys, sub, message, site) {
  const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), body: encrypt(JSON.stringify(message), sub),
    headers: { authorization: passport(keys, sub.endpoint, site), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '3600', urgency: 'high' } });
  const why = await r.text().catch(() => ''); if (!r.ok) console.log(JSON.stringify({ at: new Date().toISOString(), event: 'push_answer', status: r.status, host: new URL(sub.endpoint).hostname, why: why.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 200) }));
  return r.status;
}
