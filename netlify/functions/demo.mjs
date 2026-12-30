// Démo à deux téléphones : une fiche par démonstration, sans donnée personnelle, effacée après 7 jours.
import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const TYPES = ['boulangerie', 'café', 'restaurant', 'coiffeur', 'fleuriste', 'autre'];
const MAX_CARDS = 50, MAX_DEMOS = 500;
const store = () => getStore({ name: 'demo', consistency: 'strong' });
const rand = n => randomBytes(n).toString('base64url');
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
class Refus extends Error { constructor(status, message) { super(message); this.status = status; } }

const pub = ({ shop, type, bg, goal, gift }) => ({ shop, type, bg, goal, gift });
const note = (card, m) => { card.ev = { i: (card.ev?.i ?? 0) + 1, m }; };
const cardOf = (d, c) => {
  if (typeof c !== 'string' || !Object.hasOwn(d.cards, c)) throw new Refus(404, 'Cette carte n’existe pas.');
  return d.cards[c];
};
const checkId = id => {
  if (!/^\d{8}-[\w-]{12}$/.test(id ?? '')) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.');
  return id;
};
const checkKey = (d, key) => { if (!key || key !== d.key) throw new Refus(403, 'Accès réservé au commerçant.'); };

// Relit et réessaie si un autre téléphone a écrit entre-temps
async function update(id, change) {
  for (let i = 0; i < 6; i++) {
    const r = await store().getWithMetadata(checkId(id), { type: 'json', consistency: 'strong' });
    if (!r) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.');
    const out = change(r.data);
    const { modified } = await store().setJSON(id, r.data, { onlyIfMatch: r.etag });
    if (modified) return out;
  }
  throw new Refus(409, 'Trop de demandes en même temps. Réessayez.');
}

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
    await store().setJSON(id, { key, shop, type: b.type, bg: b.bg, goal, gift, cards: {} }, { onlyIfNew: true });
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
    return { card };
  }),
  redeem: b => update(b.id, d => {
    checkKey(d, b.key);
    const card = cardOf(d, b.c);
    if (card.st < d.goal) throw new Refus(409, 'Il manque encore des tampons.');
    card.st -= d.goal;
    note(card, 'Récompense utilisée. Merci et à bientôt !');
    return { card };
  }),
  message: b => update(b.id, d => {
    checkKey(d, b.key);
    const m = text(b.m, 120);
    if (!m) throw new Refus(400, 'Écrivez un message.');
    Object.values(d.cards).forEach(c => note(c, m));
    return { sent: Object.keys(d.cards).length };
  }),
};

export default async req => {
  try {
    if (req.method === 'GET') {
      const q = new URL(req.url).searchParams;
      const d = await store().get(checkId(q.get('id')), { type: 'json', consistency: 'strong' });
      if (!d) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.');
      if (q.has('c')) return json({ shop: pub(d), card: cardOf(d, q.get('c')) });
      const key = req.headers.get('x-cle');
      if (!key) return json({ shop: pub(d) });
      checkKey(d, key);
      return json({ shop: pub(d), cards: d.cards });
    }
    if (req.method !== 'POST') throw new Refus(405, 'Méthode refusée.');
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object' || !Object.hasOwn(actions, b.a)) throw new Refus(400, 'Demande incomprise.');
    return json(await actions[b.a](b));
  } catch (e) {
    if (e instanceof Refus) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Le service ne répond pas. Réessayez.' }, 500);
  }
};
export const config = { path: '/api/demo' };
