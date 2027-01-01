// Google Wallet : la clé du compte de service, les appels à Google et la mise à jour des cartes.
// La clé ne tient pas dans les variables Netlify (limite de 4 Ko, déjà prise par Apple) :
// elle est envoyée une fois sur /demo/google.html et gardée dans un stockage privé du site.
import { createSign } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { estCommerce, read } from './fiches.mjs';

// Ces deux identifiants sont publics. Seule une clé de CE compte est acceptée.
export const conf = { issuer: '3388000000023282465', email: 'adora-345@adora-519313.iam.gserviceaccount.com' };
export const secrets = () => getStore({ name: 'secrets', consistency: 'strong' });
const privateKey = () => (conf.issuer && conf.email ? secrets().get('google') : null);
export const ready = async () => !!(await privateKey());

const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
export function sign(claims, key) {
  const head = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64(claims);
  return head + '.' + createSign('RSA-SHA256').update(head).sign(key, 'base64url');
}
export async function accessToken(key) {
  const iat = Math.floor(Date.now() / 1000);
  const assertion = sign({ iss: conf.email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 600 }, key);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(5000) });
  return r.ok ? (await r.json()).access_token : null;
}
export async function client() {
  const key = await privateKey(), bearer = key && await accessToken(key);
  if (!bearer) throw new Error('Google refuse la clé ou elle manque');
  const call = (method, path, body) => fetch('https://walletobjects.googleapis.com/walletobjects/v1/' + path, { method, headers: { authorization: 'Bearer ' + bearer, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  return { key, call };
}

export const classId = id => `${conf.issuer}.${estCommerce(id) ? 'commerce' : 'demo'}-${id}`;
export const objectId = (id, c) => `${conf.issuer}.carte-${id}.${c}`;
export const image = (origin, id, type, more = '') => ({ sourceUri: { uri: `${origin}/api/google/image?id=${id}&t=${type}${more}` } });
export const progress = (d, id, st, origin) => {
  const pts = d.mode === 'points', n = Math.min(st, d.goal);
  return { loyaltyPoints: { label: pts ? 'Points' : 'Tampons', balance: { string: pts ? String(st) : `${n}/${d.goal}` } }, heroImage: image(origin, id, 'bande', `&n=${n}&v=${d.v ?? 0}`) };
};

// Google garde un champ absent de la demande : null retire le lien d'avis
export const classe = (d, id, origin) => ({ ...(d.avis !== undefined && { linksModuleData: d.avis && { uris: [{ id: 'avis', uri: d.avis, description: 'Laisser un avis sur Google' }] } }), issuerName: d.shop, programName: 'Carte de fidélité', programLogo: image(origin, id, 'logo', '&v=' + (d.v ?? 0)), hexBackgroundColor: d.bg, reviewStatus: 'UNDER_REVIEW' });
export const textes = d => ({ textModulesData: [{ id: 'cadeau', header: d.mode === 'points' ? 'Vos récompenses' : `Au bout de ${d.goal} tampons`, body: d.mode === 'points' ? d.paliers.map(p => `${p.n} points : ${p.gift}`).join('\n') : d.gift }, ...(d.contact ? [{ id: 'contact', header: d.shop, body: d.contact }] : [])] });

const verifie = async (quoi, r) => { if (!r.ok) console.error('Google refuse', quoi, r.status, await r.text()); };
// Google limite à 3 notifications par carte et par 24 h : au-delà, le message s'ajoute sans sonner
async function dire(call, path, header, body, i) {
  const say = messageType => call('POST', path + '/addMessage', { message: { id: 'm' + i, header, body, messageType } });
  const r = await say('TEXT_AND_NOTIFY');
  if (!r.ok) await verifie('le message', await say('TEXT'));
}
// Met à jour les cartes déjà dans Google Wallet. Un échec ne bloque pas la caisse.
// `m` : message à tous, envoyé une seule fois sur la classe. `m` à null : réglages changés, sans notification.
export async function push(id, cards, origin, m) {
  const all = Object.entries(cards).filter(([, card]) => card.g);
  if (!all.length || !await ready()) return;
  try {
    const d = await read(id), { call } = await client();
    if (m) return await dire(call, 'loyaltyClass/' + classId(id), d.shop, m, Date.now());
    if (m === null) await verifie('la classe', await call('PATCH', 'loyaltyClass/' + classId(id), classe(d, id, origin)));
    for (let i = 0; i < all.length; i += 25) await Promise.all(all.slice(i, i + 25).map(async ([c, card]) => {
      const path = 'loyaltyObject/' + objectId(id, c);
      await verifie('la mise à jour', await call('PATCH', path, { ...progress(d, id, card.st, origin), ...(m === null && textes(d)) }));
      if (m !== null) await dire(call, path, d.shop, card.ev.m, card.ev.i);
    }));
  } catch (e) { console.error('Google Wallet non mis à jour', e); }
}
// Le client ou le commerce est effacé : la carte ne sert plus
export async function fermer(id, cards) {
  const all = Object.entries(cards).filter(([, card]) => card.g);
  if (!all.length || !await ready()) return;
  try {
    const { call } = await client();
    for (let i = 0; i < all.length; i += 25) await Promise.all(all.slice(i, i + 25).map(async ([c]) => verifie('la fermeture', await call('PATCH', 'loyaltyObject/' + objectId(id, c), { state: 'EXPIRED' }))));
  } catch (e) { console.error('Google Wallet non mis à jour', e); }
}
