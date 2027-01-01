// Carte Google Wallet : le lien « ajouter », les images que Google vient chercher et la réception de la clé
import { Refus, cardOf, debut, estCommerce, read, update } from '../lib/fiches.mjs';
import { accessToken, classId, classe, client, conf, objectId, progress, ready, secrets, sign, textes } from '../lib/google.mjs';
import { mark, png, strip } from '../lib/dessin.mjs';

async function add(url) {
  const id = url.searchParams.get('id'), c = url.searchParams.get('c'), d = await read(id), card = cardOf(d, c);
  const { key, call } = await client();
  const put = async (type, body) => {
    let r = await call('POST', type, body);
    if (r.status === 409) r = await call('PATCH', `${type}/${body.id}`, body);
    if (!r.ok) throw new Error(`Google refuse ${type} : ${r.status} ${await r.text()}`);
  };
  await put('loyaltyClass', { id: classId(id), ...classe(d, id, url.origin) });
  await put('loyaltyObject', {
    id: objectId(id, c), classId: classId(id), state: 'ACTIVE', ...progress(d, id, card.st, url.origin),
    barcode: { type: 'QR_CODE', value: `adora:${id}:${c}` },
    ...textes(d),
    ...(!estCommerce(id) && { validTimeInterval: { end: { date: new Date(debut(id) + 7 * 864e5).toISOString() } } }),
  });
  await update(id, x => { cardOf(x, c).g = 1; });
  const jwt = sign({ iss: conf.email, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000), origins: [], payload: { loyaltyObjects: [{ id: objectId(id, c), classId: classId(id) }] } }, key);
  return Response.redirect('https://pay.google.com/gp/v/save/' + jwt, 302);
}

async function picture(url) {
  const q = url.searchParams, d = await read(q.get('id')), logo = q.get('t') === 'logo';
  if (q.get('t') === 'banniere') return d.banniere ? new Response(Buffer.from(d.banniere.split(',')[1], 'base64'), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=3600' } }) : new Response(null, { status: 404 });
  const n = Math.min(d.goal, Math.max(0, Math.trunc(Number(q.get('n'))) || 0));
  return new Response(logo ? png(mark(d), 660) : png(strip(d, n, 122), 1032), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' } });
}

// Accepte le fichier JSON du compte de service seulement si Google confirme que la clé est la bonne
async function receive(req) {
  if (!conf.email) throw new Refus(409, 'Le compte Google n’est pas encore indiqué dans le site.');
  const raw = await req.text(), file = raw.length < 10000 && JSON.parse(raw);
  if (file?.client_email !== conf.email || typeof file.private_key !== 'string') throw new Refus(400, 'Ce n’est pas le fichier du bon compte de service.');
  if (!await accessToken(file.private_key).catch(() => null)) throw new Refus(400, 'Google refuse cette clé.');
  await secrets().set('google', file.private_key);
  return new Response('Clé enregistrée. La carte Google Wallet est active.');
}

export default async req => {
  const url = new URL(req.url);
  try {
    if (url.pathname === '/api/google/cle') return req.method === 'POST' ? await receive(req) : new Response(null, { status: 405 });
    if (url.pathname === '/api/google/image') return await picture(url);
    if (!await ready()) return new Response(null, { status: 404 });
    return await add(url);
  } catch (e) {
    if (e instanceof Refus) return new Response(e.message, { status: e.status });
    if (e instanceof SyntaxError) return new Response('Fichier illisible.', { status: 400 });
    console.error(e);
    return new Response('La carte n’a pas pu être créée. Réessayez.', { status: 500 });
  }
};
export const config = { path: ['/api/google/carte', '/api/google/image', '/api/google/cle'] };
