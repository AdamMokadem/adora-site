// Chaque jour, efface les démos créées il y a plus de 7 jours (la date est au début de l'identifiant).
import { getStore } from '@netlify/blobs';

export default async () => {
  const store = getStore({ name: 'demo', consistency: 'strong' });
  const limit = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10).replaceAll('-', '');
  const { blobs } = await store.list();
  await Promise.all(blobs.filter(b => b.key.slice(0, 8) < limit).map(b => store.delete(b.key)));
};
export const config = { schedule: '@daily' };
