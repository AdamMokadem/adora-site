// Dessins et couleurs communs aux pages (balise script) et à la carte Apple Wallet (import)
globalThis.ICONS = {
  boulangerie: '<g transform="rotate(-45 12 12)"><rect x="1" y="8" width="22" height="8" rx="4" fill="currentColor"/><path d="M7 9l2 6M11.5 9l2 6M16 9l2 6" stroke="var(--cut)" stroke-width="1.5"/></g>',
  café: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="currentColor"/><path d="M17 10h2a2.5 2.5 0 0 1 0 5h-2M8 5V2M13 5V2" stroke="currentColor" stroke-width="2" fill="none"/>',
  restaurant: '<path d="M2 6q10-6 20 0L12 23z" fill="currentColor"/><g fill="var(--cut)"><circle cx="9" cy="9" r="1.8"/><circle cx="14.5" cy="10" r="1.8"/><circle cx="12" cy="15" r="1.8"/></g>',
  coiffeur: '<g fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8 15.5L17 2M16 15.5L7 2"/></g>',
  fleuriste: '<g fill="currentColor"><circle cx="12" cy="6" r="4"/><circle cx="18" cy="10.5" r="4"/><circle cx="15.5" cy="17.5" r="4"/><circle cx="8.5" cy="17.5" r="4"/><circle cx="6" cy="10.5" r="4"/></g><circle cx="12" cy="12.5" r="2.8" fill="var(--cut)"/>',
  autre: '<path d="M12 1.5l3.2 6.8 7.3.9-5.4 5.1 1.4 7.4L12 18l-6.5 3.7 1.4-7.4L1.5 9.2l7.3-.9z" fill="currentColor"/>',
};
const rvb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
// Texte bleu nuit ou blanc selon la clarté du fond
globalThis.ink = c => (clair(c) ? '#12034f' : '#ffffff');
const lum = c => rvb(c).map(v => (v <= 10 ? v / 3294.6 : ((v / 255 + .055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
// Au-delà, le blanc ne se lit plus sur ce fond
const clair = c => lum(c) > .3;
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// Seconde couleur de la carte, tirée de celle du commerce : le bleu Adora donne le rose Adora.
// On l'éclaircit ou on l'assombrit jusqu'à ce que les tampons se voient bien (contraste de 3).
globalThis.accent = c => {
  const [r, g, b] = rvb(c).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = d && 60 * (max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 403;
  const s = d && Math.min(.88, d / (1 - Math.abs(2 * l - 1))), sombre = clair(c);
  const teinte = L => '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12; return Math.round(255 * (L - s * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  let L = sombre ? .25 : .7;
  while (contraste(c, teinte(L)) < 3 && L > .05 && L < .97) L += sombre ? -.02 : .02;
  return teinte(L);
};
globalThis.dessin = (type, color, cut, x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" color="${color}">${(ICONS[type] || ICONS.autre).replaceAll('var(--cut)', cut)}</svg>`;
// Le ruban de tampons : chaque passage se soude au précédent. Un rang va vers la droite, le suivant revient.
// Les tampons à partir de `neuf` portent une classe, pour l'animation dans le navigateur.
globalThis.ruban = ({ type, bg, goal }, st, W = 375, H = 144, neuf = Infinity) => {
  const fond = accent(bg), cols = goal > 5 ? Math.ceil(goal / 2) : goal, rows = Math.ceil(goal / cols);
  const step = Math.min(62, (W - 28) / cols, (H - 16) / rows), r = step * .44, f = n => +n.toFixed(2);
  const pts = Array.from({ length: goal }, (_, i) => {
    const row = Math.floor(i / cols), n = Math.min(cols, goal - row * cols), k = i % cols - (n - 1) / 2;
    return [W / 2 + (row % 2 ? -k : k) * step, H / 2 + (row - (rows - 1) / 2) * step];
  });
  const lien = ([x, y], [X, Y]) => {
    const D = Math.hypot(X - x, Y - y), ux = (X - x) / D, uy = (Y - y) / D, k = D / 2 / r;
    const t = Math.atan(.3 / k) + Math.acos(1 / Math.hypot(k, .3)), a = r * Math.cos(t), b = r * Math.sin(t);
    const p = (u, v) => f(x + u * ux - v * uy) + ' ' + f(y + u * uy + v * ux);
    return `M${p(a, b)}Q${p(D / 2, .3 * r)} ${p(D - a, b)}L${p(D - a, -b)}Q${p(D / 2, -.3 * r)} ${p(a, -b)}Z`;
  };
  const cl = i => (i >= neuf ? ' class="neuf"' : ''), on = pts.slice(0, st);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${fond}"/>${pts.slice(st).map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r - 1.25)}" fill="none" stroke="${bg}" stroke-width="2.5"/>`).join('')}${on.slice(1).map((p, i) => `<path${cl(i + 1)} fill="${bg}" d="${lien(on[i], p)}"/>`).join('')}${on.map(([x, y], i) => `<g${cl(i)}><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${bg}"/>${dessin(type, ink(bg), bg, f(x - r * .56), f(y - r * .56), f(r * 1.12))}</g>`).join('')}</svg>`;
};
