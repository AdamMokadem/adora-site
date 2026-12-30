// Chaque jour : efface les démos de plus de 7 jours (la date est au début de l'identifiant)
// et copie les fiches des vrais commerces, gardées 14 jours. Le stockage Netlify n'a pas de retour en arrière.
import { getStore } from '@netlify/blobs';
import { boite } from '../lib/fiches.mjs';

const jour = avant => new Date(Date.now() - avant * 864e5).toISOString().slice(0, 10).replaceAll('-', '');
export default async () => {
  // « demo » : <démo> ; « demo-appareils » : <iPhone>/<démo>.<carte>. Les vrais commerces commencent par « c- » et restent.
  for (const name of ['demo', 'demo-appareils']) {
    const store = getStore({ name, consistency: 'strong' }), { blobs } = await store.list();
    await Promise.all(blobs.filter(b => /^\d{8}-/.test(b.key.split('/').pop()) && b.key.split('/').pop().slice(0, 8) < jour(7)).map(b => store.delete(b.key)));
  }
  const vrais = boite('commerces'), copies = boite('sauvegardes');
  for (const { key } of (await vrais.list()).blobs) {
    const d = await vrais.get(key, { type: 'json' });
    if (d) await copies.setJSON(jour(0) + '/' + key, d);
  }
  await Promise.all((await copies.list()).blobs.filter(b => b.key.slice(0, 8) < jour(14)).map(b => copies.delete(b.key)));
};
export const config = { schedule: '@daily' };
