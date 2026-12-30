// Partagé par la démo, la carte du client (/carte/), l'espace commerçant (/commerce/) et la gestion (/gestion/)
let API = '/api/demo';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const qr = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
const stamps = n => n + (n > 1 ? ' tampons' : ' tampon');
function pass(shop, st, below = '', neuf, H = 144) {
  const n = Math.min(st, shop.goal), bg = esc(shop.bg), a = accent(shop.bg);
  return `<div class="carte" style="background:${bg};color:${ink(shop.bg)}"><div class="tete">${shop.logo ? `<img class="rond logo-commerce" src="${esc(shop.logo)}" alt="">` : `<span class="rond" style="background:${a}">${dessin(shop.type, bg, a, 0, 0, 24)}</span>`}<b>${esc(shop.shop)}</b><span>Tampons<b>${n}/${shop.goal}</b></span></div>
  <div class="bande" role="img" aria-label="${stamps(n)} sur ${shop.goal}">${bande(shop, n, 375, H, neuf)}</div>
  <p>${st >= shop.goal ? 'À retirer en caisse' : 'Au bout de ' + stamps(shop.goal)}<b>${esc(shop.gift)}</b></p>${below}</div>`;
}
async function api(body, get, key, url = API) {
  let r, d;
  try {
    r = await fetch(url + (get ? '?' + new URLSearchParams(get) : ''), get ? { headers: key ? { 'x-cle': key } : {} } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch { throw Object.assign(new Error('Pas de connexion. Vérifiez le réseau puis réessayez.'), { status: 0 }); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Le service ne répond pas. Réessayez.'), { status: r.status });
  return d;
}
// Interroge toutes les 2 s (ou `pas`), puis toutes les 15 s après 10 min sans changement ; en pause si la page est cachée
function watch(load, pas = 2e3) {
  let last = '', since = Date.now(), timer;
  const tick = async () => {
    clearTimeout(timer);
    if (!document.hidden) { const now = await load(); if (now !== last) { last = now; since = Date.now(); } }
    clearTimeout(timer);
    timer = setTimeout(tick, Date.now() - since > 6e5 ? 15e3 : pas);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { since = Date.now(); tick(); if (pas === 2e3) awake(); } });
  tick();
}
// Lit les QR codes devant l'appareil photo. `lu` reçoit le texte et rend true pour arrêter. Rend false si l'appareil photo est refusé.
let stream = null;
const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
async function filmer(v, lu) {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!v.isConnected) { s.getTracks().forEach(t => t.stop()); return true; }
    stream = s; v.srcObject = s; await v.play();
  } catch { return !v.isConnected; }
  const k = document.createElement('canvas'), x = k.getContext('2d', { willReadFrequently: true });
  (function look() {
    if (!v.isConnected) return;
    if (v.videoWidth) {
      const r = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); k.width = v.videoWidth * r; k.height = v.videoHeight * r;
      x.drawImage(v, 0, 0, k.width, k.height);
      const hit = jsQR(x.getImageData(0, 0, k.width, k.height).data, k.width, k.height, { inversionAttempts: 'dontInvert' });
      if (hit && lu(hit.data)) return;
    }
    setTimeout(look, 150);
  })();
  return true;
}
const ici = () => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => no(new Error('Position introuvable. Autorisez-la dans le navigateur, ou décochez la case.')), { enableHighAccuracy: true, timeout: 15e3 }));
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
const memo = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
