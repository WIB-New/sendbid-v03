# Dossier d'architecture technique — SENDBID / PAYBID

## 1. Vue d'ensemble

```
┌─────────────────────┐   ┌─────────────────────┐
│   App SENDBID       │   │   App PAYBID        │
│  (com.sendbid.app)  │   │  (com.paybid.app)   │
│  Expo 54 / RN / TS  │   │  même codebase      │
│  APP_VARIANT=sendbid│   │  APP_VARIANT=paybid │
└──────────┬──────────┘   └──────────┬──────────┘
           │  HTTPS /api/*           │
           │  JWT Bearer             │
           ▼                         ▼
┌──────────────────────────────────────────────┐
│   Traefik (reverse-proxy, HTTPS Let's Encrypt)│
└──────────────────────┬───────────────────────┘
                       ▼
┌──────────────────────────────────────────────┐
│  Backend FastAPI (uvicorn, port 8000)        │
│  Routers: auth, transfers, wallet, agent,    │
│  notifications, chat, admin, disputes, kyc,  │
│  limits, loyalty, referrals, sessions…       │
│  WebSockets: /ws/chat, /ws/auctions, /ws/*   │
│  Services: notify, escrow, fx, payments,     │
│  twilio, didit, analytics, agent_locations   │
└──────────┬───────────────────────┬───────────┘
           │                       │
           ▼                       ▼
┌─────────────────┐    ┌───────────────────────┐
│  MongoDB 7      │    │  Services tiers       │
│ (Dokploy, TLS   │    │  Stripe · PayPal      │
│  interne,       │    │  Didit (KYC)          │
│  données        │    │  Twilio (SMS)         │
│  persistées)    │    │  SMTP Gmail/SendGrid  │
└─────────────────┘    │  Firebase (push)      │
                       │  Google Maps · API FX │
                       └───────────────────────┘
```

## 2. Stack

| Couche | Technologie |
|---|---|
| Mobile | Expo SDK 54, React Native 0.81, TypeScript, Expo Router 6, Zustand |
| Backend | Python 3.12, FastAPI, Uvicorn, Motor/PyMongo (async) |
| Base | MongoDB 7 (conteneur Dokploy, TLS interne, volumes persistants) |
| Reverse proxy | Traefik (Dokploy), certificats HTTPS automatiques |
| Déploiement | Docker Compose via Dokploy, auto-deploy GitHub webhook |
| Build mobile | EAS Build (APK preview), CI GitHub Actions |

## 3. Flux critiques

### Transfert cash avec enchères
`Client crée draft → wallet requis → séquestre → BIDDING → moteur d'enchères (5 rounds, WS temps réel) → AGENT_ASSIGNED → agent confirme remise → code retrait validé → COMPLETED → déblocage séquestre + commissions`

### Virement P2P
`Débit atomique expéditeur → lookup devise destinataire → conversion FX (pivot EUR) → crédit → écritures + notifications`

## 4. Modèle de données (collections principales)

| Collection | Rôle |
|---|---|
| `users` | Comptes, rôles, KYC tiers, wallet {amount,currency}, PIN hash, indices uniques email+phone |
| `transfers` | Cycle de vie complet, bidding rounds, escrow, codes retrait |
| `wallet_transactions` | Écritures p2p/recharge/retrait avec montants 2 devises + taux |
| `corridors` | Pays dest., devise, `fx_rate_eur`, bornes frais, retrait min/max |
| `agents` | Profil agent : agence, zone, compte commun, solde caisse |
| `agent_auction_bids`, `auction_events` | Enchères et audit |
| `chats`, `chat_messages` | Conversations tripartites + support |
| `notifications`, `notification_tokens` | Push/email/SMS |
| `otp_codes`, `sessions` | OTP, appareils, tokens Expo |
| `kyc_documents`, `didit_sessions` | Vérifications |
| `disputes`, `limits`, `loyalty`, `referrals`, `receipts`, `agent_cash_*` | Fonctionnel |

## 5. Sécurité

- JWT 7 jours (`JWT_SECRET`), PIN bcrypt, OTP à usage unique + TTL
- QR de retrait signé HMAC (`QR_HMAC_SECRET`), code à usage unique
- Séquestre (`escrow.py`) : fonds gelés jusqu'à livraison confirmée
- Indices uniques MongoDB : `email`, `phone` (anti-doublons)
- `CSRF_SECRET`, `ALLOWED_ORIGINS` sur les panels
- Secrets jamais dans le code : `.env` Dokploy uniquement
- HTTPS partout, MongoDB interne au réseau Docker (non exposé publiquement)
- Credentials service (Twilio/Stripe/etc.) — rotation recommandée post-livraison
