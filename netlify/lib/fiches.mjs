// Fiches de démo : lecture et écriture, partagées par la démo et par Apple Wallet
import { randomBytes } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const store = () => getStore({ name: 'demo', consistency: 'strong' });
export const rand = n => randomBytes(n).toString('base64url');
export class Refus extends Error { constructor(status, message) { super(message); this.status = status; } }

export const cardOf = (d, c) => {
  if (typeof c !== 'string' || !Object.hasOwn(d.cards, c)) throw new Refus(404, 'Cette carte n’existe pas.');
  return d.cards[c];
};
export const checkId = id => {
  if (!/^\d{8}-[\w-]{12}$/.test(id ?? '')) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.');
  return id;
};
export async function read(id) {
  const d = await store().get(checkId(id), { type: 'json', consistency: 'strong' });
  if (!d) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.');
  return d;
}

// Relit et réessaie si un autre téléphone a écrit entre-temps
export async function update(id, change) {
  for (let i = 0; i < 6; i++) {
    const r = await store().getWithMetadata(checkId(id), { type: 'json', consistency: 'strong' });
    if (!r) throw new Refus(404, 'Cette démo n’existe pas ou a été effacée.');
    const out = change(r.data);
    const { modified } = await store().setJSON(id, r.data, { onlyIfMatch: r.etag });
    if (modified) return out;
  }
  throw new Refus(409, 'Trop de demandes en même temps. Réessayez.');
}
