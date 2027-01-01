// Règles de la carte et des tampons, communes à la démo et aux vrais commerces
import { Refus, cardOf } from './fiches.mjs';

const TYPES = ['boulangerie', 'café', 'restaurant', 'coiffeur', 'beauté', 'fleuriste', 'boutique', 'autre'];
export const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
export const erreur = e => {
  if (e instanceof Refus) return json({ error: e.message }, e.status);
  console.error(e);
  return json({ error: 'Le service ne répond pas. Réessayez.' }, 500);
};
export async function corps(req, actions) {
  if (req.method !== 'POST') throw new Refus(405, 'Méthode refusée.');
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object' || !Object.hasOwn(actions, b.a)) throw new Refus(400, 'Demande incomprise.');
  return b;
}
// Le lieu ne sert qu'à proposer la carte sur l'écran verrouillé à proximité
const place = p => {
  if (p === undefined) return undefined;
  const [lat, lng] = [p?.lat, p?.lng];
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || typeof lat !== 'number' || typeof lng !== 'number') throw new Refus(400, 'Position inconnue.');
  return { lat, lng };
};
// Carte à points : jusqu'à 5 récompenses, rangées de la moins chère à la plus chère
function paliers(v) {
  const p = (Array.isArray(v) ? v : []).map(x => ({ n: Number(x?.n), gift: text(x?.gift, 40) })).sort((a, b) => a.n - b.n);
  if (!p.length || p.length > 5 || p.some(x => !Number.isInteger(x.n) || x.n < 1 || x.n > 10000 || !x.gift) || new Set(p.map(x => x.n)).size !== p.length) throw new Refus(400, 'Chaque récompense demande son nombre de points, différent des autres. Cinq récompenses au plus.');
  return p;
}
export function reglages(b) {
  const pts = b.mode === 'points' ? paliers(b.paliers) : undefined, dernier = pts?.at(-1);
  const shop = text(b.shop, 28), gift = dernier?.gift ?? text(b.gift, 40), goal = dernier?.n ?? Number(b.goal);
  if (!shop || !gift) throw new Refus(400, 'Indiquez le nom du commerce et la récompense.');
  if (!pts && (!Number.isInteger(goal) || goal < 2 || goal > 20)) throw new Refus(400, 'Choisissez entre 2 et 20 tampons.');
  if (!/^#[0-9a-f]{6}$/i.test(b.bg ?? '') || !TYPES.includes(b.type)) throw new Refus(400, 'Couleur ou activité inconnue.');
  return { shop, type: b.type, bg: b.bg, goal, gift, mode: pts && 'points', paliers: pts, lieu: place(b.lieu) };
}

// Totaux du mois : t tampons, r récompenses, l relances, v clients revenus après une relance
export const mois = (t = Date.now()) => new Date(t).toLocaleDateString('sv', { timeZone: 'Europe/Paris' }).slice(0, 7);
export const compter = (d, quoi, n = 1) => { const m = (d.mois ??= {})[mois()] ??= { t: 0, r: 0 }; m[quoi] = Math.max(0, (m[quoi] ?? 0) + n); };
const stamps = n => n + (n > 1 ? ' tampons' : ' tampon');
const points = n => n + (n > 1 ? ' points' : ' point');
const note = (card, m) => { card.ev = { i: (card.ev?.i ?? 0) + 1, m }; card.up = Date.now(); };
export function tampon(d, c, n) {
  const card = cardOf(d, c);
  card.st = Math.max(0, card.st + n);
  if (d.mode === 'points') {
    const p = d.paliers.filter(x => card.st >= x.n).pop();
    note(card, n < 0 ? `Points retirés. Vous en avez ${card.st}.` : p ? `Récompense disponible : ${p.gift}` : `Vous avez maintenant ${points(card.st)}.`);
    return card;
  }
  note(card, n < 0 ? `Tampon retiré. Vous en avez ${card.st}.` : card.st >= d.goal ? `Récompense disponible : ${d.gift}` : `Un tampon de plus. Vous avez ${stamps(card.st)} sur ${d.goal}.`);
  return card;
}
export function recompense(d, c, n) {
  const card = cardOf(d, c);
  if (d.mode === 'points') {
    const p = d.paliers.find(x => x.n === n);
    if (!p || card.st < p.n) throw new Refus(409, 'Il manque encore des points.');
    card.st -= p.n;
    note(card, `Récompense utilisée : ${p.gift}. Il vous reste ${points(card.st)}.`);
    return card;
  }
  if (card.st < d.goal) throw new Refus(409, 'Il manque encore des tampons.');
  card.st -= d.goal;
  note(card, 'Récompense utilisée. Merci et à bientôt !');
  return card;
}
// Clients à relancer : absents depuis `j` jours, avec une carte dans un Wallet, et pas déjà relancés depuis leur dernier passage.
// Un client jamais revenu compte à partir du jour où il a pris la carte.
export const passage = c => c.vu ?? c.cree ?? 0;
export const aRelancer = d => (!d.relance || d.off ? [] : Object.entries(d.cards).filter(([, c]) => (c.g || Object.keys(c.dev ?? {}).length) && Date.now() - passage(c) > d.relance.j * 864e5 && !(c.rel > passage(c))));
export function message(d, v, cartes = Object.values(d.cards)) {
  const m = text(v, 120);
  if (!m) throw new Refus(400, 'Écrivez un message.');
  cartes.forEach(c => note(c, m));
  return m;
}
