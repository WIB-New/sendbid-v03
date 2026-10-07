# Sendbid / Paybid

Plateforme de transfert d'argent FinTech — monorepo contenant :

- **SENDBID** : app mobile client (envoi de transferts, wallet, KYC)
- **PAYBID** : app mobile agent/guichet (encaissements, décaissements, gestion d'agence)
- **Backend** : API FastAPI + MongoDB, hébergé derrière `api.sendbid.app`
- **Panels web** : superadmin, admin, partenaire, agence, agent mobile (servis par le backend)

## Stack

| Couche | Technologie |
|---|---|
| Mobile | Expo SDK 54 · React Native 0.81 · Expo Router 6 · TypeScript · Zustand · Axios |
| Backend | FastAPI · Motor (MongoDB async) · JWT · httpx |
| Base de données | MongoDB 7 (Docker, self-hosted) |
| Déploiement | Docker Compose + Dokploy + Traefik (VPS OVH) |
| Builds mobile | EAS Build (`preview-*` = APK interne, `production-*` = AAB store) |

## Structure du repo

```
sendbid-v02/
├── frontend/                 # App Expo — les DEUX apps (variant sendbid | paybid)
│   ├── app/                  # Routes Expo Router
│   │   ├── (tabs)/           # Onglets SENDBID (client)
│   │   ├── paybid/           # Routes PAYBID (agent/guichet)
│   │   │   └── (tabs)/       # Onglets : Tableau, Transferts, Portefeuille, Gestion, Profil
│   │   ├── admin/ agent/ partner/   # Panels web embarqués
│   │   └── index.tsx         # Splash + routage par rôle
│   ├── app.config.js         # Config dynamique par variante (nom, package, icône)
│   ├── eas.json              # Profils de build EAS
│   └── src/                  # api client, store, thème, composants partagés
├── backend/
│   ├── server.py             # Entrée FastAPI (CORS, CSRF, rate-limit)
│   ├── core/                 # config, db, sécurité, middlewares
│   ├── routers/              # auth, kyc, transfers, agent/, admin, web_panels/
│   ├── services/             # didit.py (KYC), push, providers…
│   └── seed.py               # Données de démo
├── deploy/                   # Dockerfiles, .env.example, nginx, traefik
├── docs/                     # Architecture, procédures build/deploy, spec KYC
└── docker-compose.yml        # mongo + backend + panels (prod Dokploy)
```

## Prérequis

- Node.js 20+ et **yarn** (packageManager fixé à `yarn@1.22.22`)
- Python 3.12 + `venv` pour le backend
- MongoDB 7 (local ou via `docker compose up mongo`)
- EAS CLI (`npx eas-cli`) + compte Expo pour les builds mobiles

## Démarrage rapide

### Backend

```bash
cd backend
python -m venv env312 && env312/Scripts/activate    # Windows
pip install -r requirements.txt
cp ../deploy/.env.production.example .env           # adapter MONGO_URL, secrets…
uvicorn server:app --reload --port 8001
```

API disponible sur `http://localhost:8001/api` — docs FastAPI : `/docs`.

### Frontend — SENDBID (client)

```bash
cd frontend
yarn install
yarn start          # Expo Go / device
yarn web            # preview navigateur (mode sendbid)
```

### Frontend — PAYBID (agent)

```bash
cd frontend
yarn web:paybid     # lance Expo web en mode paybid + ouvre Chrome CORS-disabled
```

En natif/Expo Go : `APP_VARIANT=paybid npx expo start`, puis se connecter avec un compte **agent**.

> La variante est lue dans `app/_layout.tsx` via `Constants.expoConfig.extra.appVariant`
> (posé par `app.config.js` à partir de `APP_VARIANT`) ou `EXPO_PUBLIC_APP_VARIANT`.

## Builds APK / AAB (EAS)

```bash
cd frontend

# APK internes (test sur device)
APP_VARIANT=paybid  npx eas-cli build --profile preview-paybid  --platform android
APP_VARIANT=sendbid npx eas-cli build --profile preview-sendbid --platform android

# AAB Play Store
npx eas-cli build --profile production-paybid  --platform android
npx eas-cli build --profile production-sendbid --platform android
```

Les profils injectent `APP_VARIANT` + `EXPO_PUBLIC_BACKEND_URL=https://api.sendbid.app`
(voir `eas.json`). Résultat : `com.paybid.app` / `com.sendbid.app`.

## Environnement

| Variable | Côté | Rôle |
|---|---|---|
| `APP_VARIANT` / `EXPO_PUBLIC_APP_VARIANT` | frontend | `sendbid` ou `paybid` |
| `EXPO_PUBLIC_BACKEND_URL` | frontend | URL de l'API (défaut `.env` local) |
| `MONGO_URL`, `DB_NAME` | backend | Connexion MongoDB |
| `JWT_SECRET`, `QR_HMAC_SECRET`, `CSRF_SECRET` | backend | Secrets — ne jamais committer |
| `ALLOWED_ORIGINS` | backend | Origines CORS autorisées |
| `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` | backend | KYC Tier 2 (provider actuel — voir `docs/KYC_SAAS_API.md` pour le remplacement) |

## KYC

- **Tier 1** : formulaire déclaratif (`POST /api/kyc/tier1`) — validé immédiatement
- **Tier 2** : session Didit hébergée (document + selfie) → webhook/polling → promotion Gold
- Remplacement Didit par une API KYC maison : spec complète dans `docs/KYC_SAAS_API.md`

## Déploiement

Voir `DEPLOY_VPS.md`, `DEPLOY_OVERVIEW.md` et `docs/DEPLOYMENT_STATE_OVH.md` — Docker Compose
+ Dokploy + Traefik sur VPS OVH, TLS automatique, panels servis en routes propres
(`/admin`, `/partner`, `/agency`, `/mobile-agent`, `/superadmin`).

## Dépôts Git

| Remote | Repo | Usage |
|---|---|---|
| `origin` | `WIB-New/sendbid-v02` | Historique v02 |
| `v03` | `WIB-New/sendbid-v03` | Repo de travail courant (`main` = copie de `main-v2`) |

```bash
git push v03 main-v2:main     # pousser la branche courante vers v03/main
```

## Documentation

Dossier `docs/` : architecture complète, procédures iOS/Android, notifications push,
opérations agence vs agent, spec API KYC SaaS. Démarrer par `docs/ARCHITECTURE_SENDFLOO.md`.
