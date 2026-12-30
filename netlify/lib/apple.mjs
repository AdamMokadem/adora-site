// Apple Wallet : certificat, jeton des cartes et signal envoyé aux iPhone quand une carte change.
// APPLE_CERT et APPLE_KEY (format PEM) se règlent dans Netlify, jamais dans ce dépôt public.
import { createHmac, X509Certificate } from 'node:crypto';
import http2 from 'node:http2';
import { getStore } from '@netlify/blobs';
import { update } from './fiches.mjs';

export const ready = () => !!(process.env.APPLE_CERT && process.env.APPLE_KEY);
// Netlify peut perdre les retours à la ligne au collage : on les remet
const pem = s => s.replace(/\\n/g, '\n').replace(/-----BEGIN ([A-Z ]+)-----([^-]+)-----END \1-----/, (_, t, b) => `-----BEGIN ${t}-----\n${b.replace(/\s/g, '').match(/.{1,64}/g).join('\n')}\n-----END ${t}-----\n`);
export function creds() {
  const cert = pem(process.env.APPLE_CERT), key = pem(process.env.APPLE_KEY), x509 = new X509Certificate(cert);
  const part = k => x509.subject.match(new RegExp(`^${k}=(.+)$`, 'm'))?.[1];
  return { cert, key, x509, type: part('UID'), team: part('OU') };
}
export const token = (d, c) => createHmac('sha256', d.key).update(c).digest('base64url');
export const serial = (id, c) => id + '.' + c;
// Quelles cartes sont dans quel iPhone : <iPhone>/<fiche>.<carte>
export const devices = () => getStore({ name: 'demo-appareils', consistency: 'strong' });
export const oublier = (id, cards) => Promise.all(Object.entries(cards).flatMap(([c, card]) => Object.keys(card.dev ?? {}).map(did => devices().delete(`${did}/${serial(id, c)}`))));

// Prévient chaque iPhone, qui vient ensuite chercher sa carte. Un échec ne bloque pas la caisse.
export async function push(id, cards) {
  const all = Object.entries(cards).flatMap(([c, card]) => Object.entries(card.dev ?? {}).map(([did, t]) => ({ c, did, t })));
  if (!ready() || !all.length) return;
  let session;
  try {
    const { cert, key, type } = creds();
    session = http2.connect(process.env.APNS_URL || 'https://api.push.apple.com', { cert, key });
    const lost = new Promise((_, no) => { session.on('error', no); setTimeout(no, 5000, new Error('Apple ne répond pas')).unref(); });
    lost.catch(() => {});
    const send = t => new Promise((ok, no) => {
      const q = session.request({ ':method': 'POST', ':path': '/3/device/' + t, 'apns-topic': type });
      let status, body = '';
      q.setEncoding('utf8').on('response', h => { status = h[':status']; }).on('data', x => { body += x; }).on('end', () => ok({ status, body })).on('error', no);
      q.end('{}');
    });
    const dead = [];
    await Promise.race([lost, Promise.all(all.map(async x => {
      const r = await send(x.t);
      if (r.status === 410 || /BadDeviceToken/.test(r.body)) dead.push(x);
      else if (r.status !== 200) console.error('Notification refusée', r.status, r.body);
    }))]);
    if (dead.length) await update(id, d => { for (const { c, did, t } of dead) if (d.cards[c]?.dev?.[did] === t) delete d.cards[c].dev[did]; });
  } catch (e) { console.error('Notification non envoyée', e); } finally { session?.destroy(); }
}
