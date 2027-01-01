// Gestion d'Adora : créer un commerce, renvoyer son lien d'accès, le mettre en pause ou le supprimer
import { comptes, empreinte, estGestion, inviter } from '../lib/acces.mjs';
import { oublier } from '../lib/apple.mjs';
import { corps, erreur, json, text } from '../lib/caisse.mjs';
import { Refus, boite, checkId, estCommerce, rand, read, update } from '../lib/fiches.mjs';
import { fermer } from '../lib/google.mjs';

const commerce = id => { if (!estCommerce(checkId(id))) throw new Refus(404, 'Commerce inconnu.'); return id; };
const actions = {
  // `key` signe les jetons des cartes Apple, comme dans la démo
  async creer(b) {
    const shop = text(b.shop, 28), id = 'c-' + rand(12);
    if (!shop) throw new Refus(400, 'Indiquez le nom du commerce.');
    const d = { key: rand(18), shop, cree: Date.now(), cards: {} }, t = inviter(d, 'patron', undefined, 7);
    await boite('commerces').setJSON(id, d, { onlyIfNew: true });
    return { id, t };
  },
  inviter: async b => ({ id: b.id, t: await update(commerce(b.id), d => inviter(d, 'patron', undefined, 7)) }),
  pause: b => update(commerce(b.id), d => { d.off = b.off === true; return {}; }),
  async supprimer(b) {
    const d = await read(commerce(b.id));
    if (b.nom !== d.shop) throw new Refus(400, 'Le nom ne correspond pas : rien n’a été supprimé.');
    await boite('commerces').delete(b.id);
    if (d.email && await comptes().get(empreinte(d.email)) === b.id) await comptes().delete(empreinte(d.email));
    await Promise.all([oublier(b.id, d.cards), fermer(b.id, d.cards)]);
    return {};
  },
};

export default async req => {
  try {
    if (!estGestion(req)) throw new Refus(403, 'Ce lien de gestion n’est pas le bon.');
    if (req.method === 'GET') {
      // shortcut: relit chaque commerce, à remplacer par une base de données vers 100 commerces
      const { blobs } = await boite('commerces').list(), tous = await Promise.all(blobs.map(async ({ key }) => [key, await boite('commerces').get(key, { type: 'json' })]));
      return json({ commerces: tous.filter(([, d]) => d).map(([id, d]) => ({ id, shop: d.shop, email: d.email, cree: d.cree, off: !!d.off, pret: !!d.goal, mode: d.mode, cartes: Object.keys(d.cards).length, mois: d.mois ?? {} })).sort((a, b) => b.cree - a.cree) });
    }
    const b = await corps(req, actions);
    return json(await actions[b.a](b));
  } catch (e) { return erreur(e); }
};
export const config = { path: '/api/gestion' };
