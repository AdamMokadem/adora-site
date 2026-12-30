// Partagé par la caisse (index.html) et la carte du client (carte.html)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const ICONS = {
  boulangerie: '<g transform="rotate(-45 12 12)"><rect x="1" y="8" width="22" height="8" rx="4" fill="currentColor"/><path d="M7 9l2 6M11.5 9l2 6M16 9l2 6" stroke="var(--cut)" stroke-width="1.5"/></g>',
  café: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="currentColor"/><path d="M17 10h2a2.5 2.5 0 0 1 0 5h-2M8 5V2M13 5V2" stroke="currentColor" stroke-width="2" fill="none"/>',
  restaurant: '<path d="M2 6q10-6 20 0L12 23z" fill="currentColor"/><g fill="var(--cut)"><circle cx="9" cy="9" r="1.8"/><circle cx="14.5" cy="10" r="1.8"/><circle cx="12" cy="15" r="1.8"/></g>',
  coiffeur: '<g fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8 15.5L17 2M16 15.5L7 2"/></g>',
  fleuriste: '<g fill="currentColor"><circle cx="12" cy="6" r="4"/><circle cx="18" cy="10.5" r="4"/><circle cx="15.5" cy="17.5" r="4"/><circle cx="8.5" cy="17.5" r="4"/><circle cx="6" cy="10.5" r="4"/></g><circle cx="12" cy="12.5" r="2.8" fill="var(--cut)"/>',
  autre: '<path d="M12 1.5l3.2 6.8 7.3.9-5.4 5.1 1.4 7.4L12 18l-6.5 3.7 1.4-7.4L1.5 9.2l7.3-.9z" fill="currentColor"/>',
};
const icon = t => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[t] || ICONS.autre}</svg>`;
const qr = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
// Texte noir ou blanc selon la clarté du fond
const ink = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return r * .299 + g * .587 + b * .114 > 150 ? '#1f1833' : '#ffffff'; };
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
