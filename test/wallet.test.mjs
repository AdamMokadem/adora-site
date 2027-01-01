import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http2 from 'node:http2';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, forcer } from './serveur.mjs';
import { conf, empreinte } from '../netlify/lib/acces.mjs';
import { boite } from '../netlify/lib/fiches.mjs';
import relances from '../netlify/functions/relances.mjs';

// Faux certificats et faux serveur de notifications : seul Apple peut fournir les vrais
const dir = mkdtempSync(join(tmpdir(), 'pass-')), f = n => join(dir, n), ssl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
const TYPE = 'pass.test.adora', real = globalThis.fetch, pushes = [];
let srv, apns, reply = 200;
before(async () => {
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-subj', '/CN=WWDR/OU=G4', '-days', '2');
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k.pem', '-out', 'r.csr', '-subj', `/UID=${TYPE}/CN=Pass Type ID: ${TYPE}/OU=TEAM123456/C=FR`);
  ssl('x509', '-req', '-in', 'r.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'c.pem', '-days', '2');
  ssl('x509', '-in', 'ca.pem', '-outform', 'der', '-out', 'ca.cer');
  // Collé sur une seule ligne, comme dans un formulaire
  process.env.APPLE_CERT = readFileSync(f('c.pem'), 'utf8').replaceAll('\n', ' '); process.env.APPLE_KEY = readFileSync(f('k.pem'), 'utf8');
  globalThis.fetch = (u, o) => String(u).startsWith('https://www.apple.com/') ? Promise.resolve(new Response(readFileSync(f('ca.cer')))) : real(u, o);
  apns = http2.createServer((q, s) => { pushes.push([q.url, q.headers['apns-topic']]); s.stream.respond({ ':status': reply }); s.stream.end(reply === 200 ? '' : '{"reason":"Unregistered"}'); });
  await new Promise(r => apns.listen(0, r)); process.env.APNS_URL = `http://localhost:${apns.address().port}`;
  srv = await start();
});
after(async () => { globalThis.fetch = real; delete process.env.APPLE_CERT; apns.close(); await srv.stop(); });
const post = async b => (await real(srv.url + '/api/demo', { method: 'POST', body: JSON.stringify(b) })).json();
const open = async r => {
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/vnd.apple.pkpass');
  const d = mkdtempSync(join(tmpdir(), 'u-')); writeFileSync(join(d, 'p.zip'), Buffer.from(await r.arrayBuffer()));
  execFileSync('python3', ['-m', 'zipfile', '-e', 'p.zip', '.'], { cwd: d });
  execFileSync('openssl', ['smime', '-verify', '-inform', 'der', '-in', 'signature', '-content', 'manifest.json', '-CAfile', f('ca.pem'), '-purpose', 'any'], { cwd: d, stdio: 'pipe' });
  return JSON.parse(readFileSync(join(d, 'pass.json')));
};

test('la carte signée s’ajoute, se met à jour et prévient l’iPhone', async () => {
  const { id, key } = await post({ a: 'create', shop: 'Test', type: 'café', bg: '#112233', goal: 5, gift: 'Un café', lieu: { lat: 48.87, lng: 2.35 } }), { c } = await post({ a: 'join', id });
  let p = await open(await real(`${srv.url}/api/wallet/carte?id=${id}&c=${c}`));
  assert.deepEqual([p.passTypeIdentifier, p.teamIdentifier, p.barcodes[0].message], [TYPE, 'TEAM123456', `adora:${id}:${c}`]);
  assert.equal(p.locations[0].latitude, 48.87);
  const v1 = p.webServiceURL + '/v1', auth = { authorization: 'ApplePass ' + p.authenticationToken };
  const reg = `${v1}/devices/abc123/registrations/${TYPE}`, one = `${reg}/${p.serialNumber}`;
  const add = h => real(one, { method: 'POST', headers: h, body: JSON.stringify({ pushToken: 'ab12' }) }).then(r => r.status);
  assert.equal(await add({}), 401); assert.equal(await add(auth), 201); assert.equal(await add(auth), 200);

  const out = await post({ a: 'stamp', id, key, c });
  assert.ok(!JSON.stringify(out).includes('ab12'));
  assert.deepEqual(pushes, [['/3/device/ab12', TYPE]]);
  const { serialNumbers, lastUpdated } = await (await real(reg)).json();
  assert.deepEqual(serialNumbers, [p.serialNumber]);
  assert.equal((await real(`${reg}?passesUpdatedSince=${lastUpdated}`)).status, 204);
  const last = `${v1}/passes/${TYPE}/${p.serialNumber}`;
  assert.equal((await real(last)).status, 401);
  p = await open(await real(last, { headers: auth }));
  assert.equal(p.storeCard.headerFields[0].value, '1/5');
  assert.match(p.storeCard.backFields[0].value, /1 tampon sur 5/);

  // Carte supprimée de l'iPhone : Apple répond 410, on n'insiste pas
  reply = 410; await post({ a: 'message', id, key, m: 'Bonjour' }); reply = 200;
  await post({ a: 'message', id, key, m: 'Encore' }); assert.equal(pushes.length, 2);
  assert.equal((await real(one, { method: 'DELETE', headers: auth })).status, 200);
  assert.equal((await real(reg)).status, 204);
});
test('la carte d’un vrai commerce n’expire pas, porte ses coordonnées et suit ses réglages', async () => {
  conf.gestion = empreinte('cle');
  const j = async (path, b, headers = {}) => { const r = await real(srv.url + path, { method: 'POST', headers, body: JSON.stringify(b) }); return { cookie: r.headers.get('set-cookie')?.split(';')[0], ...(await r.json()) }; };
  const { id, t } = await j('/api/gestion', { a: 'creer', shop: 'Test' }, { 'x-cle': 'cle' }), { cookie } = await j('/api/acces', { a: 'activer', id, t, email: 'a@b.fr', mdp: 'croissant-beurre' });
  const regle = { a: 'reglages', shop: 'Test', type: 'café', bg: '#112233', goal: 5, gift: 'Un café', contact: '1 rue X' };
  const adora = { 'x-cle': 'cle', 'x-commerce': id };
  await j('/api/commerce', regle, adora);
  const { c } = await j('/api/acces', { a: 'rejoindre', id });
  let p = await open(await real(`${srv.url}/api/wallet/carte?id=${id}&c=${c}`));
  assert.equal(p.expirationDate, undefined);
  assert.equal(p.storeCard.backFields.find(f => f.key === 'contact').value, '1 rue X');
  const auth = { authorization: 'ApplePass ' + p.authenticationToken }, reg = `${p.webServiceURL}/v1/devices/vrai/registrations/${TYPE}`;
  await real(`${reg}/${p.serialNumber}`, { method: 'POST', headers: auth, body: '{"pushToken":"ef"}' });
  pushes.length = 0;
  await j('/api/commerce', { ...regle, goal: 8 }, adora);
  assert.deepEqual(pushes, [['/3/device/ef', TYPE]]);
  p = await open(await real(`${p.webServiceURL}/v1/passes/${TYPE}/${p.serialNumber}`, { headers: auth }));
  assert.equal(p.storeCard.headerFields[0].value, '0/8');
  // Le lien d'avis arrive au dos, puis la relance automatique sur l'iPhone
  await j('/api/commerce', { a: 'fideliser', avis: 'https://g.page/r/x/review', relance: { j: 15, m: 'Revenez nous voir' } }, { cookie });
  const d = await boite('commerces').get(id, { type: 'json' });
  d.cards[c].cree -= 16 * 864e5; await forcer(id, d); pushes.length = 0;
  await relances();
  assert.deepEqual(pushes, [['/3/device/ef', TYPE]]);
  p = await open(await real(`${p.webServiceURL}/v1/passes/${TYPE}/${p.serialNumber}`, { headers: auth }));
  assert.equal(p.storeCard.backFields[0].value, 'Revenez nous voir');
  assert.match(p.storeCard.backFields.find(f => f.key === 'avis').attributedValue, /^<a href="https:\/\/g\.page\/r\/x\/review">/);
  await j('/api/commerce', { a: 'effacer', c }, { cookie });
  assert.equal((await real(reg)).status, 204);
});
test('la carte Apple à points affiche le solde, le palier visé et le message de proximité', async () => {
  conf.gestion = empreinte('cle');
  const j = async (path, b, headers = {}) => (await real(srv.url + path, { method: 'POST', headers, body: JSON.stringify(b) })).json();
  const { id } = await j('/api/gestion', { a: 'creer', shop: 'Points' }, { 'x-cle': 'cle' });
  await j('/api/commerce', { a: 'reglages', shop: 'Points', type: 'café', bg: '#112233', mode: 'points', paliers: [{ n: 10, gift: 'Un café' }], fg: '#ff0000', proche: 'Passez !', lieu: { lat: 48, lng: 2 }, contact: '1 rue X' }, { 'x-cle': 'cle', 'x-commerce': id });
  const { c } = await j('/api/acces', { a: 'rejoindre', id });
  const p = await open(await real(`${srv.url}/api/wallet/carte?id=${id}&c=${c}`));
  assert.deepEqual([p.storeCard.headerFields[0].value, p.storeCard.secondaryFields[0].label, p.foregroundColor, p.locations[0].relevantText], ['0', 'À 10 POINTS', 'rgb(255,0,0)', 'Passez !']);
});
test('une panne d’Apple ne bloque pas la caisse', async () => {
  const { id, key } = await post({ a: 'create', shop: 'T', type: 'autre', bg: '#ffffff', goal: 20, gift: 'x' }), { c } = await post({ a: 'join', id });
  const p = await open(await real(`${srv.url}/api/wallet/carte?id=${id}&c=${c}`));
  await real(`${p.webServiceURL}/v1/devices/d/registrations/${TYPE}/${p.serialNumber}`, { method: 'POST', headers: { authorization: 'ApplePass ' + p.authenticationToken }, body: '{"pushToken":"cd"}' });
  const url = process.env.APNS_URL; process.env.APNS_URL = 'http://localhost:1';
  assert.equal((await post({ a: 'stamp', id, key, c })).card.st, 1);
  process.env.APNS_URL = url;
});
