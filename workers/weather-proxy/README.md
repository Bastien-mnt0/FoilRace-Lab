# Relais météo (Cloudflare Worker)

Ajoute la clé de l'offre commerciale Open-Meteo côté serveur. Obligatoire dès que le site affiche de la publicité :
l'API gratuite est réservée à un usage non commercial.

```bash
cd workers/weather-proxy
npx wrangler secret put OPEN_METEO_API_KEY
npx wrangler deploy
```

Puis, dans le build du site : `VITE_WEATHER_PROXY=https://foilrace-weather.<compte>.workers.dev`.
Ajoutez ce domaine à `connect-src` (public/_headers) et le domaine du site de test à `ALLOWED_ORIGINS`.
Ajoutez une règle de limitation de débit Cloudflare sur ce Worker pour éviter qu'un tiers ne consomme votre quota.
