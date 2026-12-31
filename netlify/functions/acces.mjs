// Portes d'entrée publiques d'un vrai commerce : connexion, invitation, nouveau client. Limitées par adresse IP.
import { biscuit, chiffrer, comptes, empreinte, invitation, ouvrir, verifier } from '../lib/acces.mjs';
import { corps, erreur, json, text } from '../lib/caisse.mjs';
import { Refus, checkId, estCommerce, rand, read, update } from '../lib/fiches.mjs';

// shortcut: toutes les cartes d'un commerce sont dans une seule fiche, passer à une base de données avant 2 000 clients par commerce
const MAX_CARDS = 2000, QUART = 9e5;
const LEURRE = 'leurre.' + 'A'.repeat(43);
const courriel = v => text(v, 200).toLowerCase();
const commerce = id => { if (!estCommerce(checkId(id))) throw new Refus(404, 'Ce commerce n’est plus sur Adora.'); return id; };

const actions = {
  async voir({ id, t }) {
    const d = await read(commerce(id)), { r, nom } = invitation(d, t);
    return { r, nom, shop: d.shop, email: r === 'patron' ? d.email : undefined };
  },
  async activer({ id, t, email, mdp }) {
    const d = await read(commerce(id)), e = courriel(email);
    if (invitation(d, t).r !== 'patron') throw new Refus(403, 'Ce lien ouvre seulement la caisse.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Refus(400, 'Vérifiez l’adresse e-mail.');
    if (typeof mdp !== 'string' || mdp.length < 10 || mdp.length > 200) throw new Refus(400, 'Choisissez un mot de passe d’au moins 10 caractères.');
    const garde = await chiffrer(mdp);
    const { modified } = await comptes().set(empreinte(e), id, { onlyIfNew: true });
    if (!modified && await comptes().get(empreinte(e)) !== id) throw new Refus(409, 'Cet e-mail est déjà utilisé par un autre commerce.');
    const { cookie, avant } = await update(id, x => {
      invitation(x, t); delete x.inv[empreinte(t)];
      const avant = x.email;
      Object.assign(x, { email: e, mdp: garde, ko: undefined });
      // Un nouveau mot de passe déconnecte les anciens téléphones du gérant
      x.ses = Object.fromEntries(Object.entries(x.ses ?? {}).filter(([, s]) => s.r !== 'patron'));
      return { cookie: ouvrir(x, id, 'patron'), avant };
    });
    if (avant && avant !== e) await comptes().delete(empreinte(avant));
    return { cookie };
  },
  entrer: ({ id, t }) => update(commerce(id), d => {
    const { r, nom } = invitation(d, t);
    if (r !== 'caisse') throw new Refus(403, 'Choisissez d’abord un mot de passe.');
    delete d.inv[empreinte(t)];
    return { cookie: ouvrir(d, id, r, nom) };
  }),
  async connexion({ email, mdp }) {
    const e = courriel(email), id = await comptes().get(empreinte(e)), now = Date.now();
    const d = id && await read(id).catch(x => { if (x instanceof Refus) return null; throw x; }), sur = d?.email === e;
    if (sur && d.ko?.n >= 10 && now - d.ko.t < QUART) throw new Refus(429, 'Trop d’essais. Réessayez dans 15 minutes.');
    if (!await verifier(text(mdp, 200) && mdp, sur ? d.mdp : LEURRE) || !sur) {
      if (sur) await update(id, x => { x.ko = { n: (now - (x.ko?.t ?? 0) < QUART ? x.ko.n : 0) + 1, t: now }; });
      throw new Refus(403, 'E-mail ou mot de passe incorrect.');
    }
    return { cookie: await update(id, x => { delete x.ko; return ouvrir(x, id, 'patron'); }) };
  },
  rejoindre: ({ id, nom }) => update(commerce(id), d => {
    if (!d.goal || d.off) throw new Refus(403, 'Cette carte n’est pas disponible pour l’instant.');
    if (Object.keys(d.cards).length >= MAX_CARDS) throw new Refus(429, 'Ce commerce ne peut plus ajouter de cartes pour l’instant.');
    const c = rand(9);
    d.num = (d.num ?? 0) + 1;
    d.cards[c] = { name: text(nom, 30) || 'Client ' + d.num, st: d.accueil ?? 0, cree: Date.now() };
    return { c };
  }),
};

export default async req => {
  try {
    const b = await corps(req, actions), { cookie, ...out } = await actions[b.a](b);
    return json(out, 200, cookie ? biscuit(cookie) : {});
  } catch (e) { return erreur(e); }
};
export const config = { path: '/api/acces', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
