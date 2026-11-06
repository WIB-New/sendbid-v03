# SENDBID & PAYBID — Document technique des flux de paiement

Version : 1.0 — État actuel du code (backend FastAPI + apps Expo React Native).

Ce document décrit **l'intégralité des flux financiers** : envoi de transfert,
retrait, recharge — pour **chaque moyen de paiement** (carte, PayPal, banque,
mobile money, espèces chez agent). Il indique aussi les **prérequis**
(KYC, PIN, caisse agent, agrégateurs) et les **variables d'activation**.

---

## 1. Architecture globale

```
SENDBID (client)          Backend FastAPI          PAYBID (agent)
     │                          │                        │
     │  POST /transfers         │                        │
     │ ───────────────────────► │                        │
     │                          │  Enchères (5 tours)    │
     │                          │ ◄───────────────────── │
     │  Statuts temps réel      │  Scan QR / code        │
     │ ◄─────────────────────── │ ◄───────────────────── │
```

- **Backend** : `backend/` — FastAPI + MongoDB (Motor), JWT auth, PIN + biométrie,
  notifications in-app + push Expo + email.
- **SENDBID** : `frontend/` (variant `sendbid`) — app expéditeur/bénéficiaire.
- **PAYBID** : `frontend/` (variant `paybid`) — app agent agréé.
- **Base URL** : `EXPO_PUBLIC_BACKEND_URL` — unique pour les deux apps.

### Moyens de paiement disponibles

| Canal | Sens | État |
|---|---|---|
| **Carte bancaire (Stripe)** | Recharge | ✅ Actif (`STRIPE_API_KEY`) |
| **PayPal** | Recharge + Retrait | ✅ Actif (`PAYPAL_*`, sandbox ou live via `PAYPAL_MODE`) |
| **Banque (SEPA/IBAN)** | Retrait | ✅ Actif (payout manuel ops, D+1/D+3) |
| **Mobile Money** (MTN, Orange, Wave, Moov…) | Retrait (+ recharge prévue) | ⏳ En cours d'activation — nécessite un **agrégateur** |
| **Espèces chez agent** | Recharge + Retrait | ✅ Actif (réseau PAYBID) |

---

## 2. Envoi d'un transfert

### 2.1 Parcours utilisateur (SENDBID)

```
/transfers/new     → formulaire (montant, destinataire, pays, mode)
/transfers/recap   → récapitulatif + frais
/transfers/success → écran succès (globe si espèces, suivi sinon)
```

1. Le client saisit : montant envoyé, devise, pays, bénéficiaire,
   **mode de livraison** (espèces agent · virement bancaire · mobile money).
2. Les **corridors** déterminent les modes disponibles (`GET /corridors`).
3. Minimum par devise : XAF/XOF 500 · EUR/USD/GBP 5 · NGN 2000 · GHS/MAD 50 · KES 500 · TZS 10000.
4. **PIN ou biométrie** obligatoire (`PinGate`) — transaction non créée sans.
5. Le transfert est créé `POST /transfers` → statut initial selon le mode.

### 2.2 Modes de livraison

| Mode | Statuts | Qui paie |
|---|---|---|
| `cash` (espèces) | BIDDING → AGENT_ASSIGNED → PROCESSING → COMPLETED | Agent PAYBID remet espèces au bénéficiaire |
| `bank` | PENDING → PROCESSING → COMPLETED | Opérations (virement) |
| `momo` | PENDING → PROCESSING → COMPLETED | Agrégateur mobile money |

### 2.3 Espèces — système d'enchères (5 tours × 10 agents × 60 s)

- Les agents **reçoivent une offre** (montant à remettre, destination) —
  le **pourcentage de frais du client n'est PAS affiché** (cap interne).
- Agent : **Accepter** · **Enchérir** (frais < cap client) · **Décliner**.
- Attribution au meilleur bid (frais le plus bas, puis réputation).
- Aucun bid après 5 tours → `AWAITING_ADJUSTMENT` :
  le client **ajuste son offre et relance** ou **annule** (remboursement).
  **Plus de remboursement automatique.**
- Agent assigné → code/QR de remise + itinéraire (OSRM) vers le bénéficiaire.

### 2.4 Retrait au bénéficiaire

- Le bénéficiaire (ou l'expéditeur pour lui) présente un **code à 10 chiffres**
  ou un **QR** à l'agent.
- Agent scanne (`POST /agent/scan/resolve`) → valide → remet les espèces
  → `COMPLETED` + notifications des deux côtés.

---

## 3. Retrait (cash-out du wallet)

`GET /wallet` → bouton Retirer → choix du moyen → **PIN obligatoire**.

| Méthode | Endpoint | Prérequis | Traitement |
|---|---|---|---|
| **Espèces** | `POST /wallet/withdraw-qr` | Solde suffisant | QR signé valide **15 min** → agent scanne → caisse débitée → wallet client débité → succès |
| **Banque** | `POST /wallet/withdraw` (method=`bank`) | IBAN + titulaire | `payout_request` PENDING → traitement manuel ops SEPA (1–2 j ouvrés) |
| **Mobile Money** | `POST /wallet/withdraw` (method=`momo`) | `MOMO_PAYOUTS_ENABLED` ou clé agrégateur | 503 "en cours d'activation" si pas d'agrégateur — sinon payout momo |
| **PayPal** | `POST /wallet/withdraw` (method=`paypal`) | `PAYPAL_*` configuré | Payout PayPal vers l'email enregistré |

### Flux espèces détaillé

```
Client: montant + PIN → withdraw-qr
        ↓ QR signé (withdraw_id, 15 min)
Agent:  scan → resolve → "Retrait wallet — montant à remettre"
        ↓ vérification caisse ≥ montant (sinon "Caisse insuffisante")
Agent:  confirme (PIN) → wallet-qr/complete
        ↓ atomique : caisse − | wallet client − | wallet agent +
        ↓ cash_withdrawal → COMPLETED
Client: poll /wallet/cash-withdrawal/{id} → écran succès
```

### Échecs gérés

- QR expiré (15 min) → statut `EXPIRED` → écran échec + "Régénérer".
- Caisse agent insuffisante → détectée **au scan** → popup "Caisse insuffisante"
  + blocage de la remise (agent doit recharger auprès du partenaire).
- `ResultModal` (succès/échec) sur les deux apps.

---

## 4. Recharge (cash-in du wallet)

`GET /wallet` → bouton Recharger → choix du moyen.

| Méthode | Endpoint | Prérequis | Traitement |
|---|---|---|---|
| **Carte (Stripe)** | `POST /wallet/recharge` (Stripe) | `STRIPE_API_KEY` | PaymentIntent → 3DS → crédit wallet atomique |
| **PayPal** | `POST /paypal/order` → `/paypal/capture` | `PAYPAL_*` | Order → approbation → capture → crédit |
| **Espèces agent** | `POST /wallet/recharge-qr` | Agent PAYBID | QR → agent encaisse espèces → wallet client crédité |
| **Mobile Money** | — | Agrégateur | ⏳ En cours d'activation |

### Flux espèces recharge

```
Client: recharge-qr → QR signé
Agent:  scan → "Dépôt wallet — montant à encaisser"
Agent:  remet les espèces → confirme
        ↓ wallet client + | float agent + | wallet agent −
Client: solde mis à jour + notification
```

---

## 5. Prérequis transverses

### Sécurité & conformité

| Prérequis | Détail |
|---|---|
| **PIN** | 6 chiffres — obligatoire sur toute action financière (créé à l'inscription) |
| **Biométrie** | Face ID / empreinte — fallback sur PIN (optionnel) |
| **KYC** | `isFullyVerified` requis pour montants — tiers par plafond (`require_kyc_for_amount`) |
| **Transaction auth** | `pin` ou `transaction_token` (biométrie) sur chaque endpoint financier |

### Moyens de paiement enregistrés

`POST /payment-methods` → comptes sauvegardés (momo, PayPal, banque) —
**réutilisés automatiquement** pour les retraits (pré-remplissage).

### Agrégateurs mobile money — variables d'activation

| Variable | Rôle |
|---|---|
| `MOMO_PAYOUTS_ENABLED` | `true` → autorise les retraits momo |
| `WAVE_API_KEY` / `OM_API_KEY` / `MOMO_AGGREGATOR_KEY` | Clés provider (toute clé présente active le canal) |

Sans clé → le backend renvoie `503 "en cours d'activation"` honnêtement
(pas de faux succès).

### Notifications

- **In-app** : `create_notification` (cloche + compteur).
- **Push** : Expo (`PUSH_EXPO_*`), payload tableau corrigé.
- **Email** : SendGrid (`SENDGRID_API_KEY`) ou SMTP fallback (`SMTP_*`).

---

## 6. Endpoints de référence

| Domaine | Endpoint | Usage |
|---|---|---|
| Transfert | `POST /transfers` | Créer |
| | `GET /transfers/{id}` | Statut / suivi |
| | `GET /corridors` | Modes par corridor |
| Wallet | `POST /wallet/recharge` | Recharger |
| | `POST /wallet/withdraw` | Retrait bank/momo/paypal |
| | `POST /wallet/withdraw-qr` | QR retrait espèces |
| | `GET /wallet/cash-withdrawal/{id}` | Poll statut retrait |
| | `POST /wallet/recharge-qr` | QR recharge espèces |
| Agent | `POST /agent/scan/resolve` | Détecter QR scanné |
| | `POST /agent/wallet-qr/complete` | Exécuter dépôt/retrait |
| | `GET /agent/float` | Solde caisse |
| | `GET /agent/auctions` | Offres enchères |
| | `POST /agent/transfers/{id}/bid` | Enchérir |
| Paiement | `POST /paypal/order` · `/paypal/capture` | PayPal |
| | `POST /payment-methods` | Enregistrer compte |

---

## 7. État à déployer

- Code pushé sur `main` — **redeploy Dokploy** requis pour activer :
  `AWAITING_ADJUSTMENT`, caisse-au-scan, `client_fee_pct` masqué, momo 503,
  push corrigé.
- APK Android : builds locaux Gradle (`APP_VARIANT=sendbid|paybid`).

*Document généré à partir du code source — sendbid-v03.*
