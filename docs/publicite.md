# Publicité, consentement et météo commerciale

Tout est **désactivé par défaut** : sans variables d'environnement, le site se comporte comme avant.

## Branche et site de test

1. `git checkout -b ads-test`, poussez, puis créez un second projet Cloudflare (Pages ou Worker) sur cette branche.
2. Variables du site de test : `VITE_ADS_ENABLED=true`, `VITE_ADS_TEST=true` (emplacements factices, aucune régie chargée, `noindex` automatique).
3. Sans variables `VITE_FIREBASE_*`, le site de test reste en mode local : vos données Firestore ne sont pas touchées.
4. Pour tester la connexion Google, utilisez un second projet Firebase et autorisez le domaine de test (Authentication > Domaines autorisés).

## Passage en production

| Étape | Détail |
| --- | --- |
| Météo | Souscrire à l'offre commerciale Open-Meteo, déployer `workers/weather-proxy`, définir `VITE_WEATHER_PROXY`. Vérifier les hôtes `customer-…` dans `wrangler.toml` d'après la documentation de l'abonnement. |
| Régie | `VITE_ADS_PROVIDER=adsense`, `VITE_ADSENSE_CLIENT`, `VITE_ADSENSE_SLOT_HOME`, `VITE_ADSENSE_SLOT_LIBRARY`, puis la ligne officielle dans `public/ads.txt`. |
| Consentement | Le bandeau fourni (`ConsentBanner`) refuse aussi facilement qu'il accepte et conserve le choix 6 mois. **Pour diffuser de la publicité dans l'EEE, Google exige une CMP certifiée (TCF)** : remplacez ce bandeau par une CMP certifiée avant d'activer de vraies annonces. |
| CSP | `public/_headers` est en mode rapport seul : ouvrez la console, vérifiez qu'aucune violation légitime ne reste, puis passez en `Content-Security-Policy`. |
| Textes légaux | Les modifications de `confidentialite.html`, `cgu.html` et `mentions-legales.html` sont un projet à faire relire. Les mentions légales indiquent encore « à titre non professionnel, sans activité commerciale » : à revoir si la publicité génère des revenus. |

## Emplacements

Accueil (« Mes régates ») et bibliothèque uniquement (`AdSlot` dans `App.jsx`). Jamais sur l'analyse, la carte, la comparaison, le compte ni le rapport PDF.

## Variante sans traceur

`VITE_ADS_PROVIDER=sponsor` affiche une bannière statique sans script tiers ni consentement. Deux présentations : une carte logo + texte (`VITE_SPONSOR_IMAGE`, 320 × 112 px conseillé) ou un bandeau (`VITE_SPONSOR_BANNER`, 1940 × 266 px, affiché en 970 × 133 au maximum, centré, sans flou, recadré au centre si son format diffère ; `VITE_SPONSOR_BANNER_MOBILE` en 960 × 300 px pour les écrans de 640 px et moins). Le bandeau est prioritaire sur le logo. La mention « Sponsor » est affichée par défaut ; `VITE_SPONSOR_LABEL=false` la masque. Pour un partenaire payant, laissez-la : une publicité doit rester identifiable comme telle. L'offre météo commerciale reste nécessaire.
