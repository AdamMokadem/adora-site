// Images des cartes Wallet, dessinées à la volée avec le mêmes tampons que la démo
import { Resvg } from '@resvg/resvg-js';
import '../../site/demo/icones.js';

const { accent, bande, dessin } = globalThis;
export const png = (svg, width) => new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng();
export const strip = (d, st, H) => bande(d, st, 375, H);
// Logo du commerce (PNG carré envoyé dans ses réglages), sinon le dessin de son activité
export const mark = d => d.logo ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><clipPath id="c"><rect width="36" height="36" rx="10"/></clipPath><g clip-path="url(#c)"><rect width="36" height="36" fill="#fff"/><image width="36" height="36" href="${d.logo}"/></g></svg>` : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><rect width="36" height="36" rx="10" fill="${accent(d.bg)}"/>${dessin(d.type, d.bg, accent(d.bg), 7, 7, 22)}</svg>`;
