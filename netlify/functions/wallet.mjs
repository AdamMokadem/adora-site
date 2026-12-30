// Carte Apple Wallet : le fichier .pkpass et le service que l'iPhone appelle pour rester à jour
// https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
import { getStore } from '@netlify/blobs';
import { Resvg } from '@resvg/resvg-js';
import { PKPass } from 'passkit-generator';
import { X509Certificate } from 'node:crypto';
import '../../site/demo/icones.js';
import { Refus, cardOf, read, update } from '../lib/fiches.mjs';
import { creds, ready, serial, token } from '../lib/apple.mjs';

const { ICONS, ink } = globalThis;
const devices = () => getStore({ name: 'demo-appareils', consistency: 'strong' });

let wwdr;
async function authority(x509) {
  if (wwdr) return wwdr;
  const r = await fetch('https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer');
  if (!r.ok) throw new Error('Certificat intermédiaire Apple indisponible : ' + r.status);
  const ca = new X509Certificate(Buffer.from(await r.arrayBuffer()));
  if (!x509.checkIssued(ca)) throw new Error('APPLE_CERT n’a pas été émis par Apple WWDR G4');
  return (wwdr = ca.toString());
}

const png = (svg, width) => new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
const draw = (type, color, cut, x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" color="${color}">${(ICONS[type] || ICONS.autre).replaceAll('var(--cut)', cut)}</svg>`;
function images(d, st) {
  const fg = ink(d.bg), out = {}, W = 375, H = 144;
  const cols = d.goal > 5 ? Math.ceil(d.goal / 2) : d.goal, rows = Math.ceil(d.goal / cols);
  const size = Math.min(52, (W - 32) / cols - 6, 104 / rows - 6), step = size + 6;
  const dots = Array.from({ length: d.goal }, (_, i) => {
    const row = Math.floor(i / cols), n = Math.min(cols, d.goal - row * cols);
    const x = W / 2 + (i % cols - (n - 1) / 2) * step, y = H / 2 + (row - (rows - 1) / 2) * step, r = size / 2 - 1;
    return i < st ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${fg}"/>${draw(d.type, d.bg, fg, x - r * .6, y - r * .6, r * 1.2)}` : `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${fg}" stroke-opacity=".6" stroke-width="1.5"/>`;
  }).join('');
  const strip = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${d.bg}"/><rect width="${W}" height="${H}" opacity=".16"/>${dots}</svg>`;
  const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" rx="8" fill="${fg}"/>${draw(d.type, d.bg, fg, 7, 7, 22)}</svg>`;
  for (const [k, s] of [['', 1], ['@2x', 2], ['@3x', 3]]) Object.assign(out, { [`strip${k}.png`]: png(strip, W * s), [`icon${k}.png`]: png(mark, 29 * s), [`logo${k}.png`]: png(mark, 36 * s) });
  return out;
}

async function pkpass(d, id, c, origin) {
  const card = cardOf(d, c), { cert, key, x509, type, team } = creds(), rgb = h => `rgb(${[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(',')})`;
  const st = Math.min(card.st, d.goal), fg = rgb(ink(d.bg)), day = id.slice(0, 8).replace(/(....)(..)/, '$1-$2-');
  const pass = {
    formatVersion: 1, passTypeIdentifier: type, teamIdentifier: team, serialNumber: serial(id, c),
    organizationName: d.shop, logoText: d.shop, description: 'Carte de fidélité ' + d.shop,
    backgroundColor: rgb(d.bg), foregroundColor: fg, labelColor: fg,
    webServiceURL: origin + '/api/wallet', authenticationToken: token(d, c), sharingProhibited: true,
    expirationDate: new Date(Date.parse(day) + 7 * 864e5).toISOString().replace(/\.\d+/, ''),
    barcodes: [{ format: 'PKBarcodeFormatQR', message: `adora:${id}:${c}`, messageEncoding: 'iso-8859-1' }],
    ...(d.lieu && { locations: [{ latitude: d.lieu.lat, longitude: d.lieu.lng, relevantText: 'Vous êtes tout près, passez nous voir !' }] }),
    storeCard: {
      headerFields: [{ key: 'tampons', label: 'TAMPONS', value: `${st}/${d.goal}` }],
      secondaryFields: [{ key: 'cadeau', label: st >= d.goal ? 'À RETIRER EN CAISSE' : `AU BOUT DE ${d.goal} TAMPONS`, value: d.gift }],
      // changeMessage fait apparaître la notification quand la valeur change
      backFields: [{ key: 'nouvelle', label: 'Dernière nouvelle', value: card.ev?.m ?? 'Bienvenue !', changeMessage: '%@' }, { key: 'aide', label: 'Comment ça marche', value: 'Présentez cette carte en caisse à chaque passage. Carte de démonstration Adora, effacée après 7 jours.' }],
    },
  };
  const file = new PKPass({ 'pass.json': Buffer.from(JSON.stringify(pass)), ...images(d, st) }, { wwdr: await authority(x509), signerCert: cert, signerKey: key });
  return new Response(file.getAsBuffer(), { headers: { 'content-type': 'application/vnd.apple.pkpass', 'cache-control': 'no-store', 'last-modified': new Date(card.up ?? Date.parse(day)).toUTCString() } });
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
