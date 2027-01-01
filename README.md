# adora-site

Site vitrine d'Adora, la carte de fidélité dans Apple Wallet et Google Wallet.

- `site/` : les pages publiées (`index.html`, `aide.html`, `mentions-legales.html`), le style et les polices.
- `site/commerce/` : l'espace d'un vrai commerçant (caisse, clients, QR code, messages, récompense, équipe). `site/gestion/` : la page d'Adora pour créer un commerce et sa carte (`/commerce/?carte=…`), le mettre en pause ou le supprimer.
- `site/carte/` : la carte du client, pour les vrais commerces et la démo.
- `site/app.css` : le style commun à l'espace commerçant, à la carte du client, à la démo et à la gestion, en plus de `site/style.css`.
- `site/demo/` : la démo à deux téléphones (`/demo/`). `qrcode.js` (MIT) dessine les QR codes et `jsqr.js` (Apache 2.0) les lit.
- `netlify/functions/` : `demo.mjs` garde les cartes de la démo, `demo-nettoyage.mjs` les efface après 7 jours et copie chaque jour les vrais commerces (copies gardées 14 jours).
- `netlify/functions/acces.mjs` (connexion, invitations, nouveaux clients), `commerce.mjs` (l'espace commerçant) et `gestion.mjs` (la page de gestion). Les règles des tampons sont dans `netlify/lib/caisse.mjs`, communes avec la démo.
- `netlify/functions/relances.mjs` : chaque matin (9 h UTC), écrit une fois aux clients absents des commerces qui ont activé la relance. Netlify ne la lance que sur le site publié, pas sur les aperçus.
- Données des vrais commerces : une fiche par commerce dans Netlify Blobs, à Francfort. Les aperçus de pull request ont leurs propres fiches, séparées de la production.
- Clé de gestion : seule son empreinte est dans `netlify/lib/acces.mjs`. Pour la changer, tirer 32 octets au hasard et remplacer l'empreinte.
- `netlify/functions/wallet.mjs` : la vraie carte Apple Wallet (fichier `.pkpass` et mises à jour). Elle s'active quand `APPLE_CERT` et `APPLE_KEY` sont réglés dans Netlify. Ce dépôt est public : ne jamais y mettre de certificat ni de clé.
- `netlify/functions/google.mjs` : la carte Google Wallet. Elle s'active quand `conf` est rempli dans `netlify/lib/google.mjs` et que la clé du compte de service a été envoyée une fois sur `/demo/google.html`.
- `netlify.toml` : indique à Netlify de publier `site/` et d'installer les dépendances des fonctions.

Tester : `npm ci`, puis `npm test`. Essayer en local : `node test/serveur.mjs`.

Les couleurs du site sont en haut de `site/style.css`, et le décor de l'accueil dans `site/decor/` (images créées avec Blender par `scripts/comptoir.py`). `site/logo.svg` sert à toutes les pages. La bande de tampons et la seconde couleur des cartes sont dessinées par `site/demo/icones.js`, commun à la démo et aux cartes Wallet. Polices : Outfit pour les titres, Inter pour le texte (licence OFL). Les boutons `apple-wallet.svg` et `google-wallet.svg` sont les visuels officiels d'Apple et de Google : ne pas les redessiner ni les recolorer.

Pour modifier le site, changer les fichiers de `site/` dans une pull request. Une fois Netlify relié au dépôt, chaque fusion dans `main` met le site en ligne.

L'en-tête et le pied de page sont répétés dans `index.html`, `aide.html`, `mentions-legales.html` et `404.html` : un changement doit être reporté dans chacune.

## Composants de l'application

| Besoin | À utiliser |
|---|---|
| Action principale, une seule par écran | `button.go` |
| Suppression définitive, toujours après une question | `button.danger` |
| Action secondaire, puis action discrète | `button`, puis `button.lien` |
| Envoi en cours | `aria-busy="true"` sur le bouton : la roue s'affiche |
| Action réussie, erreur | `.reussi`, `.err` |
| Ligne à toucher (client, réglage) | `.rang` |
| Filtrer une liste avec le nombre de chaque groupe, ou proposer des débuts de texte | `.puces` |
| Choix parmi quelques options | `.choix`, ou `activites()` et `nuancier()` de `site/demo/commun.js` |

Le tarif (29 € par mois) est écrit dans `site/index.html`, `site/aide.html` et `site/demo/index.html`.
