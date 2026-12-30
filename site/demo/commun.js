// Partagé par la caisse (index.html) et la carte du client (carte.html)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const icon = t => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[t] || ICONS.autre}</svg>`;
const qr = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
const stamps = n => n + (n > 1 ? ' tampons' : ' tampon');
function pass(shop, st, below = '') {
  const f = ink(shop.bg), n = Math.min(st, shop.goal), cols = shop.goal > 10 ? 7 : 5;
  return `<div class="carte" style="background:${esc(shop.bg)};color:${f};--cut:${f}"><div class="tete"><span class="rond" style="background:${f};color:${esc(shop.bg)}">${icon(shop.type)}</span><b>${esc(shop.shop)}</b><span>Tampons<b>${n}/${shop.goal}</b></span></div>
  <ul style="grid-template-columns:repeat(${Math.min(cols, shop.goal)},minmax(0,44px))" role="img" aria-label="${stamps(n)} sur ${shop.goal}">${Array.from({ length: shop.goal }, (_, i) => `<li ${i < n ? `class="on" style="background:${f};color:${esc(shop.bg)}"` : ''}>${i < n ? icon(shop.type) : ''}</li>`).join('')}</ul>
  <p>${st >= shop.goal ? 'À retirer en caisse' : 'Au bout de ' + stamps(shop.goal)}<b>${esc(shop.gift)}</b></p>${below}</div>`;
}
async function api(body, get, key) {
  let r, d;
  try {
    r = await fetch('/api/demo' + (get ? '?' + new URLSearchParams(get) : ''), get ? { headers: key ? { 'x-cle': key } : {} } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch { throw Object.assign(new Error('Pas de connexion. Vérifiez le réseau puis réessayez.'), { status: 0 }); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Le service ne répond pas. Réessayez.'), { status: r.status });
  return d;
}
// Interroge toutes les 2 s, puis toutes les 15 s après 10 min sans changement ; en pause si la page est cachée
function watch(load) {
  let last = '', since = Date.now(), timer;
  const tick = async () => {
    clearTimeout(timer);
    if (!document.hidden) { const now = await load(); if (now !== last) { last = now; since = Date.now(); } }
    clearTimeout(timer);
    timer = setTimeout(tick, Date.now() - since > 6e5 ? 15e3 : 2e3);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { since = Date.now(); tick(); awake(); } });
  tick();
}
const awake = () => navigator.wakeLock?.request('screen').catch(() => {});
const memo = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
