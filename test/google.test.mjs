import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { start } from './serveur.mjs';
import { conf } from '../netlify/lib/google.mjs';

// Faux Google : seule la vraie console peut donner un compte et une clé
const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const good = pair(), bad = pair(), real = globalThis.fetch, calls = [];
const signed = jwt => { const [h, p, s] = jwt.split('.'); return createVerify('RSA-SHA256').update(h + '.' + p).verify(good.publicKey, s, 'base64url') && JSON.parse(Buffer.from(p, 'base64url')); };
let srv, quota = false, down = false;
before(async () => {
  Object.assign(conf, { issuer: '3388000000000000000', email: 'demo@test.iam.gserviceaccount.com' });
  globalThis.fetch = async (u, o) => {
    u = String(u);
    if (u === 'https://oauth2.googleapis.com/token') return signed(o.body.get('assertion')) ? Response.json({ access_token: 't' }) : new Response('', { status: 400 });
    if (!u.startsWith('https://walletobjects.googleapis.com/')) return real(u, o);
    const body = JSON.parse(o.body), path = u.split('/v1/')[1];
    calls.push({ method: o.method, path, body });
    if (down) return new Response('panne', { status: 500 });
    return new Response('{}', { status: quota && body.message?.messageType === 'TEXT_AND_NOTIFY' ? 400 : 200 });
  };
  srv = await start();
});
after(async () => { globalThis.fetch = real; Object.assign(conf, { issuer: '', email: '' }); await srv.stop(); });
const post = async (b, path = '/api/demo') => real(srv.url + path, { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) });
const json = async b => (await post(b)).json();

test('seule la bonne clé active Google, puis la carte s’ajoute et se met à jour', async () => {
  const { id, key } = await json({ a: 'create', shop: 'Test', type: 'café', bg: '#112233', goal: 5, gift: 'Un café' }), { c } = await json({ a: 'join', id });
  const link = `${srv.url}/api/google/carte?id=${id}&c=${c}`;
  assert.equal((await real(link)).status, 404);
  assert.equal((await post('pas du json', '/api/google/cle')).status, 400);
  assert.equal((await post({ client_email: 'autre@x', private_key: good.privateKey }, '/api/google/cle')).status, 400);
  assert.equal((await post({ client_email: conf.email, private_key: bad.privateKey }, '/api/google/cle')).status, 400);
  assert.equal((await post({ client_email: conf.email, private_key: good.privateKey }, '/api/google/cle')).status, 200);
  assert.equal((await json({ a: 'create', shop: 'x', type: 'autre', bg: '#000000', goal: 2, gift: 'x' })).error, undefined);

  const r = await real(link, { redirect: 'manual' });
  assert.equal(r.status, 302);
  const url = r.headers.get('location'), claims = signed(url.split('/save/')[1]);
  assert.ok(url.length < 1800);
  assert.equal(claims.typ, 'savetowallet');
  assert.equal(claims.payload.loyaltyObjects[0].id, `${conf.issuer}.carte-${id}.${c}`);
  assert.deepEqual(calls.map(x => x.path), ['loyaltyClass', 'loyaltyObject']);
  assert.equal(calls[1].body.barcode.value, `adora:${id}:${c}`);
  const img = await real(calls[1].body.heroImage.sourceUri.uri);
  assert.equal(img.headers.get('content-type'), 'image/png');

  calls.length = 0;
  await post({ a: 'stamp', id, key, c });
  assert.deepEqual(calls.map(x => x.method), ['PATCH', 'POST']);
  assert.equal(calls[0].body.loyaltyPoints.balance.string, '1/5');
  assert.equal(calls[1].body.message.messageType, 'TEXT_AND_NOTIFY');

  // Au-delà du quota : le message part sans notification
  calls.length = 0; quota = true;
  await post({ a: 'message', id, key, m: 'Bonjour' }); quota = false;
  assert.equal(calls.at(-1).body.message.messageType, 'TEXT');

  down = true;
  assert.equal((await json({ a: 'stamp', id, key, c })).card.st, 2);
  down = false;
});
