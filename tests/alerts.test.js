// Reminders and voice: the right minute, the right words, once each, and only to places we trust.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.LOG = 'off'; process.env.SPRITES_GATEWAY = 'http://127.0.0.1:1';
const store = await import('../server/db.js'), push = await import('../server/push.js'), al = await import('../server/alerts.js'), hol = await import('../server/holiday.js'), { hear } = await import('../server/model.js');
const { createPublicKey, verify } = await import('node:crypto');

const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' };
function desk() {
  const db = store.openDb(':memory:'), { owner } = store.createOwner(db), home = hol.create(db, owner, { name: 'Christmas dinner', date: '2026-12-25', time: '19:00', currency: '₦', people: ['Tunde'] });
  hol.addMany(db, home, { jobs: [{ title: 'Buy food', start: '09:00', minutes: 60, owner: 'You' }, { title: 'Fetch Aunt Ruth', start: '15:00', minutes: 60, owner: 'Tunde' }] });
  return { db, owner, home };
}

test('the encryption gives exactly the answer in the standard', () => {
  const out = push.encrypt('When I grow up, I want to be a watermelon', SUB, { salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'), secret: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url') });
  assert.equal(out.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('the signature belongs to this site, and the key is made only once', () => {
  const { db } = desk(), k = push.siteKeys(db); assert.deepEqual(push.siteKeys(db), k);
  const [, jwt] = /t=([^,]+), k=/.exec(push.passport(k, SUB.endpoint, 'https://x.test')), [a, b, sig] = jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
  assert.ok(verify('sha256', Buffer.from(`${a}.${b}`), { key: createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: k.x, y: k.y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
});
test('only real push services can be called', () => {
  assert.ok(push.goodSub(SUB));
  for (const endpoint of ['http://fcm.googleapis.com/x', 'https://sprite.internal/v1', 'https://fcm.googleapis.com.evil.test/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com:8080/x', 'nonsense']) assert.equal(push.goodSub({ ...SUB, endpoint }), false, endpoint);
});
test('times follow the clock where the person lives, also when it changes', () => {
  assert.equal(new Date(al.moment('2026-12-25', 540, 'Africa/Lagos')).toISOString(), '2026-12-25T08:00:00.000Z');
  assert.equal(new Date(al.moment('2026-07-04', 540, 'America/New_York')).toISOString(), '2026-07-04T13:00:00.000Z');
  assert.equal(new Date(al.moment('2026-03-08', 180, 'America/New_York')).toISOString(), '2026-03-08T07:00:00.000Z');
  assert.equal(al.cronFor(Date.parse('2026-12-25T07:30:00Z')), '30 7 25 12 *'); assert.equal(al.goodZone('Mars/Base'), false);
});
test('a nudge comes once, at the right minute, and stops when the job is done', async () => {
  const { db, owner, home } = desk(), got = [], how = (iso) => ({ now: Date.parse(iso), push: async (_k, s, m) => { got.push(m.title); return 201; } });
  assert.equal(al.agenda(db, Date.parse('2026-12-24T12:00Z')).next, null); // nothing is turned on yet
  al.addDevice(db, owner.id, { ...SUB, zone: 'Africa/Lagos' });
  assert.equal(new Date(await al.round(db, how('2026-12-24T12:00Z'))).toISOString(), '2026-12-24T17:00:00.000Z');
  await al.round(db, how('2026-12-24T17:00Z')); await al.round(db, how('2026-12-24T17:01Z')); assert.deepEqual(got, ['Tomorrow: Christmas dinner']);
  await al.round(db, how('2026-12-25T06:00Z')); await al.round(db, how('2026-12-25T07:30Z')); assert.deepEqual(got.slice(1), ['Today is Christmas dinner', '9:00 am: Buy food']);
  const buy = store.listTasks(db, home.id).find((t) => t.title === 'Buy food'); hol.tickTask(db, store.getHome(db, home.id), { id: buy.id, done: true });
  await al.round(db, how('2026-12-25T09:15Z')); assert.equal(got.length, 3); // done, so nobody asks about it
  assert.equal(await al.round(db, how('2026-12-25T23:00Z')), null); assert.equal(got.length, 3); // slept through it: old nudges are not sent
});
test('a job that moves is announced again, and a browser that has gone is forgotten', async () => {
  const { db, owner, home } = desk(); al.addDevice(db, owner.id, { ...SUB, zone: 'Africa/Lagos' }); let n = 0, code = 201; const how = (iso) => ({ now: Date.parse(iso), push: async () => { n++; return code; } });
  await al.round(db, how('2026-12-25T13:30Z')); assert.equal(n, 1);
  const t = store.listTasks(db, home.id).find((x) => x.owner === 'Tunde'); hol.moveTask(db, store.getHome(db, home.id), { id: t.id, start: '16:00' });
  code = 410; await al.round(db, how('2026-12-25T14:30Z')); assert.equal(n, 2); assert.equal(al.alertsOf(db, owner.id).devices, 0);
});
test('a tick on the family link is told once, and never by email', async () => {
  const { db, owner, home } = desk(); al.addDevice(db, owner.id, SUB); db.prepare("UPDATE alerts SET email='a@b.co', email_ok=1").run(); const got = [], how = { push: async (_k, _s, m) => { got.push(m); return 201; }, post: async () => assert.fail('no email') };
  const t = store.listTasks(db, home.id).find((x) => x.owner === 'Tunde'), h = store.getHome(db, home.id); await al.ticked(db, h, t, how); await al.ticked(db, h, t, how);
  assert.equal(got.length, 1); assert.match(got[0].body, /Tunde ticked it off/);
});
test('email needs the code, five tries at most, and the link at the bottom stops it', () => {
  const { db, owner } = desk(), put = () => { al.setLead(db, owner.id, 30); db.prepare("UPDATE alerts SET email='a@b.co', email_ok=0, code=?, code_until=?, code_tries=0").run(store.hashKey(`${owner.id}:123456`), Date.now() + 1e5); };
  put(); assert.throws(() => al.proveMail(db, owner.id, '000000')); al.proveMail(db, owner.id, '123 456'); assert.equal(al.alertsOf(db, owner.id).email_ok, true);
  assert.equal(al.stopMail(db, `${owner.id}.nope`), false); assert.equal(al.stopMail(db, al.stopToken(db, owner.id)), true); assert.equal(al.alertsOf(db, owner.id).email, null);
  put(); for (let i = 0; i < 5; i++) assert.throws(() => al.proveMail(db, owner.id, '1')); assert.throws(() => al.proveMail(db, owner.id, '123456'), /too old/);
});
test('a recording goes to the model as sound, and comes back as words', async () => {
  let sent; const text = await hear(Buffer.from('RIFFxxxx'), 't', async (_n, _s, m) => { sent = m[0].content[0].inlineData; return '{"text":" Dinner at 7pm. "}'; });
  assert.equal(text, 'Dinner at 7pm.'); assert.equal(sent.mimeType, 'audio/wav'); assert.equal(Buffer.from(sent.data, 'base64').toString(), 'RIFFxxxx');
});
