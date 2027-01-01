// Espace d'un vrai commerce : caisse, clients, messages, récompense et équipe. La carte elle-même est faite par Adora. Et la carte vue par le client.
import { biscuit, droit, estGestion, inviter, qui } from '../lib/acces.mjs';
import * as apple from '../lib/apple.mjs';
import { aRelancer, compter, corps, erreur, json, message, mois, passage, recompense, reglages, tampon, text } from '../lib/caisse.mjs';
import { Refus, cardOf, checkId, estCommerce, read, update } from '../lib/fiches.mjs';
import * as google from '../lib/google.mjs';

const pub = async (d, id) => ({ shop: d.shop, type: d.type, bg: d.bg, goal: d.goal, gift: d.gift, mode: d.mode, paliers: d.paliers, fg: d.fg, proche: d.proche, accueil: d.accueil || undefined, avis: d.avis || undefined, logo: d.logo && `/api/google/image?id=${id}&t=logo&v=${d.v}`, banniere: d.banniere ? `/api/google/image?id=${id}&t=banniere&v=${d.v}` : undefined, wallet: apple.ready(), google: await google.ready() });
// Les jetons de notification des iPhone (dev) ne sortent jamais du serveur
const face = ({ name, st, ev, vu, cree }) => ({ name, st, ev, vu, cree });
// À qui écrire
const ABSENT = 30 * 864e5;
const CIBLES = { tous: () => true, absents: c => Date.now() - passage(c) > ABSENT, prets: (c, d) => c.st >= (d.paliers?.[0].n ?? d.goal) };
const viser = (d, cible) => Object.fromEntries(Object.entries(d.cards).filter(([, c]) => CIBLES[cible](c, d)));
function image(v) {
  if (!v) return undefined;
  if (typeof v !== 'string' || v.length > 1.2e5 || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(v)) throw new Refus(400, 'Ce logo ne convient pas. Essayez une autre image.');
  return v;
}
// Photo derrière les tampons, déjà recadrée et compressée par la page
function banniere(v) {
  if (!v) return undefined;
  if (typeof v !== 'string' || v.length > 2.5e5 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(v)) throw new Refus(400, 'Cette bannière ne convient pas. Essayez une autre image.');
  return v;
}
// Seulement une adresse de Google : le lien s'affiche sur la carte des clients
function lienAvis(v) {
  if (!v) return null;
  const u = URL.canParse(v) && new URL(v);
  if (!u || u.protocol !== 'https:' || u.href.length > 400 || !/^(g\.page|goo\.gl|maps\.app\.goo\.gl|((www|maps|search)\.)?google\.(com|fr))$/.test(u.hostname)) throw new Refus(400, 'Ce lien n’est pas un lien Google. Collez celui de votre fiche, il commence souvent par https://g.page.');
  return u.href;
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
  stamp(d, b) { let n = b.n === -1 ? -1 : 1; if (d.mode === 'points') { n = b.n; if (!Number.isInteger(n) || !n || Math.abs(n) > 1000) throw new Refus(400, 'Indiquez un nombre de points entre 1 et 1000.'); } const card = tampon(d, b.c, n); if (n > 0) { if (card.rel > passage(card)) compter(d, 'v'); card.vu = Date.now(); } compter(d, 't', n); return { card, pushed: { [b.c]: card } }; },
  redeem(d, b) { const card = recompense(d, b.c, b.p); compter(d, 'r'); return { card, pushed: { [b.c]: card } }; },
};
const patron = {
  message(d, b) {
    const cible = b.cible ?? 'tous';
    if (!Object.hasOwn(CIBLES, cible)) throw new Refus(400, 'Demande incomprise.');
    const pushed = viser(d, cible), sent = Object.keys(pushed).length;
    if (!sent) throw new Refus(409, 'Aucun client ne correspond pour l’instant.');
    const m = message(d, b.m, Object.values(pushed));
    d.msgs = [{ m, cible, sent, t: Date.now() }, ...(d.msgs ?? [])].slice(0, 5);
    // `m` part sur la classe Google, donc à tous : un message ciblé passe par chaque carte
    return { m: cible === 'tous' ? m : undefined, sent, pushed };
  },
  reglages(d, b, adora) {
    // Le gérant ne change que la récompense et le nombre de tampons
    if (!adora) {
      const { goal, gift, paliers } = reglages({ shop: d.shop, type: d.type, bg: d.bg, mode: d.mode, paliers: b.paliers, goal: b.goal, gift: b.gift });
      Object.assign(d, { goal, gift, paliers, v: (d.v ?? 0) + 1 });
      if (d.accueil >= d.goal) d.accueil = d.goal - 1;
      for (const card of Object.values(d.cards)) card.up = Date.now();
      return { m: null, pushed: d.cards };
    }
    const { lieu, ...carte } = reglages({ ...b, lieu: b.lieu ?? undefined }), contact = text(b.contact, 120);
    if (!contact) throw new Refus(400, 'Indiquez l’adresse et le téléphone du commerce.');
    // Les soldes des clients ne se convertissent pas d'un type de carte à l'autre
    if (d.goal && carte.mode !== d.mode && Object.keys(d.cards).length) throw new Refus(409, 'Des clients ont déjà cette carte : on ne peut plus passer des tampons aux points, ou l’inverse.');
    if ('fg' in b) { if (b.fg && !/^#[0-9a-f]{6}$/i.test(b.fg)) throw new Refus(400, 'Couleur inconnue.'); d.fg = b.fg || undefined; }
    if ('proche' in b) d.proche = text(b.proche, 80) || undefined;
    Object.assign(d, carte, { contact, v: (d.v ?? 0) + 1 });
    if (d.mode === 'points') d.accueil = 0; else if (d.accueil >= d.goal) d.accueil = d.goal - 1;
    // Absent : inchangé. Vide ou null : retiré.
    if ('logo' in b) d.logo = image(b.logo);
    if ('banniere' in b) d.banniere = banniere(b.banniere);
    if ('lieu' in b) d.lieu = lieu;
    for (const card of Object.values(d.cards)) card.up = Date.now();
    return { m: null, pushed: d.cards };
  },
  // Relance automatique, tampons de bienvenue, avis Google. Absent : inchangé.
  fideliser(d, b) {
    if ('relance' in b) {
      const j = Number(b.relance?.j), m = text(b.relance?.m, 120);
      if (![0, 15, 30, 60].includes(j)) throw new Refus(400, 'Choisissez un délai.');
      if (j && !m) throw new Refus(400, 'Écrivez un message.');
      d.relance = j ? { j, m } : null;
    }
    if ('accueil' in b) {
      if (![0, 1, 2, 3].includes(b.accueil) || b.accueil >= d.goal || (b.accueil && d.mode === 'points')) throw new Refus(400, 'Offrez moins de tampons que la carte n’en demande.');
      d.accueil = b.accueil;
    }
    if (!('avis' in b)) return {};
    d.avis = lienAvis(b.avis);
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
      ...(role !== 'caisse' && { contact: d.contact, lieu: !!d.lieu, mois: { t: 0, r: 0, l: 0, v: 0, ...d.mois?.[mois()] }, relance: d.relance ?? null, demain: aRelancer(d).length, nouveaux: Object.values(d.cards).filter(c => c.cree && mois(c.cree) === mois()).length, msgs: d.msgs ?? [],
        cibles: Object.fromEntries(Object.keys(CIBLES).map(k => [k, Object.keys(viser(d, k)).length])),
         equipe: adora ? [] : Object.entries(d.ses ?? {}).filter(([, s]) => s.r === 'caisse').map(([s, { nom }]) => ({ s, nom })) }),
    });
    const b = await corps(req, actions);
    // Les tampons offerts se choisissent aussi à la création de la carte
    if (adora && !['reglages', 'situer'].includes(b.a) && !(b.a === 'fideliser' && Object.keys(b).join() === 'a,accueil')) throw new Refus(403, 'Réservé au commerce.');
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
