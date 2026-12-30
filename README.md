# adora-site

Site vitrine d'Adora, la carte de fidélité dans Apple Wallet et Google Wallet.

- `site/` : les pages publiées (`index.html`, `aide.html`, `mentions-legales.html`), le style et les polices.
- `site/demo/` : la démo à deux téléphones (`/demo/` pour la caisse, `carte.html` pour le client). `qrcode.js` (MIT) dessine les QR codes et `jsqr.js` (Apache 2.0) les lit.
- `netlify/functions/` : `demo.mjs` garde les cartes de la démo, `demo-nettoyage.mjs` les efface après 7 jours.
- `netlify/functions/wallet.mjs` : la vraie carte Apple Wallet (fichier `.pkpass` et mises à jour). Elle s'active quand `APPLE_CERT` et `APPLE_KEY` sont réglés dans Netlify. Ce dépôt est public : ne jamais y mettre de certificat ni de clé.
- `netlify/functions/google.mjs` : la carte Google Wallet. Elle s'active quand `conf` est rempli dans `netlify/lib/google.mjs` et que la clé du compte de service a été envoyée une fois sur `/demo/google.html`.
- `netlify.toml` : indique à Netlify de publier `site/` et d'installer les dépendances des fonctions.

Tester : `npm ci`, puis `npm test`. Essayer en local : `node test/serveur.mjs`.

Les couleurs du site sont en haut de `site/style.css`, et les ronds du fond dans `site/fond.svg`. `site/logo.svg` sert à toutes les pages. La bande de tampons et la seconde couleur des cartes sont dessinées par `site/demo/icones.js`, commun à la démo et aux cartes Wallet. Police : Figtree (licence OFL). Les boutons `apple-wallet.svg` et `google-wallet.svg` sont les visuels officiels d'Apple et de Google : ne pas les redessiner ni les recolorer.

Pour modifier le site, changer les fichiers de `site/` dans une pull request. Une fois Netlify relié au dépôt, chaque fusion dans `main` met le site en ligne.

L'en-tête et le pied de page sont répétés dans les trois pages : un changement doit être reporté dans chacune.
