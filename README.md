# FoilRace Lab

Analyse tactique de régates de wingfoil à partir de traces GPX. Application React, Vite et Leaflet, sans backend.

## Lancer le projet

Prérequis : Node.js 20.19 ou plus récent (22.12 minimum sur la branche 22).

```bash
npm install
npm run dev
```

Ouvrir l'adresse affichée (par défaut http://localhost:5173).

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` | Version de production dans `dist/` |
| `npm run preview` | Aperçu de la version de production |
| `npm test` | Tests des calculs (sans installation) |

## Utilisation

1. Importer un ou plusieurs fichiers GPX (points `trkpt` horodatés, 25 Mo maximum par fichier).
2. Dans « Parcours et vent », saisir la direction d'où vient le vent.
3. Activer « Placer des bouées », cliquer sur la carte, puis ajouter les bouées au parcours dans l'ordre de passage.
4. Si besoin, placer le curseur au signal de départ puis choisir « Départ au curseur ».
5. Consulter l'onglet « Résumé ». La barre d'espace lance ou met en pause le replay.

## Règles de calcul

| Valeur | Définition |
| --- | --- |
| Distance | Somme des distances haversine entre points consécutifs |
| Vitesse instantanée | Distance sur une fenêtre d'environ 3 s (plus large si les points sont espacés) |
| En mouvement | Au moins 1 m/s |
| Interruption | Nouveau segment GPX, plus de 60 s sans point ou saut durable de position : aucune distance comptée |
| Point aberrant | Saut isolé impliquant plus de 31 m/s |
| VMG vent | Projection du déplacement net sur l'axe du vent. Au portant, le résumé la compte positive sous le vent |
| Allures | Près : moins de 70° du vent. Portant : plus de 110°. Travers : entre les deux |
| Passage de bouée | Point le plus proche, dans le rayon de validation, en suivant l'ordre du parcours |
| VMG bouée d'un bord | Rapprochement de la bouée divisé par la durée du bord |
| Allongement | Distance parcourue divisée par le rapprochement de la bouée |

## Limites

- Le vent est supposé constant pendant toute la régate.
- Les calculs utilisent le déplacement sur le fond : le courant n'est pas corrigé.
- La validation d'une bouée repose sur la distance : le côté de contournement et les lignes de départ ou d'arrivée ne sont pas vérifiés.
- Les données restent dans ce navigateur (IndexedDB). Effacer les données du site les supprime : conservez vos fichiers GPX.
- Le fond de carte OpenStreetMap nécessite une connexion et reste soumis à sa [politique d'usage des tuiles](https://operations.osmfoundation.org/policies/tiles/).

## Structure

```
src/lib/          GPX, calculs GPS, parcours, stockage
src/hooks/        Navigation, replay, sauvegarde
src/components/   Carte, replay, graphe, panneaux
src/pages/        Tableau de bord, analyse
tests/            Tests sur des traces synthétiques
```
