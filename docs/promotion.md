# Encart « autre projet de l'éditeur »

Image locale et lien, sans régie, sans script tiers, sans cookie : aucun bandeau de consentement n'est nécessaire. **Désactivé par défaut.**

## Variables (réglages de build de l'hébergement)

| Variable | Rôle |
| --- | --- |
| `VITE_ADS_ENABLED=true` | Active l'encart (accueil et bibliothèque seulement) |
| `VITE_SPONSOR_URL` | Lien (https), obligatoire |
| `VITE_SPONSOR_NAME` | Nom du projet (texte alternatif de l'image) |
| `VITE_SPONSOR_BANNER` | Bandeau, **1940 × 266 px**, affiché en 970 × 133 au maximum, recadré au centre si le format diffère |
| `VITE_SPONSOR_BANNER_MOBILE` | Facultatif, **960 × 300 px**, utilisé à 640 px et moins |
| `VITE_SPONSOR_IMAGE`, `VITE_SPONSOR_TEXT` | Sans bandeau : carte logo (320 × 112 px) et accroche |
| `VITE_SPONSOR_LABEL` | Absent : « Un autre projet de l'éditeur » ; `false` : aucune mention ; autre texte : ce texte |

Les variables `VITE_` sont lues au build : relancez un déploiement après chaque changement. Hébergez les images dans `public/` (la CSP n'autorise pas d'images distantes). Évitez les mots « ad », « sponsor » ou « banner » dans les noms de fichiers : des bloqueurs de publicité les masquent.

## Météo et conditions d'Open-Meteo

L'API gratuite d'Open-Meteo est réservée à un usage non commercial ; ses conditions citent comme exemple les sites ou applications à but non lucratif « sans abonnement ni publicité ». Un encart vers un projet gratuit, sans aucun revenu, reste défendable mais n'est pas expressément prévu : pour une certitude, écrire à `info@open-meteo.com` et conserver la réponse. Dès qu'un revenu apparaît (publicité payée, affiliation, abonnement sur le projet promu), il faut leur offre commerciale.

## Si le projet promu devient payant ou monétisé

L'encart devient de la publicité : il faut alors la mention « Publicité » ou « Partenaire », une mise à jour des pages légales, l'offre commerciale Open-Meteo, et un consentement si une régie ou un traceur est ajouté.
