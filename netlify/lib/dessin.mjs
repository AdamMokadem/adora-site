// Images des cartes Wallet, dessinées à la volée
import { Resvg } from '@resvg/resvg-js';
import '../../site/demo/icones.js';

const { ICONS, ink } = globalThis;
export const png = (svg, width) => new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
const draw = (type, color, cut, x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" color="${color}">${(ICONS[type] || ICONS.autre).replaceAll('var(--cut)', cut)}</svg>`;
// Les tampons dessinés : la bande des cartes Apple et Google
export function strip(d, st, H = 144) {
  const fg = ink(d.bg), W = 375;
  const cols = d.goal > 5 ? Math.ceil(d.goal / 2) : d.goal, rows = Math.ceil(d.goal / cols);
  const size = Math.min(52, (W - 32) / cols - 6, (H - 40) / rows - 6), step = size + 6;
  const dots = Array.from({ length: d.goal }, (_, i) => {
    const row = Math.floor(i / cols), n = Math.min(cols, d.goal - row * cols);
    const x = W / 2 + (i % cols - (n - 1) / 2) * step, y = H / 2 + (row - (rows - 1) / 2) * step, r = size / 2 - 1;
    return i < st ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${fg}"/>${draw(d.type, d.bg, fg, x - r * .6, y - r * .6, r * 1.2)}` : `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${fg}" stroke-opacity=".6" stroke-width="1.5"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${d.bg}"/><rect width="${W}" height="${H}" opacity=".16"/>${dots}</svg>`;
}
export const mark = d => { const fg = ink(d.bg); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" rx="8" fill="${fg}"/>${draw(d.type, d.bg, fg, 7, 7, 22)}</svg>`; };
