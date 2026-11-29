# Compte Google et synchronisation cloud

FoilRace Lab fonctionne sans compte (mode local, comme avant). Avec Firebase configuré, chaque compétiteur se connecte avec Google, ses régates sont sauvegardées dans son espace personnel et réapparaissent sur tous ses appareils.

**Tout tient dans l'offre gratuite de Firebase (Spark), sans carte bancaire** : Authentication (Google) et Firestore. Aucun Firebase Storage, aucun Worker, aucun serveur : l'application reste un site statique, hébergeable n'importe où (GitHub Pages, Cloudflare, Netlify…).

## 1. Architecture

| Couche | Fichiers | Rôle |
| --- | --- | --- |
| Authentification | `src/lib/cloud/auth.js` | Connexion Google (Firebase Auth), session persistante, erreurs lisibles, session expirée |
| Stockage cloud | `src/lib/cloud/remote.js`, `codec.js`, `blobs.js` | Firestore : métadonnées, paramètres, préférences, records, et fichiers (GPX d'origine, trace, analyse) compressés |
| Synchronisation | `src/lib/cloud/sync.js`, `manager.js` | Moteur de réconciliation, file d'attente hors ligne, conflits, état de synchro |
| Migration | `src/lib/cloud/migration.js` | Transfert vérifié des régates locales, reprise, anti-doublons |
| Cache local | `src/lib/db.js`, `storage.js`, `cloud/local.js` | IndexedDB v2 : régates, GPX d'origine, métas de synchro, analyses sauvegardées |
| Interface | `src/components/cloud/*`, `pages/Library.jsx`, `pages/Account.jsx` | Bouton Google, menu compte, bibliothèque, page compte, dialogue de migration |

Le moteur (`sync.js`) ne connaît ni Firebase ni IndexedDB : il reçoit ces deux adaptateurs. C'est ce qui permet de le tester sans réseau (`tests/cloud.test.js`) et d'ajouter plus tard d'autres données personnelles sans toucher à l'authentification.

### Données cloud (tout sous l'identifiant du compte)

```
users/{uid}                              profil (nom, e-mail, photo, dates)
users/{uid}/races/{id}                   métadonnées légères + révision (rev) + indicateurs de performance
users/{uid}/races/{id}/parts/body        paramètres, parcours, météo, annotations
users/{uid}/races/{id}/files/{fichier}   original.gpx | track.json | analysis.json
                                         → document descriptif (taille, SHA-256) + morceaux « fichier~0 », « fichier~1 »…
                                           (gzip, 800 Ko par morceau : la limite d'un document Firestore est 1 Mio)
users/{uid}/private/settings             préférences
users/{uid}/private/records              records personnels
```

Un GPX d'une heure pèse quelques centaines de Ko et se compresse d'environ 5 à 10 fois : une régate occupe en général 2 à 4 documents.

### Synchronisation, en bref

* Chaque régate locale a une « méta » : compte propriétaire, révision cloud connue, modifications en attente.
* Une écriture cloud n'est acceptée que si la révision attendue est encore la bonne (transaction). Sinon : conflit.
* Conflit : la version la plus récente gagne, **l'autre est conservée comme copie** (« … version locale/cloud JJ/MM/AAAA »). Même contenu des deux côtés : aucune copie.
* Suppression : une « pierre tombale » reste dans le cloud pour que les autres appareils la répercutent.
* Hors ligne : tout reste consultable et analysable ; les modifications attendent, puis partent automatiquement (retour du réseau, retour sur l'onglet, nouvelle tentative espacée).
* Les analyses ne sont recalculées que si les données qui les déterminent changent (`analysisKey`) ou si `ANALYSIS_VERSION` (`codec.js`) est incrémenté après une évolution de l'algorithme. Le GPX d'origine est conservé pour ce cas.

## 2. Configuration Firebase, pas à pas

1. Console Firebase (https://console.firebase.google.com) > **Ajouter un projet** (Google Analytics inutile). Rester sur le forfait **Spark** (gratuit).
2. **Authentication** > Commencer > *Sign-in method* > activer **Google**.
3. **Authentication > Paramètres > Domaines autorisés** : ajouter le domaine de production, exactement celui qui apparaît dans la barre d'adresse (par exemple `monpseudo.github.io` ou `xxx.workers.dev`). `localhost` y est déjà. Sans cela : erreur « domaine non autorisé ».
4. **Firestore Database** > Créer une base : édition Standard, ID `(default)`, région européenne (`eur3` ou `europe-west9`), **mode production**.
5. **Paramètres du projet > Général > Vos applications > Web (`</>`)** : enregistrer l'application et copier `apiKey`, `authDomain`, `projectId`, `appId`. **Ne pas activer Storage.**
6. Créer `.env.local` à partir de `.env.example` avec ces quatre valeurs. Ce sont des identifiants publics, pas des secrets : la sécurité vient des règles Firestore. Aucune clé privée (compte de service) ne doit entrer dans le projet.

## 3. Règles de sécurité

`firestore.rules` :

* seul le propriétaire (`request.auth.uid == uid`) lit, écrit ou supprime ses données ; aucun accès entre comptes, aucun accès public ;
* l'identité repose uniquement sur l'identifiant Firebase, jamais sur une adresse e-mail transmise par le client ;
* validation de forme (champs obligatoires, tailles, empreintes SHA-256, révision qui avance d'un cran, fichiers limités à trois noms et à 30 Mo) ;
* tout le reste est refusé.

Déploiement :

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # choisir le projet
firebase deploy --only firestore:rules,firestore:indexes
```

## 4. Lancer et déployer l'application

```bash
npm install
cp .env.example .env.local    # puis renseigner les 4 valeurs
npm run dev                   # développement
npm run build                 # production dans dist/
```

Les variables `VITE_*` sont intégrées **au moment du build**. Il faut donc les fournir à l'outil qui construit le site en production :

* **Cloudflare** (Workers/Pages relié à GitHub) : dans le projet > Settings > Variables and Secrets, au niveau du *build*, ajouter les quatre `VITE_FIREBASE_*`, puis relancer un déploiement.
* **GitHub Pages** (GitHub Actions) : Settings > Secrets and variables > Actions > onglet *Variables*, ajouter les quatre valeurs, et les passer à l'étape `npm run build` (`env: VITE_FIREBASE_API_KEY: ${{ vars.VITE_FIREBASE_API_KEY }}`, etc.).

`public/_headers` ajoute `Cross-Origin-Opener-Policy: same-origin-allow-popups` pour la fenêtre de connexion Google sur les hébergeurs qui le lisent (Cloudflare, Netlify). GitHub Pages ne permet pas de régler les en-têtes : la connexion par fenêtre fonctionne quand même.

Remarque mobile : la connexion utilise d'abord une fenêtre (pop-up) ; si le navigateur la bloque, l'application bascule sur la redirection. Certains navigateurs mobiles restreignent le stockage tiers pendant une redirection : si elle échoue, autoriser les pop-ups pour le site.

### Quotas gratuits

Firestore (offre Spark) : de l'ordre de 1 Go stockés, 50 000 lectures et 20 000 écritures par jour. À ce volume, plusieurs centaines de régates tiennent largement. Vérifiez les chiffres actuels sur la page tarifs Firebase. Le tableau de bord Firebase > Utilisation permet de suivre la consommation.

### Tester en local sans toucher au vrai projet (émulateurs)

```bash
firebase emulators:start --only auth,firestore
```

Les règles sont chargées automatiquement. Pour y connecter l'application, appeler `connectAuthEmulator` et `connectFirestoreEmulator` dans `src/lib/cloud/firebase.js` (développement uniquement).

## 5. Suppression de compte et export

* **Mon compte > Exporter mes données** : un fichier JSON avec profil, préférences, records et, pour chaque régate, paramètres, trace, GPX d'origine et analyse.
* **Mon compte > Supprimer mon compte** : demande une reconnexion récente, supprime tous les documents Firestore (fichiers compris) puis le compte d'authentification. Les copies déjà présentes sur l'appareil restent disponibles hors compte.

## 6. Vérifier que tout fonctionne

Tests automatiques (sans Firebase) : `npm test` couvre l'aller-retour des données, l'envoi et la réception entre deux appareils, les modifications, les suppressions, le hors ligne, les conflits, l'intégrité, les analyses sauvegardées, la compression des fichiers et la migration (interruption, reprise, doublons).

Recette manuelle avec un vrai projet (à faire une fois après configuration) :

1. **Connexion** : « Se connecter avec Google » > l'avatar apparaît dans la barre du haut ; recharger la page : la session est conservée.
2. **Migration** : avec des régates déjà importées avant la connexion, le dialogue « Transférer vos régates » s'ouvre ; vérifier la progression, puis dans Firebase > Firestore la présence de `users/<uid>/races/<id>/files/original.gpx`.
3. **Sauvegarde** : importer un GPX connecté, ouvrir l'analyse : l'état passe à « Synchronisation en cours… » puis « Synchronisé ».
4. **Multi-appareils** : se connecter sur un second appareil : la bibliothèque se remplit seule ; ouvrir l'analyse sans réimporter. Modifier une note sur l'un : elle arrive sur l'autre.
5. **Hors ligne** : couper le réseau (DevTools > Network > Offline), modifier une régate : « Modifications en attente » ; rétablir : « Synchronisé ».
6. **Sécurité** : Firebase > Firestore > Règles > Simulateur : une lecture de `users/AUTRE_UID/races/x` avec un autre `uid` doit être refusée.
7. **Suppression** : Mon compte > Supprimer : Firestore ne contient plus rien pour ce compte.

## 7. Limites connues

* Les fichiers vivent dans Firestore : une très grosse bibliothèque (plusieurs milliers de régates) peut approcher les quotas gratuits ; dans ce cas, passer à un stockage de fichiers dédié est possible sans toucher au reste (`remote.js` est le seul fichier concerné).
* Un document de paramètres de régate est limité à environ 700 Ko (météo très dense) ; les fichiers sont découpés et n'ont pas cette limite (30 Mo par fichier).
* La synchronisation télécharge toutes les traces à la première connexion d'un appareil : prévoir un peu de temps et de données mobiles pour une grosse bibliothèque.
* Si deux comptes Google utilisent le même navigateur, les régates de l'autre compte sont masquées pendant la connexion, mais restent dans le cache local de l'appareil.
* Les analyses sauvegardées sont recalculées si l'algorithme change ou si les données qui les déterminent changent ; sur un appareil où l'analyse n'a jamais été ouverte et sans copie cloud correspondante, elle se calcule à l'ouverture (instantané en pratique).
