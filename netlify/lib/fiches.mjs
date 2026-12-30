// Fiches des commerces et des démos : lecture et écriture, partagées par la caisse et par les Wallet
import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const store = () => getStore({ name: 'demo', consistency: 'strong' });
// Données des vrais commerces : à Francfort, et à part pour les aperçus de pull request, qui partagent sinon le stockage du site.
export const boite = name => {
  const lieu = globalThis.Netlify?.context?.deploy?.context ?? process.env.CONTEXT ?? 'production';
  return getStore({ name: lieu === 'production' ? name : `${name}-${lieu}`, region: 'eu-central-1', consistency: 'strong' });
};
export const estCommerce = id => id.startsWith('c-');
const chez = id => (estCommerce(id) ? boite('commerces') : store());
// Une démo porte sa date de création au début de son identifiant
export const debut = id => Date.parse(id.slice(0, 8).replace(/(....)(..)/, '$1-$2-'));
export const rand = n => randomBytes(n).toString('base64url');
export class Refus extends Error { constructor(status, message) { super(message); this.status = status; } }

export const cardOf = (d, c) => {
  if (typeof c !== 'string' || !Object.hasOwn(d.cards, c)) throw new Refus(404, 'Cette carte n’existe pas.');
  return d.cards[c];
};
const absent = id => { throw new Refus(404, String(id).startsWith('c-') ? 'Ce commerce n’est plus sur Adora.' : 'Cette démo n’existe pas ou a été effacée.'); };
export const checkId = id => {
  if (!/^(\d{8}-[\w-]{12}|c-[\w-]{16})$/.test(id ?? '')) absent(id);
  return id;
};
export async function read(id) {
  const d = await chez(checkId(id)).get(id, { type: 'json', consistency: 'strong' });
  if (!d) absent(id);
  return d;
}

// Relit et réessaie si un autre téléphone a écrit entre-temps
export async function update(id, change) {
  for (let i = 0; i < 6; i++) {
    const r = await chez(checkId(id)).getWithMetadata(id, { type: 'json', consistency: 'strong' });
    if (!r) absent(id);
    const out = change(r.data);
    const { modified } = await chez(id).setJSON(id, r.data, { onlyIfMatch: r.etag });
    if (modified) return out;
  }
  throw new Refus(409, 'Trop de demandes en même temps. Réessayez.');
}
