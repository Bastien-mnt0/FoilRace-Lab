# FoilRace Lab

Analyse tactique de régates de wingfoil à partir de traces GPX. Application React, Vite et Leaflet. Fonctionne entièrement en local ; la connexion Google et la sauvegarde cloud (Firebase) sont optionnelles : voir [docs/cloud-setup.md](docs/cloud-setup.md).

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
| `npm test` | Tests des calculs et de la synchronisation (sans installation) |

## Utilisation

1. Importer un ou plusieurs fichiers GPX (points `trkpt` horodatés, 25 Mo maximum par fichier).
2. Dans « Parcours et vent », saisir la direction d'où vient le vent. Pour un vent variable, placer le curseur, saisir une direction et ajouter un relevé.
3. Facultatif : saisir le courant (direction vers laquelle il porte et vitesse en nœuds), constant ou par relevés.
4. Placer les bouées, les ajouter au parcours dans l'ordre et choisir le côté de passage de chaque étape.
5. Facultatif : tracer les lignes de départ et d'arrivée (deux clics par ligne), puis placer le curseur au signal et choisir « Signal au curseur ».
6. Consulter l'onglet « Résumé ». La barre d'espace lance ou met en pause le replay.

## Météo, manœuvres, comparaison et rapport

| Fonction | Où | À savoir |
| --- | --- | --- |
| Météo historique | Onglet « Météo » | Récupérée à la demande. Le vent météo ne sert aux calculs qu'après « Utiliser ce vent pour les calculs » |
| Corrections | Onglet « Météo » | Valeurs d'origine conservées. Observations ajoutables au curseur |
| Manœuvres | Onglet « Manœuvres » | Nécessite une direction de vent |
| Secteurs et écarts | Onglet « Secteurs » | Comparaison si même rang et extrémités à moins de 75 m |
| Parcours commun | « Parcours et vent » | « Reprendre le parcours d'une autre régate » |
| Comparaison | Menu « Comparer » | 2 à 6 régates |
| Rapport | Bouton « Rapport PDF » | Carte vectorielle sans fond cartographique |
| Qualité | Onglet « Qualité » | La marge de position est une hypothèse réglable (10 m par défaut) |

### Données météo

[Weather data by Open-Meteo.com](https://open-meteo.com/), licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). L'API gratuite est réservée à un usage non commercial et soumise à des [limites](https://open-meteo.com/en/terms). La demande contient les dates et la position moyenne arrondie à 0,01°.

| Source | Pas | Précision |
| --- | --- | --- |
| Prévisions archivées (choisie en premier à partir de 2022) | 15 min | Natif seulement en Europe centrale et en Amérique du Nord, interpolé ailleurs. Rafales non natives en Europe centrale |
| Archive historique (repli) | 1 h | Maille d'environ 9 à 25 km |

Direction, vent moyen et température sont interpolés. Rafales et précipitations restent attachées à leur intervalle. Le cumul de pluie sur la course est estimé au prorata.

### Manœuvres

| Valeur | Définition |
| --- | --- |
| Détection | Changement d'amure entre deux phases stables d'au moins 5 s, au-dessus de 2 m/s, avec 45 s de transition au plus |
| Durée | Du dernier point à moins de 10° du cap d'entrée au premier à moins de 10° du cap de sortie |
| Vitesse avant et après | Moyenne sur 5 s |
| Relance | Temps depuis le début pour retrouver 95 % de la vitesse avant pendant 2 s, en 60 s au plus |
| Distance perdue | VMG des 10 s précédentes appliquée à la durée mesurée, moins la progression réelle. Négative : gain |
| Classement | Par type, selon la distance perdue, sans les mesures incertaines |

Les points forts et axes d'amélioration viennent de règles à seuils (`src/lib/insights.js`). Ils indiquent des moments à revoir.

## Règles de calcul

| Valeur | Définition |
| --- | --- |
| Distance | Somme des distances haversine entre points consécutifs |
| Vitesse instantanée | Distance sur une fenêtre d'environ 3 s (plus large si les points sont espacés) |
| En mouvement | Au moins 1 m/s |
| Interruption | Nouveau segment GPX, plus de 60 s sans point ou saut durable de position : aucune distance comptée |
| Point aberrant | Saut isolé impliquant plus de 31 m/s |
| Vent variable | Interpolation par l'angle le plus court, valeur la plus proche conservée hors des relevés |
| Courant | Vitesse surface = vitesse fond moins le courant. Composantes interpolées entre les relevés |
| VMG vent | Projection du déplacement net sur l'axe du vent, sur la surface si un courant est saisi. Au portant, le résumé la compte positive sous le vent |
| Allures | Près : moins de 70° du vent. Portant : plus de 110°. Travers : entre les deux |
| Côté libre | Point le plus proche, dans le rayon de validation |
| Côté imposé | Règle du fil tendu : bilan net d'un franchissement, dans le bon sens, d'une demi-droite partant de la bouée vers l'extérieur du virage, à 250 m maximum. Le contournement est annulé s'il est défait avant la mi-distance vers l'étape suivante |
| Lignes | Franchissement entre les deux extrémités. Sens déduit de la première bouée (départ) et de la dernière (arrivée) |
| VMG bouée d'un bord | Rapprochement de la bouée, sur le fond, divisé par la durée du bord |
| Allongement | Distance parcourue divisée par le rapprochement de la bouée |

## Limites

- Le courant est saisi à la main. Le vent et le courant sont identiques sur tout le plan d'eau à un instant donné.
- La météo provient de modèles et non de mesures sur place : une erreur de direction du vent fausse VMG, allures et manœuvres.
- La direction du vent est utilisée telle que saisie, y compris avec un courant. La route surface inclut la dérive.
- Le contrôle porte sur la position du GPS, pas sur la planche ou l'aile. Il ne détecte ni les contacts avec une bouée ni les pénalités.
- Près d'une bouée ou d'une ligne, l'erreur du GPS ou du placement manuel peut inverser le résultat.
- Le départ anticipé n'est signalé que si la trace montre un franchissement de la ligne avant le signal.
- Les portes à deux bouées ne sont pas gérées. Un franchissement pendant une interruption GPS n'est pas détecté.
- Les résultats aident à l'analyse et ne remplacent pas un jugement officiel.
- Sans compte, les données restent dans ce navigateur (IndexedDB). Effacer les données du site les supprime : conservez vos fichiers GPX.
- Le fond de carte OpenStreetMap nécessite une connexion et reste soumis à sa [politique d'usage des tuiles](https://operations.osmfoundation.org/policies/tiles/).

## Vue d'analyse en cinq sections

| Section | Contenu |
| --- | --- |
| Vue d'ensemble | Carte, replay et vitesse avec les statistiques essentielles, les conditions, le bilan en bref. Panneaux repliables : parcours et vent, météo, qualité de la trace, notes |
| Performance | Meilleures vitesses (2 s à 10 min) et meilleurs temps sur 100 m à 1 mille, VMG point par point, angle au vent, optimisation VMG, polaires (par force de vent si la météo est chargée), bâbord/tribord, bords et runs, régularité |
| Tactique | Bilan (points forts, erreurs, axes, limites), départ (délai, vitesse, départ anticipé probable avec marge GPS, extrémité favorisée), bords (temps réel et théorique, distance en trop, écart de route), contournements |
| Manœuvres | Virements et empannages : vitesses d'entrée, minimale et de sortie, durée, perte, comparaison par amure, profil de vitesse à la demande |
| Comparaison | Autres régates enregistrées : indicateurs côte à côte, évolution, tendance (dès 3 régates), régularité |

Chaque conclusion porte un niveau de confiance : **Mesuré** (lu dans la trace), **Probable** (dépend du vent, de la ligne ou des bouées saisis) ou **Estimation** (modèle indicatif). La trajectoire théorique est calculée avec la polaire du pilote lui-même (90e centile de la régate) : c'est une borne basse sans pertes de manœuvre, pas un optimum absolu. Sans vent, sans parcours ou avec trop peu de données, l'analyse concernée est indisponible et le dit ; rien n'est inventé.

Code : `src/lib/performance.js`, `src/lib/tactics.js`, `src/lib/progress.js` ; interface : `src/components/analysis/`, `src/components/charts/`, `src/styles/analysis.css`.

## Sauvegarde, export et restauration

Sans compte, tout reste dans le navigateur (IndexedDB), sans serveur ; avec la connexion Google facultative, les régates sont aussi sauvegardées dans Firebase (voir [docs/cloud-setup.md](docs/cloud-setup.md) et la politique de confidentialité). Chaque modification est enregistrée automatiquement : trace, bouées, parcours, vent, courant, météo, réglages, notes.

### Modes : sans compte ou compte Google

À l'ouverture (Firebase configuré), la page de connexion propose **Se connecter avec Google** ou **Utilisation sans compte**. Sans configuration Firebase, l'application s'ouvre directement en mode sans compte.

| | Sans compte | Compte Google |
| --- | --- | --- |
| Stockage sur l'appareil | base IndexedDB `foilrace-lab` | base `foilrace-lab-u-<uid>`, une par compte |
| Cloud | aucun, aucune donnée envoyée | Firebase (Firestore), synchronisé entre appareils |
| Après fermeture du navigateur | données conservées | session et données conservées |
| Visible par l'autre mode | non : espaces strictement séparés | non |

- **Migration volontaire** : à la connexion, si l'espace sans compte contient des régates absentes du cloud, une boîte de dialogue propose de les **copier** dans le compte (aussi disponible dans « Mon compte »). Rien n'est transféré sans accord ; les régates restent dans l'espace sans compte.
- **Déconnexion** : le moteur envoie les modifications en attente, puis relit le cloud (lecture serveur) pour confirmer que chaque régate y est enregistrée. Seulement ensuite, la base locale du compte, les caches du navigateur et la session sont supprimés. Si la sauvegarde ne peut pas être confirmée (hors ligne, erreur), rien n'est supprimé : l'utilisateur reste connecté, ou choisit explicitement de se déconnecter en perdant les modifications non sauvegardées. Les données cloud ne sont jamais supprimées par une déconnexion ; elles reviennent à la prochaine connexion.
- Une session expirée ou révoquée ne supprime rien : les données du compte restent sur l'appareil jusqu'à la reconnexion.
- Le cache hors connexion de Firestore est en mémoire (le cache hors connexion de l'application est la base locale du compte).
- Code : `src/lib/session.js` (modes, nettoyage), `src/lib/db.js` (bases par espace), `src/lib/cloud/manager.js` (déconnexion, migration), `src/components/cloud/LoginPage.jsx`.

| Action | Où | Résultat |
| --- | --- | --- |
| Retrouver, renommer, dupliquer, supprimer | Page « Mes régates » | Suppression après confirmation ; notification après chaque action |
| Export GPX | Analyse, bouton « GPX » | Trace originale : coordonnées, horodatages, HDOP si présent, segments conservés |
| Export CSV | Analyse, bouton « CSV » | `;` comme séparateur, `.` décimal, UTF-8. Position, heure et HDOP viennent du fichier ; vitesse (nd), cap et distance sont calculés sur la trace nettoyée |
| Export JSON | Analyse ou « Mes régates » | Sauvegarde complète (format `foilrace-lab`, version 2) avec un instantané des statistiques |
| Rapport PDF | Analyse, bouton « Rapport PDF » | Carte, trace, météo, statistiques, manœuvres, qualité, notes |
| Restauration | « Importer un GPX ou JSON » | Valide le fichier, migre les anciennes versions, recalcule résumé et aperçu depuis la trace |

Le CSV et le GPX ne contiennent que les données présentes dans la trace : l'altitude et la vitesse du GPS ne sont pas conservées à l'import et ne sont donc pas exportées. Si une régate du même identifiant existe, la restauration propose de la remplacer ou d'en créer une copie. Une sauvegarde créée par une version plus récente est refusée avec un message explicite. Les anciens enregistrements (sans notes, météo ou courant) sont complétés par des valeurs vides, jamais inventées.

## Structure

```
src/lib/          GPX, calculs GPS, parcours, stockage, exports (exporters.js), restauration (backup.js)
src/hooks/        Navigation, replay, sauvegarde
src/components/   Carte, replay, graphe, panneaux ; analysis/ (sections), charts/ (graphiques SVG)
src/pages/        Tableau de bord, analyse
tests/            Tests sur des traces synthétiques
```

## Encart « autre projet »

Option désactivée par défaut : un bandeau ou une carte (image locale et lien) qui présente un autre projet gratuit de l'éditeur, sur l'accueil et la bibliothèque. Voir [docs/promotion.md](docs/promotion.md).

## Pages légales et conformité

Pages statiques dans `public/` : `mentions-legales.html`, `confidentialite.html`, `cgu.html` (liens dans le pied de page de l'application). `robots.txt`, `sitemap.xml` et `llms.txt` décrivent les pages publiques ; aucune donnée d'utilisateur n'est servie à une adresse publique. Rapport d'audit : `docs/audit-conformite.md`.

## Navigation vers les passages, manœuvres, vitesse sur la carte, chutes

- **Événements GPS communs** (`src/lib/events.js`) : un instant ou un intervalle de la trace, partagé par les manœuvres, les chutes, les bords, les contournements, le départ et les alertes de qualité. `focusOn(événement)` dans `pages/Analysis.jsx` place le replay, cadre la carte, met le tronçon en évidence (puce « Vue générale » pour revenir). Bouton commun : `components/TrackLink.jsx` (« Voir sur le parcours »).
- **Manœuvres** : onglet avec Virements / Empannages, fiches, précédente/suivante, carte intégrée, tableau comparatif triable (`lib/maneuverView.js`). Les mesures viennent du détecteur existant, rien n'est recalculé.
- **Trace colorée selon la vitesse** (calque « Vitesse » de la carte) : un seul canvas (`components/map/speedLayer.js`), échelle automatique (percentiles 5–95 %) ou personnalisée en nœuds, légende, vitesse au toucher d'une portion. La couleur apparaît progressivement jusqu'au curseur du replay (dessin incrémental en avant, redessin complet en arrière).
- **Chutes** (`lib/falls.js`, onglet « Chutes ») : vitesse filtrée à part, classement chute probable / perte de vitesse / perte en manœuvre, sensibilité réglable. Calculé à l'affichage : rien n'est ajouté aux analyses sauvegardées.
- `ANALYSIS_VERSION` passe à 2 : les analyses en cache se recalculent une fois pour porter les cibles « Voir sur le parcours ».
