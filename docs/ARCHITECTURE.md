# SENDBID / PAYBID — Carte d'architecture

Guide de navigation pour développeur : **quelle fonctionnalité vit où**.

## Topologie

```
sendbid-v02/
├── backend/            FastAPI + MongoDB (Motor), JWT, OTP, FX, Stripe, webhooks
│   ├── server.py       Entrée app (montage routers, CSRF, middleware panels)
│   ├── core/           Socle transverse
│   ├── routers/        Endpoints API (voir tableau)
│   ├── services/       FX, notifications, Twilio, téléphone
│   └── templates/      Panels web admin/agence/partenaire (Jinja)
├── frontend/           Expo Router / React Native TS (SENDBID + PAYBID en un monorepo)
│   ├── app/            Routes (écrans) — variantes APP_VARIANT=sendbid|paybid
│   ├── src/components/ Composants partagés (PinGate, CenteredModal, …)
│   └── src/            api, store, i18n, txLabels, toastBus, theme
└── docs/               Ce dossier
```

## Backend — fonctionnalité → fichier

| Domaine | Fichier |
|---|---|
| **Auth** (signup, login, OTP, PIN, sessions, biométrie, mot de passe, RGPD) | `routers/auth/` (`core.py`, `otp.py`, `pin.py`, `password.py`, `sessions`, `rgpd.py`, `contact_change.py`, `models.py`) |
| **PIN oublié** (OTP email → reset PIN) | `routers/auth/pin.py` → `pin/forgot-send`, `forgot-verify`, `pin/reset` |
| **Wallet client** (solde, ledger, P2P, retraits, QR retrait) | `routers/wallet/` (`core.py`, `p2p.py`, `withdraw.py`, `models.py`) |
| **Transferts** (création, confirm atomique, escrow, remise, retry enchère, FX rate) | `routers/transfers/` (`core.py`, `bids.py`, `complete.py`, `models.py`) |
| **Enchères inversées** (rounds, offres agents, winner lowest-fee) | `routers/transfers/` + WebSocket `server.py` |
| **Agents PAYBID** (missions, remise, caisse, guichets, agence, recharges QR client) | `routers/agent/` (`core.py`, `transfers.py`, `wallet_qr.py`, `auctions.py`, `agency.py`, `guichets.py`) |
| **Float / caisse agent** (déclarations, approvisionnement, mouvements) | `routers/agent_float.py`, `routers/agent_float` collections `agent_floats` / `agent_float_movements` |
| **Gains agents** | `routers/agent/` + `services/fx.py` (conversion EUR → devise agent) |
| **FX / conversion** | `services/fx.py` → microservice `api-forexplatform.sendbid.app` (cache 60 s, pivot EUR) |
| **Corridors & marges** | `routers/corridors.py` |
| **KYC particulier & entreprise** | `routers/kyc.py`, `routers/kyc_corporate.py` |
| **Notifications** | `routers/notifications.py`, `services/notify.py` (SendGrid/Twilio) |
| **Paiements** (Stripe, PayPal, moyens de paiement) | `routers/payments.py`, `routers/paypal.py`, `routers/payment_methods.py` |
| **Chat transfert 3 parties** | `routers/chat.py` |
| **Support** | `routers/support_chat.py`, `routers/contacts.py` |
| **Bénéficiaires / contacts** | `routers/beneficiaries.py`, `routers/contacts.py` |
| **Admin API** (actions ciblées) | `routers/admin.py`, `routers/admin_ops.py` |
| **Panels web** (HTML Jinja : admin, superadmin, agence, partenaire, agent-admin, marketing, install) | `routers/web_panels/*.py` + `templates/panels/` |
| **Sécurité transverse** | `core/security.py` (hash, OTP, QR signé, PIN faible, transaction token), `core/deps.py` (JWT, `require_transaction_auth`, `require_kyc_for_amount`, `require_verified_user`), `core/rate_limit.py` |
| **CSRF / panels** | `core/panel_rewrite_middleware.py`, `routers/web_panels/csrf.py` |

## Frontend — fonctionnalité → fichier

| Domaine | Chemin |
|---|---|
| **Auth / onboarding** | `app/(auth)/` (login, signup, create-pin, otp, forgot) |
| **Verrouillage app + PIN oublié** | `src/components/AppLockGate.tsx`, `src/components/PinRecovery.tsx` |
| **PIN / biométrie universelle** | `src/components/PinGate.tsx` (prop `returnPinToCaller`, `cancelLabel`, `allowBiometric` par défaut) |
| **Accueil / wallet / ops SENDBID** | `app/(tabs)/` (index, wallet, transfers, profile, more) |
| **Transfert** | `app/transfer/` (`new.tsx`, `recap.tsx`, `auction.tsx`, `[id].tsx`, `scheduled*.tsx`) |
| **P2P / contacts / QR** | `app/wallet/p2p.tsx`, `app/contacts.tsx`, `app/contact-scan.tsx`, `app/sbtag.tsx` |
| **Retrait / recharge** | `app/withdraw.tsx`, `app/recharge.tsx`, `app/withdraw-qr.tsx` |
| **Historique / reçus** | `app/operations.tsx`, `app/wallet/op/[id].tsx`, `app/transfer/receipt.tsx` + `src/txLabels.ts` (libellés FR) |
| **PAYBID (agent)** | `app/paybid/` : `(tabs)` (missions, auctions, wallet, float, profile), `scan.tsx`, `transfer/[id].tsx`, `cash.tsx`, `float.tsx`, `agency/` |
| **Modales** | `src/components/CenteredModal.tsx` (safe-area + clavier) |
| **i18n** | `src/i18n/` (fr/en/es/pt/ar/de dicts auto-traduits) |
| **État** | `src/store.ts` (auth, wallet, toast), `src/api.ts` (axios + JWT) |

## Règles métier clés (à respecter)

- **Atomique** : tout débit passe par `find_one_and_update` filtré (`balance >= amount`) ; rollback si le crédit lié échoue.
- **Escrow** : transfert confirmé → `transfer_escrow` (−montant) ; succès → release ; échec ≥ 200 EUR → `EXPIRED` + refund ; < 200 EUR → `ABSORBED` (plateforme).
- **Cash agent** : recharge client = client +X / caisse agent +X / **wallet agent −X** ; retrait = inverse + conversion FX locale.
- **Conversion** : toujours `services/fx.py` (microservice live) — jamais de taux statique.
- **Libellés** : jamais de type technique en UI (`transfer_escrow` → « Fonds bloqués — transfert », via `src/txLabels.ts` + labels backend).
- **Sécurité opérationnelle** : toute action financière exige PIN/biométrie (`require_transaction_auth` backend + `PinGate` frontend).

## Build & déploiement

- **Backend** : `uvicorn server:app` → Dokploy/Traefik sur VPS OVH (réécritures `/admin`, `/sendbid`, `/paybid`…).
- **APK** : `cd frontend/android && gradlew.bat assembleRelease` (minSdk forcé 24 via `android/build.gradle`, NDK auto-téléchargé, APK ~117 MB à la racine `sendbid-release.apk` / `paybid-release.apk`).
- **Variantes** : `APP_VARIANT=sendbid|paybid` (`android/app/build.gradle` + `eas.json`).
