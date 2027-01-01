// Dessins et couleurs communs aux pages (balise script) et à la carte Apple Wallet (import)
globalThis.ICONS = {
  boulangerie: '<g transform="rotate(-45 12 12)"><rect x="1" y="8" width="22" height="8" rx="4" fill="currentColor"/><path d="M7 9l2 6M11.5 9l2 6M16 9l2 6" stroke="var(--cut)" stroke-width="1.5"/></g>',
  café: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="currentColor"/><path d="M17 10h2a2.5 2.5 0 0 1 0 5h-2M8 5V2M13 5V2" stroke="currentColor" stroke-width="2" fill="none"/>',
  restaurant: '<path d="M2 6q10-6 20 0L12 23z" fill="currentColor"/><g fill="var(--cut)"><circle cx="9" cy="9" r="1.8"/><circle cx="14.5" cy="10" r="1.8"/><circle cx="12" cy="15" r="1.8"/></g>',
  coiffeur: '<g fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8 15.5L17 2M16 15.5L7 2"/></g>',
  beauté: '<path d="M8.5 11.5V6l7-4v9.5z" fill="currentColor"/><rect x="6.5" y="13" width="11" height="9.5" rx="1.5" fill="currentColor"/>',
  fleuriste: '<g fill="currentColor"><circle cx="12" cy="6" r="4"/><circle cx="18" cy="10.5" r="4"/><circle cx="15.5" cy="17.5" r="4"/><circle cx="8.5" cy="17.5" r="4"/><circle cx="6" cy="10.5" r="4"/></g><circle cx="12" cy="12.5" r="2.8" fill="var(--cut)"/>',
  boutique: '<path d="M4 8h16l1 13.5H3z" fill="currentColor"/><path d="M8 11V6.5a4 4 0 0 1 8 0V11" stroke="currentColor" stroke-width="2" fill="none"/><path d="M8 8.5V11M16 8.5V11" stroke="var(--cut)" stroke-width="2" stroke-linecap="round"/>',
  autre: '<path d="M12 1.5l3.2 6.8 7.3.9-5.4 5.1 1.4 7.4L12 18l-6.5 3.7 1.4-7.4L1.5 9.2l7.3-.9z" fill="currentColor"/>',
};
const rvb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const lum = c => rvb(c).map(v => (v <= 10 ? v / 3294.6 : ((v / 255 + .055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
globalThis.contraste = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
// Couleur du texte : blanc, sinon bleu pétrole, sinon noir. Le premier qui atteint le contraste recommandé de 4,5.
globalThis.ink = c => ['#ffffff', '#123b46'].find(t => contraste(c, t) >= 4.5) ?? '#000000';
// Seconde couleur de la carte, tirée de celle du commerce : une voisine plus claire, le bleu pétrole Adora donne la menthe.
// On l'éclaircit ou on l'assombrit jusqu'à ce que les tampons se voient bien (contraste de 4 si possible).
globalThis.accent = c => {
  const [r, g, b] = rvb(c).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = d && 60 * (max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d), sombre = ink(c) !== '#ffffff';
  const jaune = (60 - h + 540) % 360 - 180, tour = (sombre ? -20 : 20) * Math.sign(jaune);
  const s = d && .88 * d / (1 - Math.abs(2 * l - 1)), pas = h + tour + 360;
  const teinte = L => '#' + [0, 8, 4].map(n => { const k = (n + pas / 30) % 12; return Math.round(255 * (L - s * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
  let L = sombre ? .22 : .85 - .33 * s;
  while (contraste(c, teinte(L)) < 4 && L > .05 && L < .97) L += sombre ? -.02 : .02;
  return teinte(L);
};
globalThis.dessin = (type, color, cut, x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" color="${color}">${(ICONS[type] || ICONS.autre).replaceAll('var(--cut)', cut)}</svg>`;
// La bande de tampons. Ceux à partir de `neuf` portent une classe, pour l'animation dans le navigateur.
// `banniere` : photo du commerce derrière les tampons ; les ronds vides deviennent blancs pour rester visibles
// Ce que le client vise : la récompense des tampons, ou le palier de points (le plus haut atteint, sinon le premier)
globalThis.vise = ({ mode, paliers, goal, gift }, st) => {
  if (mode !== 'points') return { pret: st >= goal, n: goal, gift };
  const atteint = paliers.filter(p => st >= p.n).pop();
  return { pret: !!atteint, ...(atteint ?? paliers[0]) };
};
// Carte à points : une jauge, et un repère par palier (sans texte : les polices ne sont pas garanties sur le serveur)
// shortcut: des paliers très proches se chevauchent, à écarter si un commerce le fait
const jauge = ({ type, bg, goal, paliers, banniere }, st, W, H) => {
  const x = n => +(30 + (W - 60) * Math.min(n, goal) / goal).toFixed(2), y = H / 2;
  const trait = (a, more) => `<rect x="30" y="${y - 6}" width="${+a.toFixed(2)}" height="12" rx="6" ${more}/>`;
  const reperes = paliers.map(p => `<circle cx="${x(p.n)}" cy="${y}" r="17" fill="${st >= p.n ? bg : '#fff'}" stroke="${bg}" stroke-width="2"/>${dessin(type, st >= p.n ? ink(bg) : bg, st >= p.n ? bg : '#ffffff', x(p.n) - 10, y - 10, 20)}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${accent(bg)}"/>${banniere ? `<image href="${banniere}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>` : ''}${trait(W - 60, 'fill="#fff" fill-opacity=".85"')}${st > 0 ? trait(Math.max(12, x(st) - 30), `fill="${bg}"`) : ''}${reperes}</svg>`;
};
globalThis.bande = (carte, st, W = 375, H = 144, neuf = Infinity) => {
  if (carte.mode === 'points') return jauge(carte, st, W, H);
  const { type, bg, goal, banniere } = carte;
  const cols = goal > 5 ? Math.ceil(goal / 2) : goal, rows = Math.ceil(goal / cols);
  const step = Math.min(62, (W - 28) / cols, (H - 16) / rows), r = step * .42, f = n => +n.toFixed(2);
  const ronds = Array.from({ length: goal }, (_, i) => {
    const row = Math.floor(i / cols), n = Math.min(cols, goal - row * cols);
    const x = W / 2 + (i % cols - (n - 1) / 2) * step, y = H / 2 + (row - (rows - 1) / 2) * step;
    const rond = more => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${bg}"${more}/>`;
    return i < st ? `<g${i >= neuf ? ' class="neuf"' : ''}>${rond('')}${dessin(type, ink(bg), bg, f(x - r * .56), f(y - r * .56), f(r * 1.12))}</g>` : banniere ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="#fff" fill-opacity=".82" stroke="${bg}" stroke-width="1.5"/>` : rond(` fill-opacity=".12" stroke="${bg}" stroke-width="1.5"`);
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${accent(bg)}"/>${banniere ? `<image href="${banniere}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>` : ''}${ronds}</svg>`;
};
