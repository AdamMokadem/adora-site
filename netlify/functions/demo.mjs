// Démo à deux téléphones : une fiche par démonstration, sans donnée personnelle, effacée après 7 jours.
import { Refus, cardOf, rand, read, store, update } from '../lib/fiches.mjs';
import { push, ready } from '../lib/apple.mjs';
import * as google from '../lib/google.mjs';

const TYPES = ['boulangerie', 'café', 'restaurant', 'coiffeur', 'fleuriste', 'autre'];
const MAX_CARDS = 50, MAX_DEMOS = 500;
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
const pub = async ({ shop, type, bg, goal, gift }) => ({ shop, type, bg, goal, gift, wallet: ready(), google: await google.ready() });
// Les jetons de notification des iPhone (dev) ne sortent jamais du serveur
const face = ({ name, st, ev }) => ({ name, st, ev });
const note = (card, m) => { card.ev = { i: (card.ev?.i ?? 0) + 1, m }; card.up = Date.now(); };
const checkKey = (d, key) => { if (!key || key !== d.key) throw new Refus(403, 'Accès réservé au commerçant.'); };
// Le lieu ne sert qu'à proposer la carte sur l'écran verrouillé à proximité
const place = p => {
  if (p === undefined) return undefined;
  const [lat, lng] = [p?.lat, p?.lng];
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || typeof lat !== 'number' || typeof lng !== 'number') throw new Refus(400, 'Position inconnue.');
  return { lat, lng };
};

const stamps = n => n + (n > 1 ? ' tampons' : ' tampon');
const actions = {
  async create(b) {
    const shop = text(b.shop, 28), gift = text(b.gift, 40), goal = Number(b.goal);
    if (!shop || !gift) throw new Refus(400, 'Indiquez le nom du commerce et la récompense.');
    if (!Number.isInteger(goal) || goal < 2 || goal > 20) throw new Refus(400, 'Choisissez entre 2 et 20 tampons.');
    if (!/^#[0-9a-f]{6}$/i.test(b.bg ?? '') || !TYPES.includes(b.type)) throw new Refus(400, 'Couleur ou activité inconnue.');
    const { blobs } = await store().list();
    if (blobs.length >= MAX_DEMOS) throw new Refus(429, 'Trop de démos en cours. Réessayez demain.');
    const id = new Date().toISOString().slice(0, 10).replaceAll('-', '') + '-' + rand(9), key = rand(18);
    await store().setJSON(id, { key, shop, type: b.type, bg: b.bg, goal, gift, lieu: place(b.lieu), cards: {} }, { onlyIfNew: true });
    return { id, key };
  },
  join: b => update(b.id, d => {
    const n = Object.keys(d.cards).length;
    if (n >= MAX_CARDS) throw new Refus(429, 'Cette démo a atteint 50 cartes.');
    const c = rand(9);
    d.cards[c] = { name: 'Client ' + (n + 1), st: 0 };
    return { c };
  }),
  stamp: b => update(b.id, d => {
    checkKey(d, b.key);
    const card = cardOf(d, b.c), n = b.n === -1 ? -1 : 1;
    card.st = Math.max(0, card.st + n);
    note(card, n < 0 ? `Tampon retiré. Vous en avez ${card.st}.` : card.st >= d.goal ? `Récompense disponible : ${d.gift}` : `Un tampon de plus. Vous avez ${stamps(card.st)} sur ${d.goal}.`);
    return { card: face(card), pushed: { [b.c]: card } };
  }),
  redeem: b => update(b.id, d => {
    checkKey(d, b.key);
    const card = cardOf(d, b.c);
    if (card.st < d.goal) throw new Refus(409, 'Il manque encore des tampons.');
    card.st -= d.goal;
    note(card, 'Récompense utilisée. Merci et à bientôt !');
    return { card: face(card), pushed: { [b.c]: card } };
  }),
  message: b => update(b.id, d => {
    checkKey(d, b.key);
    const m = text(b.m, 120);
    if (!m) throw new Refus(400, 'Écrivez un message.');
    Object.values(d.cards).forEach(c => note(c, m));
    return { sent: Object.keys(d.cards).length, pushed: d.cards };
  }),
};

export default async req => {
  try {
    if (req.method === 'GET') {
      const q = new URL(req.url).searchParams;
      if (!q.has('id')) return json({ wallet: ready() });
      const d = await read(q.get('id'));
      if (q.has('c')) return json({ shop: await pub(d), card: face(cardOf(d, q.get('c'))) });
      const key = req.headers.get('x-cle');
      if (!key) return json({ shop: await pub(d) });
      checkKey(d, key);
      return json({ shop: await pub(d), cards: Object.fromEntries(Object.entries(d.cards).map(([c, card]) => [c, face(card)])) });
    }
    if (req.method !== 'POST') throw new Refus(405, 'Méthode refusée.');
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object' || !Object.hasOwn(actions, b.a)) throw new Refus(400, 'Demande incomprise.');
    const { pushed, ...out } = await actions[b.a](b);
    if (pushed) await Promise.all([push(b.id, pushed), google.push(b.id, pushed, new URL(req.url).origin)]);
    return json(out);
  } catch (e) {
    if (e instanceof Refus) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Le service ne répond pas. Réessayez.' }, 500);
  }
};
export const config = { path: '/api/demo' };
