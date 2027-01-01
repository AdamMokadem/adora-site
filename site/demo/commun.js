// Partagé par la démo, la carte du client (/carte/), l'espace commerçant (/commerce/) et la gestion (/gestion/)
let API = '/api/demo', ENTETES = {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const qr = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
const stamps = n => n + (n > 1 ? ' tampons' : ' tampon');
function pass(shop, st, below = '', neuf, H = 144) {
  const pts = shop.mode === 'points', n = Math.min(st, shop.goal), bg = esc(shop.bg), a = accent(shop.bg), v = vise(shop, st);
  return `<div class="carte" style="background:${bg};color:${esc(shop.fg || ink(shop.bg))}"><div class="tete">${shop.logo ? `<img class="rond logo-commerce" src="${esc(shop.logo)}" alt="">` : `<span class="rond" style="background:${a}">${dessin(shop.type, bg, a, 0, 0, 24)}</span>`}<b>${esc(shop.shop)}</b><span>${pts ? `Points<b>${st}</b>` : `Tampons<b>${n}/${shop.goal}</b>`}</span></div>
  <div class="bande" role="img" aria-label="${pts ? `${st} points` : `${stamps(n)} sur ${shop.goal}`}">${bande(shop, n, 375, H, neuf)}</div>
  <p>${v.pret ? 'À retirer en caisse' : pts ? `À ${v.n} points` : 'Au bout de ' + stamps(v.n)}<b>${esc(v.gift)}</b></p>${below}</div>`;
}
// Couleurs prêtes à l'emploi, plus une au choix. Le champ `bg` garde la valeur.
const COULEURS = { '#123b46': 'Pétrole', '#0f5c4a': 'Vert', '#1f3a8a': 'Bleu', '#5b2a6e': 'Violet', '#7a1f2b': 'Bordeaux', '#d8492f': 'Rouge orangé', '#f2b632': 'Jaune', '#f3dfd2': 'Crème', '#1c1c1e': 'Noir' };
const nuancier = bg => `<fieldset class="nuances"><legend>Couleur</legend>${Object.entries(COULEURS).map(([c, n]) => `<button type="button" data-bg="${c}" aria-label="${n}" aria-pressed="${c === bg}" style="background:${c}"></button>`).join('')}<label>Autre<input type="color" name="bg" value="${esc(bg)}"></label></fieldset>`;
const activites = type => `<fieldset class="types"><legend>Activité</legend>${Object.keys(ICONS).map(t => `<label><input type="radio" name="type" value="${t}"${t === type ? ' checked' : ''}>${dessin(t, 'currentColor', '#0b2a34', 0, 0, 24)}<span>${t[0].toUpperCase() + t.slice(1)}</span></label>`).join('')}</fieldset>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-bg]'); if (b) { const i = b.form.elements.bg; i.value = b.dataset.bg; i.dispatchEvent(new Event('input', { bubbles: true })); } });
document.addEventListener('input', e => { if (e.target.name === 'bg') e.target.form.querySelectorAll('[data-bg]').forEach(b => b.setAttribute('aria-pressed', b.dataset.bg === e.target.value)); });
async function api(body, get, key, url = API) {
  let r, d;
  try {
    r = await fetch(url + (get ? '?' + new URLSearchParams(get) : ''), get ? { headers: { ...ENTETES, ...(key && { 'x-cle': key }) } } : { method: 'POST', headers: { ...ENTETES, 'content-type': 'application/json' }, body: JSON.stringify(body) });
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
// Position précise, sinon approximative : en intérieur, la recherche précise échoue souvent
async function ici() {
  const essai = o => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lng: p.coords.longitude, m: Math.round(p.coords.accuracy) }), no, o));
  if (!navigator.geolocation) throw new Error('Ce navigateur ne donne pas la position. Ouvrez la page dans Safari ou Chrome.');
  try {
    return await essai({ enableHighAccuracy: true, timeout: 1e4 }).catch(e => { if (e.code === 1) throw e; return essai({ timeout: 2e4, maximumAge: 3e5 }); });
  } catch (e) {
    if (e.code !== 1) throw new Error('Le téléphone ne trouve pas sa position. Rapprochez-vous d’une fenêtre, activez le Wi-Fi, puis réessayez.');
    throw new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'La position est bloquée pour cette page. Ouvrez Réglages, Confidentialité et sécurité, Service de localisation, puis Sites web Safari et choisissez « Lorsque l’app est active ». Rechargez ensuite cette page.' : 'La position est bloquée pour cette page. Touchez l’icône à gauche de l’adresse du site, autorisez la position, puis rechargez la page. Vérifiez aussi que la localisation du téléphone est allumée pour ce navigateur.');
  }
}
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
const memo = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
