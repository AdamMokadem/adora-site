// Dessins et couleurs communs aux pages (balise script) et à la carte Apple Wallet (import)
globalThis.ICONS = {
  boulangerie: '<g transform="rotate(-45 12 12)"><rect x="1" y="8" width="22" height="8" rx="4" fill="currentColor"/><path d="M7 9l2 6M11.5 9l2 6M16 9l2 6" stroke="var(--cut)" stroke-width="1.5"/></g>',
  café: '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="currentColor"/><path d="M17 10h2a2.5 2.5 0 0 1 0 5h-2M8 5V2M13 5V2" stroke="currentColor" stroke-width="2" fill="none"/>',
  restaurant: '<path d="M2 6q10-6 20 0L12 23z" fill="currentColor"/><g fill="var(--cut)"><circle cx="9" cy="9" r="1.8"/><circle cx="14.5" cy="10" r="1.8"/><circle cx="12" cy="15" r="1.8"/></g>',
  coiffeur: '<g fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8 15.5L17 2M16 15.5L7 2"/></g>',
  fleuriste: '<g fill="currentColor"><circle cx="12" cy="6" r="4"/><circle cx="18" cy="10.5" r="4"/><circle cx="15.5" cy="17.5" r="4"/><circle cx="8.5" cy="17.5" r="4"/><circle cx="6" cy="10.5" r="4"/></g><circle cx="12" cy="12.5" r="2.8" fill="var(--cut)"/>',
  autre: '<path d="M12 1.5l3.2 6.8 7.3.9-5.4 5.1 1.4 7.4L12 18l-6.5 3.7 1.4-7.4L1.5 9.2l7.3-.9z" fill="currentColor"/>',
};
// Texte noir ou blanc selon la clarté du fond
globalThis.ink = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return r * .299 + g * .587 + b * .114 > 150 ? '#1f1833' : '#ffffff'; };
