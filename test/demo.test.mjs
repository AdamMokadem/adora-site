import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { getStore } from '@netlify/blobs';
import { start } from './serveur.mjs';
import nettoyage from '../netlify/functions/demo-nettoyage.mjs';

let srv;
before(async () => { srv = await start(); });
after(() => srv.stop());
const post = async b => { const r = await fetch(srv.url + '/api/demo', { method: 'POST', body: JSON.stringify(b) }); return { s: r.status, ...(await r.json()) }; };
const get = async (q, key) => { const r = await fetch(srv.url + '/api/demo?' + new URLSearchParams(q), { headers: key ? { 'x-cle': key } : {} }); return { s: r.status, ...(await r.json()) }; };
const shop = { a: 'create', shop: 'Test', type: 'café', bg: '#112233', goal: 2, gift: 'Un café' };

test('parcours complet : carte, tampons, récompense, message', async () => {
  const { id, key } = await post(shop), { c } = await post({ a: 'join', id });
  assert.equal((await post({ a: 'redeem', id, key, c })).s, 409);
  await post({ a: 'stamp', id, key, c });
  assert.equal((await post({ a: 'stamp', id, key, c })).card.st, 2);
  assert.match((await get({ id, c })).card.ev.m, /Récompense disponible/);
  assert.equal((await post({ a: 'redeem', id, key, c })).card.st, 0);
  assert.equal((await post({ a: 'stamp', id, key, c, n: -1 })).card.st, 0);
  assert.equal((await post({ a: 'message', id, key, m: 'Bonjour' })).sent, 1);
  assert.equal((await get({ id, c })).card.ev.m, 'Bonjour');
});
test('sans la bonne clé, rien ne se modifie et rien ne fuit', async () => {
  const { id, key } = await post(shop), { c } = await post({ a: 'join', id });
  for (const k of [undefined, '', 'x']) for (const a of ['stamp', 'redeem', 'message']) assert.equal((await post({ a, id, key: k, c, m: 'x' })).s, 403);
  assert.equal((await get({ id }, 'x')).s, 403);
  assert.ok(!JSON.stringify([await get({ id }), await get({ id, c }), await get({ id }, key)]).includes(key));
  assert.equal((await get({ id })).cards, undefined);
});
test('entrées invalides refusées', async () => {
  for (const x of [{ shop: ' ' }, { goal: 1 }, { goal: 2.5 }, { bg: 'red;}' }, { type: 'x' }, { gift: 3 }]) assert.equal((await post({ ...shop, ...x })).s, 400);
  assert.equal((await post({ a: 'toString' })).s, 400);
  assert.equal((await get({ id: '../x' })).s, 404);
  const { id, key } = await post(shop);
  assert.equal((await post({ a: 'stamp', id, key, c: '__proto__' })).s, 404);
});
test('une écriture concurrente n’est pas perdue', async () => {
  const { id, key } = await post(shop), { c } = await post({ a: 'join', id });
  const real = globalThis.fetch; let raced = false;
  // Un autre téléphone ajoute un tampon entre la lecture et l'écriture
  globalThis.fetch = async (u, o) => {
    if (!raced && o?.method?.toUpperCase() === 'PUT') { raced = true; await post({ a: 'stamp', id, key, c }); }
    return real(u, o);
  };
  try { await post({ a: 'stamp', id, key, c }); } finally { globalThis.fetch = real; }
  assert.ok(raced);
  assert.equal((await get({ id, c })).card.st, 2);
});
test('le nettoyage efface les vieilles démos seulement', async () => {
  const { id } = await post(shop), old = '20200101-abcdefghijkl';
  await getStore('demo').setJSON(old, {});
  await nettoyage();
  assert.equal((await get({ id: old })).s, 404);
  assert.equal((await get({ id })).s, 200);
});

test('le ruban de tampons tient dans la bande et reste lisible pour toutes les couleurs', async () => {
  const { png, strip } = await import('../netlify/lib/dessin.mjs');
  for (const H of [122, 144]) for (let goal = 2; goal <= 20; goal++) for (const st of [0, 1, goal]) {
    const svg = strip({ type: 'café', bg: '#2206b1', goal }, st, H);
    assert.doesNotMatch(svg, /NaN|var\(/);
    const ronds = [...svg.matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="([\d.]+)"/g)].map(m => m.slice(1).map(Number));
    assert.equal(ronds.length, goal);
    for (const [x, y, r] of ronds) assert.ok(x - r >= 0 && x + r <= 375 && y - r >= 0 && y + r <= H);
  }
  assert.equal(png(strip({ type: 'café', bg: '#2206b1', goal: 10 }, 4), 375).subarray(1, 4).toString(), 'PNG');
  const lum = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
  let min = 21, pire;
  for (let n = 0; n < 4096; n++) {
    const c = '#' + n.toString(16).padStart(3, '0').replace(/./g, '$&$&'), [a, b] = [lum(c), lum(globalThis.accent(c))].sort((x, y) => y - x), k = (a + .05) / (b + .05);
    if (k < min) [min, pire] = [k, c];
  }
  assert.ok(min >= 2.5, `${pire} : contraste ${min}`);
});
