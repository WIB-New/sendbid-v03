# Documentation API et README — SENDBID / PAYBID

## 1. API — documentation interactive

Swagger auto-généré FastAPI, en production :

```
https://sendbid.51-195-109-156.sslip.io/api/docs   (Swagger UI)
https://sendbid.51-195-109-156.sslip.io/api/redoc  (ReDoc)
Health : GET /api/health → {"status":"ok","mongo":"up"}
```

**Auth** : `Authorization: Bearer <JWT>` (durée 7 jours).
**Erreurs** : `{"detail": "message lisible"}` — le front affiche `detail` en toast (aucune erreur silencieuse). Validation 422 = tableau Pydantic, formaté par `apiError()` côté mobile.

## 2. Endpoints principaux

| Route | Méthode | Rôle |
|---|---|---|
| `/api/auth/register` | POST | Inscription (email+tél+pays+ville+CGU) → OTP |
| `/api/auth/verify-email-otp` `/verify-phone-otp` | POST | Activation compte |
| `/api/auth/login` | POST | Login → JWT |
| `/api/auth/verify-pin` | POST | 2ᵉ facteur PIN |
| `/api/auth/forgot-password` `/reset-password` | POST | Récupération |
| `/api/wallet` `/wallet/recharge` `/wallet/withdraw` `/wallet/p2p` `/wallet/transactions` | GET/POST | Wallet |
| `/api/corridors` `/api/countries` | GET | Destinations + taux |
| `/api/transfers` | POST/GET | Création, liste, détail |
| `/api/transfers/{id}/assign` `/confirm` `/cancel` | POST | Cycle de vie |
| `/api/agent/auctions` `/{id}/bid` | GET/POST | Enchères agent |
| `/api/beneficiaries` | CRUD | Bénéficiaires |
| `/api/chat/*` `/api/support-chat/*` | GET/POST/WS | Conversations |
| `/api/kyc/*` | POST/GET | Vérification Didit |
| `/api/notifications` `/register-token` | GET/POST | Push |
| `/api/disputes` `/api/limits` `/api/loyalty` `/api/referrals` | GET/POST | Fonctionnel |
| `/api/admin/*` `/api/superadmin/*` | GET/POST | Back-office |
| WebSockets : `/ws/chat/{id}`, `/ws/auctions`, `/ws/agent/*` | WS | Temps réel |

## 3. README — installation

```bash
# Backend (local)
cd backend && pip install -r requirements.txt
cp .env.example .env   # renseigner MONGO_URL, JWT_SECRET…
uvicorn server:app --reload --port 8000

# Frontend (web preview)
cd frontend && npm install
EXPO_PUBLIC_BACKEND_URL=http://localhost:8000 npx expo start --web

# APK
eas build --platform android --profile preview -p android --message "v…" 
# sendbid : APP_VARIANT=sendbid com.sendbid.app
# paybid  : APP_VARIANT=paybid  com.paybid.app
```

**Variables critiques** : `MONGO_URL`, `JWT_SECRET`, `APP_VARIANT`, `EXPO_PUBLIC_BACKEND_URL` (+ intégrations Stripe/Twilio/Didit/SMTP — liste complète dans `deploy/.env.production.example`).

## 4. Stack technique

React Native/Expo 54 · Expo Router · TypeScript · Zustand · FastAPI · MongoDB 7 · Docker Compose · Dokploy · Traefik · EAS Build
