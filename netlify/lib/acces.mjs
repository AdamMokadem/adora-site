// Accès aux vrais commerces : mots de passe, invitations à usage unique et téléphones connectés.
// Rien n'est gardé en clair : seules les empreintes sont enregistrées dans la fiche du commerce.
import { createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Refus, boite, checkId, rand, read } from './fiches.mjs';

export const empreinte = s => createHash('sha256').update(String(s)).digest('base64url');
const pareil = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Empreinte publique de la clé de gestion (256 bits au hasard : la clé ne peut pas en être déduite)
export const conf = { gestion: 'UTbSZPP7Vdxy4ICptdOpvGWZ4fAhPMFSUnQ-knqjjzs' };
export const estGestion = req => pareil(empreinte(req.headers.get('x-cle') ?? ''), conf.gestion);

const derive = promisify(scrypt);
export async function chiffrer(mdp, sel = rand(16)) { return sel + '.' + (await derive(mdp, sel, 32)).toString('base64url'); }
export const verifier = async (mdp, garde) => pareil(await chiffrer(mdp, garde.split('.')[0]), garde);

// E-mail (son empreinte) → commerce
export const comptes = () => boite('comptes');

const JOUR = 864e5;
export function inviter(d, r, nom, jours) {
  const t = rand(24), now = Date.now();
  d.inv = Object.fromEntries(Object.entries(d.inv ?? {}).filter(([, i]) => i.exp > now && (r !== 'patron' || i.r !== 'patron')));
  d.inv[empreinte(t)] = { r, nom, exp: now + jours * JOUR };
  return t;
}
export function invitation(d, t) {
  const i = d.inv?.[empreinte(t)];
  if (!i || i.exp < Date.now()) throw new Refus(403, 'Ce lien a déjà servi ou a expiré. Demandez-en un nouveau.');
  return i;
}

// __Host- : cookie réservé à ce site exact, en HTTPS, illisible par les pages
const COOKIE = '__Host-adora', DUREE = 90;
export const biscuit = (v, jours = DUREE) => ({ 'set-cookie': `${COOKIE}=${v}; Path=/; Max-Age=${jours * 86400}; HttpOnly; Secure; SameSite=Strict` });
export function ouvrir(d, id, r, nom) {
  const t = rand(24), now = Date.now();
  d.ses = Object.fromEntries(Object.entries(d.ses ?? {}).filter(([, s]) => s.exp > now));
  d.ses[empreinte(t)] = { r, nom, exp: now + DUREE * JOUR };
  return id + '.' + t;
}
export async function qui(req) {
  const [id, t] = (req.headers.get('cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([\\w.-]+)`))?.[1] ?? '').split('.');
  if (!t) throw new Refus(401, 'Connectez-vous.');
  const d = await read(checkId(id)).catch(e => { if (e instanceof Refus) return null; throw e; }), cle = empreinte(t);
  return { id, cle, d, role: droit(d, cle) };
}
// À relire dans chaque écriture : un accès retiré entre-temps ne passe pas
export const droit = (d, cle) => {
  const s = d?.ses?.[cle];
  if (!s || s.exp < Date.now()) throw new Refus(401, 'Connectez-vous.');
  return s.r;
};
