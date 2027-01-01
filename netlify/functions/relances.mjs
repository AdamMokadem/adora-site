// Chaque matin : écrit aux clients absents des commerces qui ont activé la relance, une seule fois par absence
import * as apple from '../lib/apple.mjs';
import { aRelancer, compter, message } from '../lib/caisse.mjs';
import { boite, read, update } from '../lib/fiches.mjs';
import * as google from '../lib/google.mjs';

export default async () => {
  // shortcut: un commerce après l'autre, Netlify coupe après 30 s, à répartir en plusieurs appels vers 50 commerces
  for (const { key } of (await boite('commerces').list()).blobs) try {
    if (!aRelancer(await read(key)).length) continue;
    const cards = await update(key, d => {
      const vus = aRelancer(d), cards = Object.fromEntries(vus);
      if (!vus.length) return cards;
      message(d, d.relance.m, Object.values(cards));
      for (const c of Object.values(cards)) c.rel = Date.now();
      compter(d, 'l', vus.length);
      return cards;
    });
    await Promise.all([apple.push(key, cards), google.push(key, cards, process.env.URL)]);
  } catch (e) { console.error('Relance non envoyée', key, e); } // un commerce en erreur ne prive pas les autres
};
export const config = { schedule: '0 9 * * *' };
