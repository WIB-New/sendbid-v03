# 🌐 APIs externes intégrées — SENDBID / PAYBID

> Inventaire complet des services tiers utilisés par le backend FastAPI, les apps mobiles
> (Expo) et le portail web. Vérifié dans le code au 12/11/2026.

Légende : ✅ **Obligatoire** · ⚙️ **Optionnel** · 🔁 **Fallback auto**

---

## 💳 Paiements & flux d'argent

| API | Rôle | Variables d'environnement | Statut |
|---|---|---|---|
| **Stripe** | Recharge wallet par carte, checkout session, webhooks de crédit | `STRIPE_API_KEY`, `STRIPE_WEBHOOK_SECRET` | ✅ Obligatoire |
| **PayPal** | Recharge + payout PayPal | `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET`, `PAYPAL_MODE` (`live`/`sandbox`), `PAYPAL_PAYOUTS_ENABLED` | ⚙️ Optionnel |
| **CinetPay** | Mobile Money UEMOA/CEMAC (CI, SN, BF, ML, CM, TG, GN…) — collect + payout | `CINETPAY_API_KEY`, `CINETPAY_SITE_ID`, `CINETPAY_MODE` | ⚙️ Optionnel |
| **MTN Mobile Money** | Collect / payout MoMo via `MOMO_PROVIDER` | `MOMO_PROVIDER=mtn`, `MOMO_PROVIDER_URL`, credentials | ⚙️ Optionnel |
| **Wave** | Checkout + payout Wave (`api.wave.com`) | `MOMO_PROVIDER=wave` | ⚙️ Optionnel |
| **FXP — Forex Platform** | **Taux de change live** — microservice interne `api-forexplatform.sendbid.app` | `FXP_API_URL`, `FXP_API_KEY` | ✅ Obligatoire |

> ⚠️ Sans `FXP_API_KEY`, aucun taux live → toute la conversion monétaire tombe.

---

## 📱 Communication & notifications

| API | Rôle | Variables | Statut |
|---|---|---|---|
| **Twilio** | SMS OTP, vérification numéro (`lookups`), **appels vocaux** agent↔client | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` / `TWILIO_FROM_PHONE` | ✅ Obligatoire |
| **SendGrid** | Emails transactionnels (OTP, reset MDP, alertes) | `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, `SENDGRID_FROM_NAME` | ✅ Recommandé |
| **SMTP** (fallback) | Même rôle si SendGrid absent (Gmail ou autre relais) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_TLS` | 🔁 Alternative |
| **Expo Push + FCM** | Notifications push des apps mobiles (Firebase Admin SDK) | `FIREBASE_CREDENTIALS_PATH` + `google-services.json` | ✅ Obligatoire mobile |
| **PhoneVerify** (`phoneverify.aiforge.world`) | Validation avancée des numéros de téléphone | `PHONEVERIFY_API_KEY`, `PHONEVERIFY_URL` | ⚙️ Optionnel |

---

## 🪪 KYC & identité

| API | Rôle | Variables | Statut |
|---|---|---|---|
| **DIDIT** | Vérification d'identité KYC (session vidéo / selfie / document) | `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` | ✅ Obligatoire KYC |
| **Google OAuth** | Connexion sociale Google | `GOOGLE_CLIENT_ID` | ⚙️ Optionnel |
| **Apple Sign-In** | Connexion sociale iOS | `APPLE_CLIENT_ID` | ⚙️ iOS |

> ⚠️ Sans DIDIT, le KYC est impossible → plafonds de transfert bloqués au tier 0.

---

## 🗺️ Cartes & itinéraires

| API | Rôle | Variables | Statut |
|---|---|---|---|
| **Google Maps** | Itinéraires agent→client, géocodage, adresses | `GOOGLE_MAPS_API_KEY` | ⚙️ Recommandé |
| **OSRM** (`router.project-osrm.org`) | Itinéraires routiers gratuits sans clé | — | 🔁 Fallback auto |
| **flagcdn.com** | Images de drapeaux pays sur le portail web | — | ✅ Web |
| **OpenStreetMap embed** | Cartes embarquées (fallback) | — | 🔁 Fallback |

---

## 🤖 IA, build & divers

| API | Rôle | Variables | Statut |
|---|---|---|---|
| **Emergent LLM** | Support chat / réponses IA | `EMERGENT_LLM_KEY` | ⚙️ Optionnel |
| **Expo / EAS** | Build + distribution APK (iOS/Android) | `eas.json` → `EXPO_PUBLIC_BACKEND_URL`, `EXPO_PUBLIC_APP_VARIANT` | ✅ Mobile |
| **MongoDB** | Base de données (Dokploy service `sendbid-mongo`) | `MONGO_URL`, `DB_NAME` | ✅ Obligatoire |

---

## 🔐 Variables transverses (toutes envs)

| Variable | Rôle |
|---|---|
| `JWT_SECRET` | Signature des tokens d'accès |
| `QR_HMAC_SECRET` | Signature des QR codes de retrait/recharge |
| `CSRF_SECRET` | Protection CSRF des panels web `/api/web/*` |
| `ENVIRONMENT` | `production` active les garde-fous (ex. skip email → échec honnête) |
| `PUBLIC_BACKEND_URL` | URL publique du backend (liens email, webhooks, deep links) |
| `ALLOWED_ORIGINS` | Whitelist CORS |
| `PANEL_BARE_DOMAIN` | Domaine apex pour les panels (`admin.`, `agency.`…) |
| `ALT_DOMAIN` | Hostname OVH de secours (`vps-*.vps.ovh.net`) |
| `SENDBID_APP_URL` | Deep links vers l'app mobile |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Compte admin bootstrap (1er boot `seed.py`) |
| `DEMO_CLIENT_*` | Compte démo client |

---

## ✅ Checklist déploiement Dokploy

### Minimum viable (app fonctionnelle)
- [ ] `MONGO_URL`, `DB_NAME`, `JWT_SECRET`, `QR_HMAC_SECRET`, `ENVIRONMENT=production`
- [ ] `PUBLIC_BACKEND_URL`, `ALLOWED_ORIGINS`, `PANEL_BARE_DOMAIN`, `ALT_DOMAIN`
- [ ] `FXP_API_URL` + `FXP_API_KEY`
- [ ] `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM_NUMBER`
- [ ] `SENDGRID_API_KEY` **ou** bloc `SMTP_*` complet
- [ ] `STRIPE_API_KEY` + `STRIPE_WEBHOOK_SECRET`
- [ ] `DIDIT_API_KEY` + `DIDIT_WORKFLOW_ID`
- [ ] `FIREBASE_CREDENTIALS_PATH` + fichier de credentials monté

### Recommandé
- [ ] `GOOGLE_MAPS_API_KEY` (sinon OSRM fallback)
- [ ] `PAYPAL_CLIENT_ID` / `PAYPAL_SECRET` / `PAYPAL_MODE=live`
- [ ] `CINETPAY_*` ou `MOMO_PROVIDER` pour le Mobile Money local
- [ ] `GOOGLE_CLIENT_ID` / `APPLE_CLIENT_ID` (login social)
- [ ] `PHONEVERIFY_API_KEY`
- [ ] `EMERGENT_LLM_KEY` (support IA)

### Build mobile (EAS)
- [ ] `EXPO_PUBLIC_BACKEND_URL` = URL publique du backend
- [ ] `EXPO_PUBLIC_APP_VARIANT` = `sendbid` ou `paybid` selon l'APK
- [ ] `google-services.json` dans `frontend/` pour FCM Android
- [ ] Credentials APNs pour iOS (Expo dashboard)

---

## 🧪 Endpoints de santé utiles

| Endpoint | Vérifie |
|---|---|
| `GET /api/health` | Backend + Mongo up |
| `GET /api/transfers/fx-rate` | FXP (taux live) |
| `GET /api/app-version` | Config version apps |
| `GET /api/corridors` | Données corridors/pays |
