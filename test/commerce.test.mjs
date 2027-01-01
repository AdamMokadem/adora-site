import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { start, forcer } from './serveur.mjs';
import { conf, empreinte } from '../netlify/lib/acces.mjs';
import { conf as gconf, secrets } from '../netlify/lib/google.mjs';
import { boite } from '../netlify/lib/fiches.mjs';
import { mark, png } from '../netlify/lib/dessin.mjs';
import nettoyage from '../netlify/functions/demo-nettoyage.mjs';
import relances from '../netlify/functions/relances.mjs';

let srv, geo; const real = globalThis.fetch, calls = [];
const MDP = 'croissant-beurre', carte = { a: 'reglages', shop: 'Chez Test', type: 'café', bg: '#112233', goal: 2, gift: 'Un café', contact: '1 rue X, 01 02 03 04 05' };
before(async () => {
  conf.gestion = empreinte('cle');
  Object.assign(gconf, { issuer: '338', email: 'x@test' });
  globalThis.fetch = async (u, o) => {
    u = String(u);
    if (u === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 't' });
    if (u.startsWith('https://data.geopf.fr/')) return geo ? Response.json(geo) : new Response('', { status: 503 });
    if (!u.startsWith('https://walletobjects')) return real(u, o);
    calls.push({ method: o.method, path: u.split('/v1/')[1], body: JSON.parse(o.body) }); return new Response('{}');
  };
  srv = await start();
});
after(async () => { globalThis.fetch = real; await srv.stop(); });
const call = async (path, b, headers = {}) => { const r = await real(srv.url + path, { method: b ? 'POST' : 'GET', headers, body: b && JSON.stringify(b) }); return { s: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], brut: r.headers.get('set-cookie'), ...(await r.json()) }; };
const gestion = (b, k = 'cle') => call('/api/gestion', b, { 'x-cle': k });
const acces = b => call('/api/acces', b);
const moi = (cookie, b) => call('/api/commerce', b, { cookie });
const adora = (id, b, k = 'cle') => call('/api/commerce', b, { 'x-cle': k, 'x-commerce': id });
let n = 0;
async function ouvrir(pret = true) {
  const { id, t } = await gestion({ a: 'creer', shop: 'Chez Test' }), email = `g${++n}@test.fr`;
  const { cookie } = await acces({ a: 'activer', id, t, email, mdp: MDP });
  if (pret) assert.equal((await adora(id, carte)).s, 200);
  return { id, t, email, cookie };
}

test('parcours complet : création, carte, client, tampons, récompense', async () => {
  const { id, t, email, cookie } = await ouvrir(false);
  assert.equal((await acces({ a: 'rejoindre', id })).s, 403);
  assert.equal((await moi(cookie, { a: 'message', m: 'x' })).s, 409);
  // Seule la gestion d'Adora fait la carte
  assert.equal((await moi(cookie, carte)).s, 409);
  assert.equal((await adora(id, carte, 'non')).s, 403);
  assert.equal((await adora(id, { ...carte, contact: '' })).s, 400);
  assert.equal((await adora(id, carte)).s, 200);
  assert.equal((await adora(id, { a: 'message', m: 'x' })).s, 403);
  assert.equal((await adora(id, { a: 'fideliser', relance: { j: 0 } })).s, 403);
  assert.equal((await moi(cookie, { a: 'situer', q: 'rue' })).s, 403);
  assert.equal((await moi(cookie, { ...carte, shop: 'Pirate', goal: 3, gift: 'Deux cafés' })).s, 200);
  const apres = await moi(cookie);
  assert.deepEqual([apres.shop.shop, apres.shop.goal, apres.shop.gift], ['Chez Test', 3, 'Deux cafés']);
  assert.equal((await moi(cookie, carte)).s, 200);
  const { c } = await acces({ a: 'rejoindre', id, nom: ' Inès ' });
  assert.equal((await moi(cookie, { a: 'redeem', c })).s, 409);
  await moi(cookie, { a: 'stamp', c });
  assert.equal((await moi(cookie, { a: 'stamp', c })).card.st, 2);
  assert.equal((await moi(cookie, { a: 'redeem', c })).card.st, 0);
  const d = await moi(cookie);
  assert.deepEqual([d.cards[c].name, d.mois.t, d.mois.r, d.role], ['Inès', 2, 1, 'patron']);
  assert.equal((await call(`/api/commerce?id=${id}&c=${c}`)).card.ev.m, 'Récompense utilisée. Merci et à bientôt !');
  // L'invitation ne sert qu'une fois, la connexion marche avec le mot de passe
  assert.equal((await acces({ a: 'activer', id, t, email: 'pirate@test.fr', mdp: MDP })).s, 403);
  const l = await acces({ a: 'connexion', email: email.toUpperCase(), mdp: MDP });
  assert.match(l.brut, /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await moi(l.cookie)).id, id);
  assert.equal((await moi(l.cookie, { a: 'sortir' })).s, 200);
  assert.equal((await moi(l.cookie)).s, 401);
});
test('rien ne s’ouvre sans le bon accès et rien de secret ne sort', async () => {
  const a = await ouvrir(), b = await ouvrir(), { c } = await acces({ a: 'rejoindre', id: a.id });
  assert.equal((await moi('')).s, 401);
  assert.equal((await moi('__Host-adora=' + a.id + '.faux', { a: 'stamp', c })).s, 401);
  assert.equal((await moi(b.cookie, { a: 'stamp', c })).s, 404);
  assert.equal((await gestion(null, 'non')).s, 403);
  assert.equal((await gestion({ a: 'supprimer', id: a.id, nom: 'Chez Test' }, '')).s, 403);
  const { t } = await gestion({ a: 'creer', shop: 'Autre' });
  assert.equal((await acces({ a: 'activer', id: a.id, t, email: 'z@test.fr', mdp: MDP })).s, 403);
  const autre = await gestion({ a: 'creer', shop: 'Autre' });
  assert.equal((await acces({ a: 'activer', ...{ id: autre.id, t: autre.t }, email: a.email, mdp: MDP })).s, 409);
  assert.equal((await acces({ a: 'activer', id: autre.id, t: autre.t, email: 'y@test.fr', mdp: 'court' })).s, 400);
  // La démo ne donne pas accès aux vrais commerces
  for (const x of [{ a: 'join' }, { a: 'stamp', c, key: 'x' }]) assert.equal((await call('/api/demo', { ...x, id: a.id })).s, 404);
  const brut = await boite('commerces').get(a.id, { type: 'json' });
  const vu = JSON.stringify([await moi(a.cookie), await call('/api/commerce?id=' + a.id), await gestion()]);
  for (const s of [brut.mdp, MDP]) assert.ok(!vu.includes(s));
  assert.ok(!JSON.stringify(brut).includes(a.cookie.split('.')[1]));
  assert.ok(!JSON.stringify(await call('/api/commerce?id=' + a.id)).includes('01 02 03'));
});
test('l’employé ouvre la caisse seulement, et son accès se retire', async () => {
  const { id, cookie } = await ouvrir(), { c } = await acces({ a: 'rejoindre', id }), { t } = await moi(cookie, { a: 'inviter', nom: 'Marie' });
  assert.equal((await acces({ a: 'activer', id, t, email: 'm@test.fr', mdp: MDP })).s, 403);
  const e = await acces({ a: 'entrer', id, t });
  assert.equal((await acces({ a: 'entrer', id, t })).s, 403);
  assert.equal((await moi(e.cookie, { a: 'stamp', c })).card.st, 1);
  for (const x of [{ a: 'message', m: 'x' }, carte, { a: 'effacer', c }, { a: 'inviter', nom: 'x' }]) assert.equal((await moi(e.cookie, x)).s, 403);
  const { equipe } = await moi(cookie);
  assert.equal((await moi(e.cookie)).equipe, undefined);
  assert.equal(equipe[0].nom, 'Marie');
  await moi(cookie, { a: 'retirer', s: equipe[0].s });
  assert.equal((await moi(e.cookie, { a: 'stamp', c })).s, 401);
});
test('nouveau mot de passe : l’ancien et les anciens téléphones ne marchent plus', async () => {
  const { id, email, cookie } = await ouvrir(), { t } = await gestion({ a: 'inviter', id });
  const r = await acces({ a: 'activer', id, t, email: 'neuf@test.fr', mdp: 'pain-au-chocolat' });
  assert.equal((await moi(r.cookie)).s, 200);
  assert.equal((await moi(cookie)).s, 401);
  assert.equal((await acces({ a: 'connexion', email, mdp: MDP })).s, 403);
  assert.equal((await acces({ a: 'connexion', email: 'neuf@test.fr', mdp: MDP })).s, 403);
  for (let i = 0; i < 9; i++) await acces({ a: 'connexion', email: 'neuf@test.fr', mdp: 'x' });
  assert.equal((await acces({ a: 'connexion', email: 'neuf@test.fr', mdp: 'pain-au-chocolat' })).s, 429);
});
test('l’adresse se choisit dans une liste et donne le lieu de proximité', async () => {
  const { id, cookie } = await ouvrir(), situer = q => adora(id, { a: 'situer', q }), un = (label, type) => ({ geometry: { coordinates: [2.368036, 48.85302] }, properties: { label, type } });
  assert.equal((await situer('1 place de la Bastille')).s, 502);
  assert.deepEqual((await situer('1 ')).lieux, []);
  geo = { features: [un('1 Place de la Bastille 75004 Paris', 'housenumber'), un('Paris', 'municipality')] };
  const { lieux } = await situer('1 place de la b'), [{ lat, lng }] = lieux;
  assert.deepEqual(lieux, [{ label: '1 Place de la Bastille 75004 Paris', lat: 48.85302, lng: 2.368036 }]);
  await adora(id, { ...carte, lieu: { lat, lng } });
  assert.deepEqual((await boite('commerces').get(id, { type: 'json' })).lieu, { lat, lng });
  await adora(id, carte); assert.equal((await moi(cookie)).lieu, true);
  await adora(id, { ...carte, lieu: null }); assert.equal((await moi(cookie)).lieu, false);
  const { t } = await moi(cookie, { a: 'inviter', nom: 'Marie' }), e = await acces({ a: 'entrer', id, t });
  assert.equal((await moi(e.cookie, { a: 'situer', q: 'x rue' })).s, 403);
});
test('un message ciblé ne touche que les bons clients', async () => {
  const { id, cookie } = await ouvrir(), cartes = [];
  for (const nom of ['Prêt', 'Absent', 'Récent']) cartes.push((await acces({ a: 'rejoindre', id, nom })).c);
  const [pret, absent, recent] = cartes, lire = c => call(`/api/commerce?id=${id}&c=${c}`).then(d => d.card.ev?.m);
  for (let i = 0; i < 2; i++) await moi(cookie, { a: 'stamp', c: pret });
  const d = await boite('commerces').get(id, { type: 'json' });
  d.cards[absent].cree -= 40 * 864e5; await forcer(id, d);
  const vus = await moi(cookie);
  assert.deepEqual(vus.cibles, { tous: 3, absents: 1, prets: 1 });
  assert.equal(vus.cards[absent].cree, d.cards[absent].cree, 'la liste des clients peut montrer le même groupe');
  assert.equal((await moi(cookie, { a: 'message', m: 'Revenez !', cible: 'absents' })).sent, 1);
  assert.deepEqual([await lire(absent), await lire(recent)], ['Revenez !', undefined]);
  assert.equal((await moi(cookie, { a: 'message', m: 'x', cible: 'constructor' })).s, 400);
  await moi(cookie, { a: 'redeem', c: pret });
  assert.equal((await moi(cookie, { a: 'message', m: 'x', cible: 'prets' })).s, 409);
  const { msgs } = await moi(cookie);
  assert.deepEqual([msgs.length, msgs[0].m, msgs[0].sent], [1, 'Revenez !', 1]);
});

test('la relance part une seule fois par absence, aux clients joignables, et compte les retours', async () => {
  const { id, cookie } = await ouvrir(), c = {}, fiche = () => boite('commerces').get(id, { type: 'json' });
  for (const nom of ['absent', 'recent', 'sansWallet']) c[nom] = (await acces({ a: 'rejoindre', id, nom })).c;
  const vieillir = async j => { const d = await fiche(); d.cards[c.absent].g = d.cards[c.recent].g = 1; for (const k of ['absent', 'sansWallet']) for (const q of ['cree', 'vu', 'rel']) if (d.cards[c[k]][q]) d.cards[c[k]][q] -= j * 864e5; await forcer(id, d); };
  await vieillir(40); await relances();
  assert.equal((await fiche()).cards[c.absent].ev, undefined, 'rien sans activation');
  for (const x of [{ j: 7, m: 'x' }, { j: 30, m: ' ' }, { m: 'x' }]) assert.equal((await moi(cookie, { a: 'fideliser', relance: x })).s, 400);
  assert.equal((await moi(cookie, { a: 'fideliser', relance: { j: 30, m: 'Revenez nous voir' } })).s, 200);
  assert.equal((await moi(cookie)).demain, 1);
  await relances(); await relances();
  let d = await fiche();
  assert.deepEqual([d.cards[c.absent].ev, d.cards[c.recent].ev, d.cards[c.sansWallet].ev], [{ i: 1, m: 'Revenez nous voir' }, undefined, undefined]);
  await vieillir(50); await relances();
  assert.equal((await fiche()).cards[c.absent].ev.i, 1, 'pas de seconde relance tant qu’il n’est pas revenu');
  for (const k of [c.absent, c.absent, c.recent]) await moi(cookie, { a: 'stamp', c: k });
  const { mois, demain } = await moi(cookie);
  assert.deepEqual([mois.l, mois.v, mois.t, demain], [1, 1, 3, 0]);
  await vieillir(31); await relances();
  assert.equal((await fiche()).cards[c.absent].ev.m, 'Revenez nous voir', 'nouvelle absence, nouvelle relance');
  await vieillir(100); await moi(cookie, { a: 'stamp', c: c.absent }); await vieillir(100); await moi(cookie, { a: 'fideliser', relance: { j: 0 } }); await relances();
  assert.notEqual((await fiche()).cards[c.absent].ev.m, 'Revenez nous voir', 'désactivée');
});
test('tampons de bienvenue et lien d’avis Google', async () => {
  const { id, cookie } = await ouvrir();
  assert.equal((await moi(cookie, { a: 'fideliser', accueil: 2 })).s, 400); // la carte n'a que 2 tampons
  await moi(cookie, { ...carte, goal: 6 });
  for (const x of [-1, 1.5, '2', 4]) assert.equal((await moi(cookie, { a: 'fideliser', accueil: x })).s, 400);
  assert.equal((await moi(cookie, { a: 'fideliser', accueil: 2 })).s, 200);
  const { c } = await acces({ a: 'rejoindre', id });
  assert.equal((await moi(cookie)).cards[c].st, 2);
  await moi(cookie, carte); assert.equal((await moi(cookie)).shop.accueil, 1);
  for (const x of ['http://g.page/r/x', 'https://exemple.fr/', 'https://g.page.exemple.fr/r', 'javascript:alert(1)', 'g.page/r/x']) assert.equal((await moi(cookie, { a: 'fideliser', avis: x })).s, 400);
  const avis = 'https://g.page/r/Abc_1/review', classe = async () => { calls.length = 0; await real(`${srv.url}/api/google/carte?id=${id}&c=${c}`, { redirect: 'manual' }); return calls[0].body; };
  assert.equal((await moi(cookie, { a: 'fideliser', avis })).s, 200);
  assert.equal((await call('/api/commerce?id=' + id)).shop.avis, avis);
  await secrets().set('google', generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey);
  assert.equal((await classe()).linksModuleData.uris[0].uri, avis);
  await moi(cookie, { a: 'fideliser', avis: '' });
  assert.equal((await classe()).linksModuleData, null);
  const { t } = await moi(cookie, { a: 'inviter', nom: 'Marie' }), e = await acces({ a: 'entrer', id, t });
  assert.equal((await moi(e.cookie, { a: 'fideliser', accueil: 0 })).s, 403);
  calls.length = 0;
});

test('pause et suppression', async () => {
  const { id, email, cookie } = await ouvrir(), { c } = await acces({ a: 'rejoindre', id });
  await gestion({ a: 'pause', id, off: true });
  assert.equal((await moi(cookie, { a: 'stamp', c })).s, 403);
  assert.equal((await acces({ a: 'rejoindre', id })).s, 403);
  await gestion({ a: 'pause', id, off: false });
  assert.equal((await moi(cookie, { a: 'stamp', c })).s, 200);
  assert.equal((await gestion({ a: 'supprimer', id, nom: 'Autre' })).s, 400);
  assert.equal((await gestion({ a: 'supprimer', id, nom: 'Chez Test' })).s, 200);
  assert.equal((await moi(cookie)).s, 401);
  assert.equal((await call('/api/commerce?id=' + id)).s, 404);
  assert.equal((await acces({ a: 'connexion', email, mdp: MDP })).s, 403);
});
test('le logo et les réglages arrivent sur les cartes', async () => {
  const { id, cookie } = await ouvrir(), { c } = await acces({ a: 'rejoindre', id });
  const rouge = png('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="red"/></svg>', 160), logo = 'data:image/png;base64,' + rouge.toString('base64');
  assert.notDeepEqual(png(mark({ logo }), 36), png(mark({ logo: 'data:image/png;base64,iVBORw0KGgo' }), 36));
  for (const x of ['data:image/svg+xml;base64,AAAA', logo + '"/><script>', 'x'.repeat(1e5)]) assert.equal((await adora(id, { ...carte, logo: x })).s, 400);
  await secrets().set('google', generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey);
  assert.equal((await real(`${srv.url}/api/google/carte?id=${id}&c=${c}`, { redirect: 'manual' })).status, 302);
  assert.equal(calls[0].body.id, '338.commerce-' + id);
  assert.equal(calls[1].body.validTimeInterval, undefined);
  calls.length = 0;
  await adora(id, { ...carte, goal: 8, logo });
  assert.deepEqual(calls.map(x => x.path), ['loyaltyClass/338.commerce-' + id, `loyaltyObject/338.carte-${id}.${c}`]);
  assert.equal(calls[1].body.loyaltyPoints.balance.string, '0/8');
  const { shop } = await call('/api/commerce?id=' + id);
  assert.equal((await real(srv.url + shop.logo)).headers.get('content-type'), 'image/png');
  await adora(id, { ...carte, goal: 8 });
  assert.ok((await call('/api/commerce?id=' + id)).shop.logo);
  // Un message à tous ne fait qu'un appel, quel que soit le nombre de clients
  calls.length = 0; await moi(cookie, { a: 'message', m: 'Bonjour' });
  assert.deepEqual(calls.map(x => x.path), [`loyaltyClass/338.commerce-${id}/addMessage`]);
  calls.length = 0; await moi(cookie, { a: 'effacer', c });
  assert.equal(calls[0].body.state, 'EXPIRED');
  assert.equal((await call(`/api/commerce?id=${id}&c=${c}`)).s, 404);
});
test('la bannière, posée par Adora, arrive sur la carte', async () => {
  const { id, cookie } = await ouvrir(), banniere = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  for (const x of ['data:image/png;base64,iVBORw0KGgo', banniere + '"/><script>']) assert.equal((await adora(id, { ...carte, banniere: x })).s, 400);
  await moi(cookie, { ...carte, banniere }); // le commerçant ne peut pas la poser
  assert.equal((await moi(cookie)).shop.banniere, undefined);
  assert.equal((await adora(id, { ...carte, banniere })).s, 200);
  const { shop } = await moi(cookie), r = await real(srv.url + shop.banniere);
  assert.deepEqual([r.status, r.headers.get('content-type')], [200, 'image/jpeg']);
  await adora(id, { ...carte, banniere: '' });
  assert.equal((await moi(cookie)).shop.banniere, undefined);
});
test('carte à points : paliers, points ajoutés, récompense choisie', async () => {
  const { id, cookie } = await ouvrir(false), points = { ...carte, mode: 'points', paliers: [{ n: 20, gift: 'Une boisson' }, { n: 10, gift: 'Une pizza' }], fg: '#ffffff', proche: 'Passez !' };
  for (const paliers of [[], [{ n: 0, gift: 'x' }], [{ n: 5, gift: '' }], [{ n: 5, gift: 'a' }, { n: 5, gift: 'b' }]]) assert.equal((await adora(id, { ...points, paliers })).s, 400);
  assert.equal((await adora(id, { ...points, fg: 'red' })).s, 400);
  assert.equal((await adora(id, points)).s, 200);
  const { shop } = await moi(cookie);
  assert.deepEqual([shop.mode, shop.goal, shop.paliers[0].gift, shop.fg, shop.proche], ['points', 20, 'Une pizza', '#ffffff', 'Passez !']);
  const { c } = await acces({ a: 'rejoindre', id });
  for (const n of [undefined, 0, 1.5, 1001, '5']) assert.equal((await moi(cookie, { a: 'stamp', c, n })).s, 400);
  assert.equal((await moi(cookie, { a: 'stamp', c, n: 14 })).card.st, 14);
  for (const p of [20, 5, undefined]) assert.equal((await moi(cookie, { a: 'redeem', c, p })).s, 409);
  assert.equal((await moi(cookie, { a: 'redeem', c, p: 10 })).card.st, 4);
  assert.equal((await moi(cookie, { a: 'stamp', c, n: -2 })).card.st, 2);
  // Le gérant change ses récompenses, pas le type de carte
  assert.equal((await moi(cookie, { a: 'reglages', paliers: [{ n: 30, gift: 'Un menu' }] })).s, 200);
  assert.deepEqual([(await moi(cookie)).shop.mode, (await moi(cookie)).shop.goal], ['points', 30]);
  assert.equal((await moi(cookie, { a: 'fideliser', accueil: 1 })).s, 400);
  assert.equal((await adora(id, carte)).s, 409);
  assert.equal((await real(`${srv.url}/api/google/image?id=${id}&t=bande&n=8`)).status, 200);
});
test('le nettoyage garde les vrais commerces et en fait une copie', async () => {
  const { id } = await ouvrir();
  await getStore('demo-appareils').set('tel/' + id + '.x', '1');
  await boite('sauvegardes').set('20200101/' + id, '{}');
  await nettoyage();
  assert.equal((await call('/api/commerce?id=' + id)).s, 200);
  assert.equal(await getStore('demo-appareils').get('tel/' + id + '.x'), '1');
  const { blobs } = await boite('sauvegardes').list();
  assert.ok(blobs.some(b => b.key.endsWith(id)) && !blobs.some(b => b.key.startsWith('2020')));
  process.env.CONTEXT = 'deploy-preview';
  try { assert.equal(await boite('commerces').get(id), null); } finally { delete process.env.CONTEXT; }
});
