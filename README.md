# Steffy Party HQ

Espace de travail de l'équipe Steffy Party : événements, briefs, tâches, calendrier, messagerie, contacts, avec Gmail, Google Drive et Google Agenda.

Hébergé sur Cloudflare (Worker + base D1), connexion par compte Google de l'équipe.

## Structure

- `public/` — l'application (HTML, CSS, JS)
- `worker/index.js` — le serveur : connexion Google, données, synchronisation, Gmail / Drive / Agenda, récap hebdo
- `wrangler.toml` — configuration Cloudflare (base D1, tâche planifiée du lundi)

## Variables à renseigner dans Cloudflare

Projet → Paramètres → Variables et secrets :

| Nom | Type | Valeur |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Texte | l'ID client OAuth (Google Cloud) |
| `GOOGLE_CLIENT_SECRET` | **Secret** | le code secret OAuth (Google Cloud) |
| `SESSION_SECRET` | **Secret** | une longue phrase aléatoire (au moins 32 caractères) |
| `ALLOWED_DOMAIN` | Texte | le domaine des adresses de l'équipe, ex. `steffyparty.org` |
| `ADMIN_EMAILS` | Texte | adresses administratrices séparées par des virgules (budgets, rôles) |

`PUBLIC_URL` et `TIMEZONE` sont déjà dans `wrangler.toml`.

## Google Cloud

- API activées : Gmail, Google Calendar, Google Drive
- Écran de consentement : **Interne**
- Client OAuth « Application Web » :
  - origine : `https://hq.steffyparty.org`
  - redirection : `https://hq.steffyparty.org/auth/callback`

## Ce que fait le serveur

- Synchronise automatiquement les rendez-vous et événements de l'app dans le Google Agenda de chaque participant (création, modification, suppression).
- Envoie un récap chaque lundi matin (tâches, rendez-vous, événements) depuis la boîte Gmail de chacun, à soi-même.
- Range les fichiers envoyés dans le Drive de la personne qui les envoie, dossier « Steffy Party HQ », partagés en lecture avec le domaine.
- Réserve les budgets et les rôles aux adresses de `ADMIN_EMAILS`.
