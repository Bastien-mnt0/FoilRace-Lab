# Audit de conformité FoilRace Lab : rapport (29 novembre 2026)

Périmètre : le zip transmis. Lus intégralement : configuration, règles Firestore, couche cloud, `gpx`, `backup`, `exporters`, `weather`, `db`, `storage`, `files`, `demo`, `text`, `App`, `Account`, import. Parcourus par recherche ciblée : `report`, `RaceMap`, `Dashboard`, `WeatherPanel`, `race`. **Non lus** : `sync.js`, calculs sportifs, la plupart des composants et feuilles de style : ils ne sont pas vérifiés.

Statuts : VÉRIFIÉ, À CONFIRMER, NON CONFORME, NON APPLICABLE.

## A. Fichiers créés et modifiés

| Fichier | Rôle | Raison |
|---|---|---|
| `public/mentions-legales.html` (nouveau) | Mentions légales | LCEN. Champs éditeur, directeur de publication, adresse de l'hébergeur à compléter |
| `public/confidentialite.html` (nouveau) | Politique de confidentialité | RGPD, traitements A à F, stockage/traceurs, droits, CNIL |
| `public/cgu.html` (nouveau) | Conditions d'utilisation | Analyses indicatives, données importées, suppression, droit applicable |
| `public/legal.css` (nouveau) | Style des pages légales | Thème sombre/clair, contrastes AA, lien d'évitement |
| `public/robots.txt`, `sitemap.xml`, `llms.txt` (nouveaux) | Référencement et agents IA | Pages publiques seulement ; robots de recherche/assistants IA autorisés, robots d'entraînement refusés |
| `index.html` | Métadonnées | Canonical, Open Graph, JSON-LD `WebApplication`, repli `noscript` avec liens légaux |
| `public/_headers` | En-têtes | Domaine Firebase réel dans la CSP (toujours en rapport seul) |
| `src/App.jsx`, `src/styles/shell.css` | Pied de page et lien d'évitement | Liens légaux, contact ; accès clavier |
| `src/lib/files.js`, `ExportButtons.jsx`, `ReportButton.jsx`, `pages/Dashboard.jsx`, `pages/Account.jsx` | Information des utilisateurs | Rappel « données personnelles » après export ; avertissement de suppression des copies locales |
| `src/components/cloud/CloudBanner.jsx`, `pages/Account.jsx` | Information à la connexion | Lien vers la politique et liste des données envoyées au cloud |
| `src/pages/Analysis.jsx`, `Dialogs.jsx`, `RaceMap.jsx`, `charts/TimeSeries.jsx`, `styles/tokens.css`, `base.css` | Accessibilité | Onglets ARIA et flèches, graphique lisible au clavier, piège de focus des modales, carte étiquetée, contrastes |
| `README.md` | Documentation | Correction « sans serveur » (faux avec le cloud) et renvoi vers ce rapport |

Les fichiers `backup.js`, `codec.js`, `exporters.js`, `gpx.js`, `race.js`, `text.js` et `tests/security.test.js` apparaissent modifiés dans git, mais ce sont des différences de fins de ligne déjà présentes dans le zip : je n'y ai pas touché.

## B. Résumé par point de la phase 2

1. **Mentions légales.** Non conforme avant (aucune page). Créée, liée dans le pied de page. Reste : identité, adresse, directeur de publication (ou option anonymat LCEN art. 6-III-2), adresse de Cloudflare à vérifier.
2. **RGPD.** Non conforme avant (aucune information). Politique créée, traitements séparés : local, cloud Google, Open-Meteo, OpenStreetMap, Cloudflare, connexion Google. Les durées inconnues sont marquées `[DURÉE À CONFIRMER]`. Reste : base légale à valider, durée d'inactivité, région Firestore exacte, cadre des transferts hors UE, conditions Google signées, politique pour les mineurs.
3. **Cookies et traceurs.** Aucun cookie posé par le code, aucun outil de mesure ni de publicité (VÉRIFIÉ dans `src/`). IndexedDB et le stockage du SDK Firebase sont nécessaires au service demandé : **aucun bandeau créé** (justification dans la politique, section 4). À CONFIRMER par inspection du navigateur (onglet Application) après connexion.
4. **CGV, médiation.** NON APPLICABLES (voir D).
5. **CGU.** Créées. Précisent résultats indicatifs, erreurs GPS, météo de modèle, rôle du compte facultatif, responsabilité sur les fichiers importés. Pas de décharge générale. Reste : relecture juridique.
6. **Imports et exports.**
   - Import GPX (déjà solide, VÉRIFIÉ à la lecture) : 25 Mo, 2 M points, entités XML refusées, enfants directs uniquement, nombres stricts.
   - Import JSON (déjà solide) : 60 Mo, liste blanche de champs, identifiants réservés écartés, migrations, versions futures refusées.
   - Corrigé : rappel « données personnelles » après chaque export.
   - Non corrigé (décision à prendre) : le GPX d'origine est conservé en entier, localement et dans le cloud, avec ses métadonnées éventuelles.
7. **Services tiers.** Voir le tableau ci-dessous. Les règles Firestore isolent chaque compte par `request.auth.uid` (VÉRIFIÉ à la lecture, **non testé en conditions réelles**). Leur déploiement est À CONFIRMER dans la console.
8. **Accessibilité.** Corrigé : contrastes (`--text-3` passait à 3,5–3,7:1 en sombre et 2,9:1 en clair, `--tint` clair à 4,1:1), lien d'évitement, onglets ARIA avec flèches, graphique des séries temporelles lisible au clavier (flèches, Début, Fin), piège de focus et retour de focus dans les modales, carte étiquetée. Déjà en place : `lang="fr"`, focus visible, `prefers-reduced-motion`, notifications `aria-live`, étiquettes ARIA des graphiques et du replay. Voir « à vérifier à la main ».
9. **Référencement et IA.** Créés : `robots.txt` (refus des robots d'entraînement, accueil aux robots de recherche et d'assistants), `sitemap.xml`, `llms.txt`, canonical, Open Graph, JSON-LD. Le contenu de l'application est rendu par JavaScript : seul le repli `noscript` et les pages légales sont lisibles sans. `robots.txt` n'est pas une protection d'accès : les données privées ne sont de toute façon servies à aucune adresse publique.
10. **Propriété intellectuelle.** Dépendances : MIT, Apache-2.0, BSD, ISC, 0BSD ; un composant CC-BY-4.0 (outil de développement). Aucune incompatibilité détectée. Attributions présentes : OSM sur les cartes, Open-Meteo dans l’onglet météo et le PDF, les deux dans les mentions légales. Aucune image tierce : seul le favicon SVG (origine à confirmer par toi).
11. **Contact.** Adresse `foilrace.lab@gmail.com` affichée dans le pied de page et dans chaque page légale.
12. **Sécurité.** Déjà en place : aucun `innerHTML`/`eval`, nettoyage des textes, validation GPX/JSON/cloud, clés Firebase publiques non secrètes, règles par `uid`, aucun secret dans l'historique git (VÉRIFIÉ). Reste : CSP en rapport seul (à activer après test réel de la connexion, des cartes et de la météo), `npm audit` non exécuté (réseau indisponible).
13. **Risques spécifiques.** Fuite de traces : aucune route publique ; copies locales conservées après suppression de compte (désormais annoncé) ; sauvegardes cloud non publiques d'après les règles ; absence de suppression : corrigée par la fonction existante « Supprimer mon compte ».

### Tableau des services tiers

| Service | Rôle | Données envoyées | Verdict |
|---|---|---|---|
| Firebase Auth et Firestore (Google) | Connexion et sauvegarde facultatives | Profil Google, régates complètes, GPX d'origine | Nécessaire (facultatif pour l'utilisateur). À surveiller : région exacte, transferts, durées |
| accounts.google.com, apis.google.com | Fenêtre de connexion | Gérées par Google | Nécessaire à la connexion. Aucun consentement, car déclenché par l'utilisateur |
| Open-Meteo | Météo historique | Dates, position arrondie à 0,01°, adresse IP | À surveiller : usage non commercial seulement (la publicité envisagée le remettrait en cause), limites d'appels, attribution CC BY 4.0 présente |
| OpenStreetMap (tuiles) | Fonds de carte | Adresse IP, tuiles demandées | À surveiller : politique d'usage des tuiles, trafic faible acceptable ; alternative éventuelle si l'audience augmente |
| Cloudflare | Hébergement | Données techniques de requête | Nécessaire. Journaux à confirmer |

## C. À faire par un humain

Mis à jour le 30 novembre 2026 après tes réponses : option anonymat LCEN choisie, Firestore eur3, pas de purge automatique, accord parental pour les mineurs, code tous droits réservés, logo créé par toi, GPX d'origine conservé. Restent ouverts :
- Confirmer que tes éléments d'identification sont bien enregistrés chez Cloudflare (option anonymat).
- Vérifier l'adresse de Cloudflare, Inc. et l'entité contractante de Google, à renseigner dans les mentions légales.
- Journaux Cloudflare : l'éditeur confirme qu'aucun journal, Web Analytics ni Logpush n'est activé (renseigné). Conservation Open-Meteo : 90 jours selon leurs conditions (renseigné).
- Les points 4 à 7 de la liste ci-dessous (tests, CSP, conditions des services tiers, relecture).

Liste initiale (certains points sont désormais traités) :

- Renseigner nom, adresse, directeur de publication, ou choisir l'option anonymat LCEN et la communiquer à Cloudflare.
- Vérifier l'adresse et le statut de Cloudflare, Inc., et l'entité contractante de Google (Firebase).
- Confirmer la région Firestore exacte, les durées (inactivité) et le cadre des transferts hors UE.
- Vérifier les conditions Open-Meteo et la politique des tuiles OpenStreetMap.
- Vérifier que `firestore.rules` est bien déployé et tester l'isolation entre deux comptes avec le simulateur.
- Tester dans le navigateur : connexion Google, synchronisation, cartes, météo, avec la CSP en rapport seul (console), puis la passer en `Content-Security-Policy`.
- Inspecter les cookies et le stockage après connexion (confirmer la section 4 de la politique).
- Origine et licence du favicon et du nom « FoilRace Lab » (dépôt de marque éventuel).
- Décider de la gestion des mineurs et de la minimisation du GPX d'origine.
- Vérifier la configuration Cloudflare (journaux, `html_handling`) et la réponse des URL `.html`.
- Choisir le nom de domaine définitif : le sous-domaine `workers.dev` actuel apparaît dans les pages légales, le sitemap et le `llms.txt`.
- Relecture juridique finale.

### À vérifier à la main (accessibilité)
Lecteur d'écran sur la carte Leaflet (pose et déplacement de bouées au clavier), graphiques polaire/VMG/tendance (valeurs en texte), tableau des conditions, ordre de tabulation du replay, contrastes des couleurs de bâbord/tribord et des graphiques, rendu à 200 % de zoom et à 320 px.

## D. Points non applicables

CGV, paiements, remboursements, rétractation, médiation de la consommation et obligations de vente en ligne : service gratuit, sans transaction, sans publicité ni vente de données. À réévaluer si une offre payante ou la publicité arrive (cookies et consentement, conditions Open-Meteo, informations légales supplémentaires).

## E. État final

| Domaine | État | Commentaire |
|---|---|---|
| Mentions légales | Partiellement conforme | Page créée, identité et hébergeur à compléter |
| RGPD | Partiellement conforme | Politique créée, bases légales et durées à valider |
| Données GPS | Partiellement conforme | Information et alertes d'export ajoutées, GPX d'origine non minimisé |
| Stockage local | À confirmer | Documenté, inspection navigateur à faire |
| Firebase et Google | À confirmer | Règles saines à la lecture, déploiement et région à vérifier |
| Cookies | Non applicable (sous réserve) | Aucun traceur soumis à consentement détecté dans le code |
| CGU | Partiellement conforme | Créées, relecture juridique à faire |
| Imports et exports | Conforme sur les éléments vérifiés | Imports durcis ; avertissement d'export ajouté |
| Services tiers | À confirmer | Conditions Open-Meteo et OSM à vérifier |
| Accessibilité | Partiellement conforme | Corrections faites, contrôle manuel requis |
| Référencement IA | Conforme sur les éléments vérifiés | À revalider après déploiement |
| Propriété intellectuelle | À confirmer | Licences des dépendances vérifiées, favicon et nom à confirmer |
| Sécurité | Partiellement conforme | CSP à activer, `npm audit` à lancer |

## Vérifications réellement exécutées

- `node --test tests/*.test.js` : 104 réussis, 0 échec (ces tests ne couvrent pas l'interface).
- Analyse syntaxique (Babel) des 11 fichiers JS/JSX modifiés : sans erreur. Équilibre des balises des 4 pages HTML : correct.
- Rendu d'une page légale (bureau 1100 px et mobile 390 px) : sans défilement horizontal.
- **Non exécuté** : `npm run build` (les binaires Rollup/esbuild du zip sont pour Windows et le réseau est coupé ici), test des imports GPX/JSON dans le navigateur, IndexedDB, Firebase réel, comportement mobile de l'application, lecteur d'écran. À lancer chez toi : `npm run build` puis `npm run preview`.
