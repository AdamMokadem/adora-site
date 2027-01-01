// Espace d'un vrai commerce : caisse, clients, messages, récompense et équipe. La carte elle-même est faite par Adora. Et la carte vue par le client.
import { biscuit, droit, estGestion, inviter, qui } from '../lib/acces.mjs';
import * as apple from '../lib/apple.mjs';
import { corps, erreur, json, message, recompense, reglages, tampon, text } from '../lib/caisse.mjs';
import { Refus, cardOf, checkId, estCommerce, read, update } from '../lib/fiches.mjs';
import * as google from '../lib/google.mjs';

const pub = async (d, id) => ({ shop: d.shop, type: d.type, bg: d.bg, goal: d.goal, gift: d.gift, logo: d.logo && `/api/google/image?id=${id}&t=logo&v=${d.v}`, wallet: apple.ready(), google: await google.ready() });
// Les jetons de notification des iPhone (dev) ne sortent jamais du serveur
const face = ({ name, st, ev, vu }) => ({ name, st, ev, vu });
const mois = () => new Date().toLocaleDateString('sv', { timeZone: 'Europe/Paris' }).slice(0, 7);
const compter = (d, quoi, n = 1) => { const m = (d.mois ??= {})[mois()] ??= { t: 0, r: 0 }; m[quoi] = Math.max(0, m[quoi] + n); };
function image(v) {
  if (!v) return undefined;
  if (typeof v !== 'string' || v.length > 1.2e5 || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(v)) throw new Refus(400, 'Ce logo ne convient pas. Essayez une autre image.');
  return v;
}

// Adresses de France qui commencent comme la saisie, les plus proches de Paris d'abord (service public de l'IGN, sans clé)
async function situer(v) {
  const q = text(v, 95);
  if (q.length < 3) return { lieux: [] };
  const r = await fetch('https://data.geopf.fr/geocodage/search?' + new URLSearchParams({ q, autocomplete: 1, index: 'address', limit: 15, lat: 48.8566, lon: 2.3522 }), { signal: AbortSignal.timeout(8000) });
  if (r.status === 400) return { lieux: [] }; // saisie que l'IGN ne sait pas chercher
  if (!r.ok) throw new Error('Géocodage ' + r.status);
  return { lieux: (await r.json()).features.filter(f => ['housenumber', 'street', 'locality'].includes(f.properties.type)).map(({ geometry: { coordinates: [lng, lat] }, properties: { label } }) => ({ label, lat, lng })) };
}

const caisse = {
  stamp(d, b) { const n = b.n === -1 ? -1 : 1, card = tampon(d, b.c, n); if (n > 0) card.vu = Date.now(); compter(d, 't', n); return { card, pushed: { [b.c]: card } }; },
  redeem(d, b) { const card = recompense(d, b.c); compter(d, 'r'); return { card, pushed: { [b.c]: card } }; },
};
const patron = {
  message(d, b) { return { m: message(d, b.m), sent: Object.keys(d.cards).length, pushed: d.cards }; },
  reglages(d, b, adora) {
    // Le gérant ne change que la récompense et le nombre de tampons
    if (!adora) {
      const { goal, gift } = reglages({ shop: d.shop, type: d.type, bg: d.bg, goal: b.goal, gift: b.gift });
      Object.assign(d, { goal, gift, v: (d.v ?? 0) + 1 });
      for (const card of Object.values(d.cards)) card.up = Date.now();
      return { m: null, pushed: d.cards };
    }
    const { lieu, ...carte } = reglages({ ...b, lieu: b.lieu ?? undefined }), contact = text(b.contact, 120);
    if (!contact) throw new Refus(400, 'Indiquez l’adresse et le téléphone du commerce.');
    Object.assign(d, carte, { contact, v: (d.v ?? 0) + 1 });
    // Absent : inchangé. Vide ou null : retiré.
    if ('logo' in b) d.logo = image(b.logo);
    if ('lieu' in b) d.lieu = lieu;
    for (const card of Object.values(d.cards)) card.up = Date.now();
    return { m: null, pushed: d.cards };
  },
  effacer(d, b) { const card = cardOf(d, b.c); delete d.cards[b.c]; return { partis: { [b.c]: card } }; },
  inviter(d, b) {
    const nom = text(b.nom, 30);
    if (!nom) throw new Refus(400, 'Indiquez le prénom.');
    return { t: inviter(d, 'caisse', nom, 1) };
  },
  retirer(d, b) { if (d.ses[b.s]?.r === 'caisse') delete d.ses[b.s]; return {}; },
};
const actions = { ...caisse, ...patron, sortir: null, situer: null };

export default async req => {
  try {
    const url = new URL(req.url), q = url.searchParams;
    if (req.method === 'GET' && q.has('id')) {
      const id = checkId(q.get('id')), d = estCommerce(id) ? await read(id) : null;
      if (!d?.goal) throw new Refus(404, 'Cette carte n’est pas encore prête.');
      return json({ shop: await pub(d, id), ...(q.has('c') && { card: face(cardOf(d, q.get('c'))) }) });
    }
    // Gestion d'Adora : fait la carte d'un commerce, sans voir ses clients
    const gere = req.headers.get('x-commerce'), adora = gere !== null;
    if (adora && !estGestion(req)) throw new Refus(403, 'Ce lien de gestion n’est pas le bon.');
    const { id, cle, d, role } = adora ? { id: checkId(gere), d: await read(checkId(gere)), role: 'adora' } : await qui(req);
    if (adora && !estCommerce(id)) throw new Refus(404, 'Commerce inconnu.');
    if (req.method === 'GET') return json({
      id, role, off: d.off, shop: await pub(d, id), cards: adora ? {} : Object.fromEntries(Object.entries(d.cards).map(([c, card]) => [c, face(card)])),
      ...(role !== 'caisse' && { contact: d.contact, lieu: !!d.lieu, mois: d.mois?.[mois()] ?? { t: 0, r: 0 }, equipe: adora ? [] : Object.entries(d.ses ?? {}).filter(([, s]) => s.r === 'caisse').map(([s, { nom }]) => ({ s, nom })) }),
    });
    const b = await corps(req, actions);
    if (adora && !['reglages', 'situer'].includes(b.a)) throw new Refus(403, 'Réservé au commerce.');
    if (b.a === 'sortir') { await update(id, x => { delete x.ses?.[cle]; }); return json({}, 200, biscuit('', 0)); }
    if (b.a === 'situer') {
      if (!adora) throw new Refus(403, 'Réservé à Adora.');
      return json(await situer(b.q).catch(e => { console.error(e); throw new Refus(502, 'La recherche d’adresse ne répond pas. Réessayez dans un instant.'); }));
    }
    const { pushed, partis, m, card, ...out } = await update(id, x => {
      if (!adora && droit(x, cle) !== 'patron' && !Object.hasOwn(caisse, b.a)) throw new Refus(403, 'Réservé au gérant.');
      if (x.off && !adora) throw new Refus(403, 'Ce compte est en pause. Contactez Adora.');
      if (!x.goal && !(adora && b.a === 'reglages')) throw new Refus(409, 'Votre carte n’est pas encore prête.');
      return actions[b.a](x, b, adora);
    });
    if (pushed) await Promise.all([apple.push(id, pushed), google.push(id, pushed, url.origin, m)]);
    if (partis) await Promise.all([apple.oublier(id, partis), google.fermer(id, partis)]);
    return json({ ...out, ...(card && { card: face(card) }) });
  } catch (e) { return erreur(e); }
};
export const config = { path: '/api/commerce' };
