# Régate d'exemple réelle

L'accueil de FoilRace Lab (quand aucune régate n'est enregistrée) peut présenter une vraie régate
sur la carte Leaflet : trace, bouées, vent et replay. Aucune donnée n'est fournie avec le dépôt :
sans fichier, l'accueil affiche simplement un état vide.

## Ajouter l'exemple

1. Déposer le fichier GPX dans `public/demo/` (par exemple `regate.gpx`).
2. Créer `public/demo/demo.json` à côté :

```json
{
  "gpx": "regate.gpx",
  "title": "Nom de la régate",
  "credit": "Auteur ou source de la trace",
  "license": "Licence ou autorisation (ex. CC BY 4.0)",
  "sourceUrl": "https://…",
  "wind": 225,
  "windShifts": [{ "t": "2026-07-04T10:15:00Z", "direction": 220 }],
  "marks": [{ "name": "Bouée 1", "lat": 0.0, "lon": 0.0 }],
  "course": [0, { "mark": 1, "side": "port" }],
  "startLine": { "a": { "lat": 0.0, "lon": 0.0 }, "b": { "lat": 0.0, "lon": 0.0 } },
  "finishLine": null,
  "startTime": "2026-07-04T10:20:00Z"
}
```

Seul `gpx` est obligatoire. Tous les autres champs sont facultatifs et ne doivent contenir que des
données réelles :

- `wind` : direction d'où vient le vent, en degrés vrais ; `windShifts` : relevés horodatés.
- `marks` : positions réelles des bouées ; `course` : indices dans `marks` (avec `side` facultatif).
- `startLine` / `finishLine` : extrémités `a` et `b` des lignes.
- `credit`, `license`, `sourceUrl` : affichés sous la carte.

N'embarquer que des traces dont la licence ou l'autorisation le permet.

## Comportement

- Le bouton « Ouvrir l'analyse » enregistre la régate (id `exemple-reel`) dans le stockage local du
  navigateur, puis ouvre l'analyse complète. Une copie déjà enregistrée n'est jamais écrasée.
- Un manifeste invalide ou un GPX illisible est ignoré : l'état vide s'affiche.
