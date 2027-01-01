// Carte Apple Wallet : le fichier .pkpass et le service que l'iPhone appelle pour rester à jour
// https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
import { PKPass } from 'passkit-generator';
import { X509Certificate } from 'node:crypto';
import '../../site/demo/icones.js';
import { Refus, cardOf, debut, estCommerce, read, update } from '../lib/fiches.mjs';
import { creds, devices, ready, serial, token } from '../lib/apple.mjs';
import { mark, png, strip } from '../lib/dessin.mjs';

const { ink, vise } = globalThis;

let wwdr;
async function authority(x509) {
  if (wwdr) return wwdr;
  const r = await fetch('https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer');
  if (!r.ok) throw new Error('Certificat intermédiaire Apple indisponible : ' + r.status);
  const ca = new X509Certificate(Buffer.from(await r.arrayBuffer()));
  if (!x509.checkIssued(ca)) throw new Error('APPLE_CERT n’a pas été émis par Apple WWDR G4');
  return (wwdr = ca.toString());
}

function images(d, st) {
  const out = {}, band = strip(d, st), logo = mark(d);
  for (const [k, s] of [['', 1], ['@2x', 2], ['@3x', 3]]) Object.assign(out, { [`icon${k}.png`]: png(logo, 29 * s), [`logo${k}.png`]: png(logo, 36 * s), ...(!d.banniere && { [`strip${k}.png`]: png(band, 375 * s) }) });
  // Avec une photo, une seule taille : trois PNG pèseraient plusieurs Mo à chaque mise à jour
  if (d.banniere) out['strip@2x.png'] = png(band, 750);
  return out;
}

async function pkpass(d, id, c, origin) {
  const card = cardOf(d, c), { cert, key, x509, type, team } = creds(), rgb = h => `rgb(${[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(',')})`;
  const pts = d.mode === 'points', st = pts ? card.st : Math.min(card.st, d.goal), v = vise(d, st), fg = rgb(d.fg || ink(d.bg)), vrai = estCommerce(id), ne = vrai ? card.cree : debut(id);
  const pass = {
    formatVersion: 1, passTypeIdentifier: type, teamIdentifier: team, serialNumber: serial(id, c),
    organizationName: d.shop, logoText: d.shop, description: 'Carte de fidélité ' + d.shop,
    backgroundColor: rgb(d.bg), foregroundColor: fg, labelColor: fg,
    webServiceURL: origin + '/api/wallet', authenticationToken: token(d, c), sharingProhibited: true,
    ...(!vrai && { expirationDate: new Date(ne + 7 * 864e5).toISOString().replace(/\.\d+/, '') }),
    barcodes: [{ format: 'PKBarcodeFormatQR', message: `adora:${id}:${c}`, messageEncoding: 'iso-8859-1' }],
    ...(d.lieu && { locations: [{ latitude: d.lieu.lat, longitude: d.lieu.lng, relevantText: d.proche || 'Vous êtes tout près, passez nous voir !' }] }),
    storeCard: {
      headerFields: [{ key: 'tampons', label: pts ? 'POINTS' : 'TAMPONS', value: pts ? String(st) : `${st}/${d.goal}` }],
      secondaryFields: [{ key: 'cadeau', label: v.pret ? 'À RETIRER EN CAISSE' : pts ? `À ${v.n} POINTS` : `AU BOUT DE ${v.n} TAMPONS`, value: v.gift }],
      // changeMessage fait apparaître la notification quand la valeur change
      backFields: [{ key: 'nouvelle', label: 'Dernière nouvelle', value: card.ev?.m ?? 'Bienvenue !', changeMessage: '%@' }, ...(pts ? [{ key: 'paliers', label: 'Vos récompenses', value: d.paliers.map(p => `${p.n} points : ${p.gift}`).join('\n') }] : []), { key: 'aide', label: 'Comment ça marche', value: 'Présentez cette carte en caisse à chaque passage.' + (vrai ? '' : ' Carte de démonstration Adora, effacée après 7 jours.') }, ...(vrai ? [{ key: 'contact', label: d.shop, value: d.contact }, ...(d.avis ? [{ key: 'avis', label: 'Votre avis', value: d.avis, attributedValue: `<a href="${d.avis}">Laisser un avis sur Google</a>` }] : []), { key: 'adora', label: 'Carte fournie par Adora', value: 'adoracompany.contact@proton.me\n06 17 92 31 87\n' + origin + '/mentions-legales.html' }] : [])],
    },
  };
  const file = new PKPass({ 'pass.json': Buffer.from(JSON.stringify(pass)), ...images(d, st) }, { wwdr: await authority(x509), signerCert: cert, signerKey: key });
  return new Response(file.getAsBuffer(), { headers: { 'content-type': 'application/vnd.apple.pkpass', 'cache-control': 'no-store', 'last-modified': new Date(card.up ?? ne).toUTCString() } });
}

const split = s => { const [id, c] = (s ?? '').split('.'); return { id, c }; };
const empty = status => new Response(null, { status });
async function service(req, url) {
  const [kind, a, b, p, s] = url.pathname.split('/').slice(4).map(decodeURIComponent);
  if (kind === 'log' && req.method === 'POST') { console.warn('Wallet', (await req.text()).slice(0, 2000)); return empty(200); }
  const type = kind === 'passes' ? a : p;
  if (!['passes', 'devices'].includes(kind) || type !== creds().type) return empty(404);
  if (kind === 'devices' && (b !== 'registrations' || !/^[\w-]{1,100}$/.test(a))) return empty(404);

  if (kind === 'devices' && !s) {
    if (req.method !== 'GET') return empty(405);
    const since = Number(url.searchParams.get('passesUpdatedSince')) || 0, found = [];
    const { blobs } = await devices().list({ prefix: a + '/' });
    await Promise.all(blobs.map(async ({ key }) => {
      const sn = key.slice(a.length + 1), { id, c } = split(sn);
      const card = await read(id).then(d => cardOf(d, c)).catch(e => { if (e instanceof Refus) return null; throw e; });
      if (card && (!since || (card.up ?? 0) > since)) found.push({ sn, up: card.up ?? 1 });
    }));
    return found.length ? Response.json({ serialNumbers: found.map(f => f.sn), lastUpdated: String(Math.max(...found.map(f => f.up))) }) : empty(204);
  }

  const sn = kind === 'passes' ? b : s, { id, c } = split(sn), d = await read(id), card = cardOf(d, c);
  if (req.headers.get('authorization') !== 'ApplePass ' + token(d, c)) return empty(401);
  if (kind === 'passes') return req.method === 'GET' ? pkpass(d, id, c, url.origin) : empty(405);
  if (req.method === 'POST') {
    const { pushToken } = await req.json().catch(() => ({})) ?? {};
    if (typeof pushToken !== 'string' || !/^[0-9a-f]{1,200}$/i.test(pushToken)) return empty(400);
    await devices().set(`${a}/${sn}`, '1');
    await update(id, x => { (cardOf(x, c).dev ??= {})[a] = pushToken; });
    return empty(card.dev?.[a] ? 200 : 201);
  }
  if (req.method === 'DELETE') {
    await update(id, x => { delete cardOf(x, c).dev?.[a]; });
    await devices().delete(`${a}/${sn}`);
    return empty(200);
  }
  return empty(405);
}

export default async req => {
  const url = new URL(req.url);
  try {
    if (!ready()) return empty(404);
    if (url.pathname !== '/api/wallet/carte') return await service(req, url);
    const id = url.searchParams.get('id');
    return await pkpass(await read(id), id, url.searchParams.get('c'), url.origin);
  } catch (e) {
    if (e instanceof Refus) return new Response(e.message, { status: e.status });
    console.error(e);
    return new Response('La carte n’a pas pu être créée. Réessayez.', { status: 500 });
  }
};
export const config = { path: ['/api/wallet/carte', '/api/wallet/v1/*'] };
