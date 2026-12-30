// Démo à deux téléphones : une fiche par démonstration, sans donnée personnelle, effacée après 7 jours.
import { Refus, cardOf, estCommerce, rand, read, store, update } from '../lib/fiches.mjs';
import { corps, erreur, json, message, recompense, reglages, tampon } from '../lib/caisse.mjs';
import { push, ready } from '../lib/apple.mjs';
import * as google from '../lib/google.mjs';

const MAX_CARDS = 50, MAX_DEMOS = 500;
const pub = async ({ shop, type, bg, goal, gift }) => ({ shop, type, bg, goal, gift, wallet: ready(), google: await google.ready() });
// Les jetons de notification des iPhone (dev) ne sortent jamais du serveur
const face = ({ name, st, ev }) => ({ name, st, ev });
const checkKey = (d, key) => { if (!key || key !== d.key) throw new Refus(403, 'Accès réservé au commerçant.'); };

const demo = id => { if (estCommerce(String(id))) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.'); };

const actions = {
  async create(b) {
    const carte = reglages(b);
    const { blobs } = await store().list();
    if (blobs.length >= MAX_DEMOS) throw new Refus(429, 'Trop de démos en cours. Réessayez demain.');
    const id = new Date().toISOString().slice(0, 10).replaceAll('-', '') + '-' + rand(9), key = rand(18);
    await store().setJSON(id, { key, ...carte, cards: {} }, { onlyIfNew: true });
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
    const card = tampon(d, b.c, b.n === -1 ? -1 : 1);
    return { card: face(card), pushed: { [b.c]: card } };
  }),
  redeem: b => update(b.id, d => {
    checkKey(d, b.key);
    const card = recompense(d, b.c);
    return { card: face(card), pushed: { [b.c]: card } };
  }),
  message: b => update(b.id, d => {
    checkKey(d, b.key);
    const m = message(d, b.m);
    return { sent: Object.keys(d.cards).length, pushed: d.cards, m };
  }),
};

export default async req => {
  try {
    if (req.method === 'GET') {
      const q = new URL(req.url).searchParams;
      if (!q.has('id')) return json({ wallet: ready() });
      demo(q.get('id'));
      const d = await read(q.get('id'));
      if (q.has('c')) return json({ shop: await pub(d), card: face(cardOf(d, q.get('c'))) });
      const key = req.headers.get('x-cle');
      if (!key) return json({ shop: await pub(d) });
      checkKey(d, key);
      return json({ shop: await pub(d), cards: Object.fromEntries(Object.entries(d.cards).map(([c, card]) => [c, face(card)])) });
    }
    const b = await corps(req, actions);
    demo(b.id);
    const { pushed, m, ...out } = await actions[b.a](b);
    if (pushed) await Promise.all([push(b.id, pushed), google.push(b.id, pushed, new URL(req.url).origin, m)]);
    return json(out);
  } catch (e) { return erreur(e); }
};
export const config = { path: '/api/demo' };
