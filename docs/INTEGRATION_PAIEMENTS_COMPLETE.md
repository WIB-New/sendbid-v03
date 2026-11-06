# SENDBID & PAYBID — Guide complet d'intégration des paiements

**Version 2.0 — Document opérationnel** pour l'équipe technique et le management.
Décrit chaque flux, chaque moyen de paiement, comment l'intégrer, les prérequis
dans l'ordre, et ce qui manque pour rendre chaque canal fonctionnel.

---

## TABLE DES MATIÈRES

1. Vue d'ensemble de l'écosystème
2. Prérequis communs (à faire EN PREMIER)
3. FLUX 1 — Recharge du wallet (cash-in)
4. FLUX 2 — Transfert d'argent
5. FLUX 3 — Retrait du wallet (cash-out)
6. Détail par moyen de paiement (intégration par provider)
7. Matrice d'état — ce qui marche / ce qui manque
8. Plan d'activation par canal
9. Annexe — variables d'environnement & endpoints

---

## 1. VUE D'ENSEMBLE

### 1.1 Acteurs

| Acteur | Rôle | Application |
|---|---|---|
| **Client (expéditeur/bénéficiaire)** | Envoie de l'argent, recharge, retire | SENDBID |
| **Agent (guichet/merchant)** | Encaisse/remet espèces, gère caisse | PAYBID |
| **Partenaire (siège)** | Supervise agents, gère caisses | Panel web `/web/` |
| **Opérations** | Traite payouts banque, KYC | Panel admin |
| **Plateforme** | Matching enchères, ledger, notifications | Backend FastAPI |

### 1.2 Portefeuille (wallet) — le cœur

Chaque utilisateur a un **wallet** par devise :

```json
{
  "id": "wlt_...",
  "user_id": "usr_...",
  "currency": "XAF",
  "balance": 12500.00
}
```

Tous les mouvements sont enregistrés dans `wallet_tx` (historique) et,
pour les agents, dans `agent_float` (caisse espèces) + `float_movements`.

### 1.3 Moyens de paiement — statut réel

| Canal | Cash-IN (recharge) | Cash-OUT (retrait) | Transfert | État |
|---|---|---|---|---|
| Carte bancaire (Stripe) | ✅ Oui | ❌ | ❌ | Opérationnel |
| PayPal | ✅ Oui | ✅ Oui | ❌ | Opérationnel |
| Banque (SEPA) | ❌ | ✅ Oui | ✅ (delivery) | Payout manuel ops |
| Mobile Money | ⏳ Agrégateur requis | ⏳ Agrégateur requis | ✅ (delivery via agent) | **À intégrer** |
| Espèces chez agent | ✅ Oui | ✅ Oui | ✅ (cash) | Opérationnel |

> **Règle d'or** : jamais de faux succès. Un canal non configuré renvoie
> une erreur explicite (`503 en cours d'activation`), jamais un "succès" vide.

---

## 2. PRÉREQUIS COMMUNS — À FAIRE EN PREMIER

Toute opération financière exige, dans l'ordre :

### 2.1 Authentification utilisateur

```
Inscription → POST /auth/register
           → vérification email/téléphone (Twilio/SendGrid ou SMTP)
           → création du code PIN (6 chiffres) POST /auth/set-pin
           → JWT login → POST /auth/login → token stocké (SecureStore)
```

| Étape | Endpoint | Bloquant ? |
|---|---|---|
| Inscription | `POST /auth/register` | Oui |
| Vérification | OTP par email/SMS | Oui |
| PIN | `POST /auth/set-pin` | **Oui — aucune opération sans PIN** |
| Login | `POST /auth/login` | Oui |

### 2.2 KYC — vérification d'identité

- Provider : **Didit** (`DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID`).
- Statuts : `NOT_STARTED` → `PENDING` → `VERIFIED` / `REJECTED`.
- `isFullyVerified(user)` est exigé pour :
  - retraits (tous canaux),
  - transferts au-dessus d'un plafond (`require_kyc_for_amount`),
  - opérations agent.

> **Prérequis obligatoire** : sans KYC vérifié, le client peut naviguer mais
> **ne peut pas** exécuter d'opération financière réelle.

### 2.3 Authentification de transaction

Chaque endpoint financier exige **soit** :

- `pin` : le code PIN en clair (vérifié bcrypt côté serveur), **soit**
- `transaction_token` : jeton courte durée délivré après biométrie.

Helper backend : `require_transaction_auth(user_id, pin, transaction_token)`.

### 2.4 Configuration minimale backend (`.env`)

```env
# === Base ===
MONGO_URI=mongodb://...
JWT_SECRET=...

# === KYC (Didit) ===
DIDIT_API_KEY=...
DIDIT_WORKFLOW_ID=...

# === Paiements ===
STRIPE_API_KEY=sk_live_...          # ou sk_test_
PAYPAL_CLIENT_ID=...
PAYPAL_SECRET=...
PAYPAL_MODE=sandbox                 # ou live

# === Mobile money (agrégateur) ===
MOMO_PAYOUTS_ENABLED=true           # active le canal
WAVE_API_KEY=...                    # ou OM_API_KEY / MOMO_AGGREGATOR_KEY

# === FX ===
FXP_API_URL=https://...
FXP_API_KEY=...

# === Notifications ===
SENDGRID_API_KEY=...                # ou SMTP_*
TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...

# === Maps (optionnel) ===
GOOGLE_MAPS_API_KEY=...             # sinon OSRM/OSM gratuit
```

### 2.5 Caisse agent (float)

Pour qu'un agent PAYBID puisse remettre des espèces :

1. Le partenaire crédite la caisse : `POST /agent-float/topup`.
2. Agent a `agent_float.balance ≥ montant` — vérifié **au scan**.
3. Si insuffisant → l'agent voit "Caisse insuffisante" et doit recharger
   (déclaration `POST /agent/float/declare` ou versement partenaire).

---

## 3. FLUX 1 — RECHARGE DU WALLET (cash-in)

### 3.1 Récapitulatif des canaux

| Canal | Comment | Prérequis | Quand actif |
|---|---|---|---|
| **Carte (Stripe)** | Checkout Session + 3DS | `STRIPE_API_KEY` | ✅ Maintenant |
| **PayPal** | Order → WebView → Capture | `PAYPAL_*` | ✅ Maintenant |
| **Espèces agent** | QR scanné par PAYBID | Réseau agents | ✅ Maintenant |
| **Mobile Money** | Debit momo via agrégateur | `MOMO_AGGREGATOR_KEY` | ⏳ À intégrer |

### 3.2 Recharge par CARTE (Stripe)

```
Client appuie "Recharger" → montant + devise
      │
      ▼
POST /payments/checkout/session
   {amount, currency} + pin/transaction_token
      │
      ▼
Backend : crée Stripe Checkout Session
   → retourne {session_id, checkout_url}
      │
      ▼
App ouvre checkout_url (WebView/navigateur)
   → le client paie (3DS automatique)
      │
      ▼
Redirect retour → app poll
GET /payments/checkout/status/{session_id}
      │
      ▼
Backend vérifie statut Stripe
   paid → crédit wallet atomique + wallet_tx + notif
   pending/failed → échec honnête à l'écran
```

| Endpoint | Rôle |
|---|---|
| `POST /payments/checkout/session` | Créer session |
| `GET /payments/checkout/status/{id}` | Vérifier paiement |
| `POST /payments/checkout/webhook` | Callback Stripe (recommandé en prod) |

**Prérequis** : compte Stripe, `STRIPE_API_KEY` (test puis live),
endpoint webhook configuré (`/payments/checkout/webhook`).

### 3.3 Recharge par PAYPAL

```
Client "Recharger" → PayPal → montant
      │
      ▼
POST /paypal/order {amount, pin}
      │
      ▼
Backend → POST PayPal /v2/checkout/orders (OAuth2 token)
   → {order_id, approve_url}
      │
      ▼
App ouvre approve_url (WebView)
   → client approuve → PayPal redirige return_url
      │
      ▼
App détecte retour → POST /paypal/capture {order_id, pin}
      │
      ▼
Backend → POST /v2/checkout/orders/{id}/capture
   → PAID → crédit wallet + wallet_tx + notif
```

| Endpoint | Rôle |
|---|---|
| `POST /paypal/order` | Créer order |
| `POST /paypal/capture` | Capturer après approbation |

**Prérequis** : `PAYPAL_CLIENT_ID` + `PAYPAL_SECRET` + `PAYPAL_MODE=sandbox|live`.

### 3.4 Recharge en ESPÈCES (chez un agent)

```
Client "Recharger" → Espèces → montant + PIN
      │
      ▼
POST /wallet/recharge-qr → QR signé (deposit_id, 15 min)
      │
      ▼
Agent PAYBID scanne le QR
POST /agent/scan/resolve → kind=recharge + montant à encaisser
      │
      ▼
Agent remet les espèces → POST /agent/wallet-qr/complete
      │
      ▼
Atomique : wallet client + | float agent + | wallet agent −
           deposit → COMPLETED | notif client
```

**Prérequis** : réseau d'agents PAYBID actifs + client à proximité.

### 3.5 Recharge MOBILE MONEY — à intégrer

**Ce qui manque** : aucun agrégateur momo n'est encore branché.
Voir §6.5 pour le plan d'intégration complet.

---

## 4. FLUX 2 — TRANSFERT D'ARGENT

### 4.1 Parcours client

```
/transfers/new     → montant, devise, pays, bénéficiaire, mode
/transfers/recap   → récap + frais + taux FX
   PIN/biométrie
/transfers/success → statut selon mode
```

| Champ | Règle |
|---|---|
| Montant min | XAF/XOF 500 · EUR/USD/GBP 5 · NGN 2000 · GHS/MAD 50 · KES 500 · TZS 10000 |
| Bénéficiaire | existant ou nouveau (nom, pays, contact) |
| Mode livraison | `cash` · `bank` · `momo` — par corridor (`GET /corridors`) |
| PIN | obligatoire — `returnPinToCaller` |

### 4.2 Modes de livraison

#### 4.2.1 CASH — retrait chez un agent (enchères)

```
Transfert créé → statut BIDDING
      │
      ▼
5 tours × 10 agents × 60 s
   agents reçoivent l'offre (montant + destination)
   → Accepter / Enchérir (frais < cap client) / Décliner
   client_fee_pct JAMAIS visible par l'agent
      │
      ▼
Un agent accepte → AGENT_ASSIGNED → PROCESSING
      │
      ▼
Bénéficiaire présente code/QR → agent scanne
→ remet espèces → COMPLETED
```

| Statut | Signification |
|---|---|
| `BIDDING` | Enchères en cours |
| `AGENT_ASSIGNED` | Agent trouvé |
| `PROCESSING` | Remise en cours |
| `COMPLETED` | Espèces remis |
| `AWAITING_ADJUSTMENT` | Aucun agent → client ajuste/annule |
| `EXPIRED` / `FAILED` | Clos |

**Si aucun agent** → `AWAITING_ADJUSTMENT` : le client peut
**augmenter les frais et relancer** ou **annuler** (remboursé).
**Plus de remboursement automatique.**

#### 4.2.2 BANK — virement vers compte bancaire

```
Transfert créé → PENDING → PROCESSING
   payout_request pour ops → virement SEPA (1-2 j)
   → COMPLETED
```

Prérequis : IBAN + titulaire du bénéficiaire.

#### 4.2.3 MOMO — vers mobile money du bénéficiaire

```
Transfert créé → PENDING
   payout via agrégateur momo
   → COMPLETED quand provider confirme
```

Prérequis : **agrégateur momo intégré** (voir §6.5).

### 4.3 VIP delivery

`vip_delivery` / `vip_express` : remise express ou à domicile —
itinéraire agent (OSRM) + priorité dans les enchères.

---

## 5. FLUX 3 — RETRAIT DU WALLET (cash-out)

### 5.1 Récapitulatif

| Méthode | Endpoint | Prérequis | État |
|---|---|---|---|
| Espèces | `POST /wallet/withdraw-qr` | Solde + PIN | ✅ |
| Banque | `POST /wallet/withdraw` (bank) | IBAN + titulaire | ✅ (manuel ops) |
| Mobile Money | `POST /wallet/withdraw` (momo) | `MOMO_PAYOUTS_ENABLED` + agrégateur | ⏳ |
| PayPal | `POST /wallet/withdraw` (paypal) | `PAYPAL_*` | ✅ |

### 5.2 Retrait en ESPÈCES — le flux complet

```
Client : montant + PIN → POST /wallet/withdraw-qr
         → QR signé {withdraw_id, amount, currency, exp:15min}
         → page affiche QR + polling /wallet/cash-withdrawal/{id}
            │
            ▼
Agent PAYBID : "Scanner client" → onBarcodeScanned
         POST /agent/scan/resolve {code}
         → kind=withdraw + montant à remettre (sa devise)
         → contrôle caisse DÈS LE SCAN
            │
            ├─ caisse < montant → "Caisse insuffisante" (popup)
            │   + blocage + "Gérer ma caisse"
            │
            └─ caisse ok → "Remettre les espèces" (PIN agent)
                │
                ▼
         POST /agent/wallet-qr/complete {qr_token}
         → atomique : float − | wallet client − | wallet agent +
         → cash_withdrawal → COMPLETED
         → notif client + agent
            │
            ▼
Client : poll voit COMPLETED
         → ResultModal succès "Espèces remises"
         → refreshMe → solde mis à jour
```

| Échec | Gestion |
|---|---|
| QR expiré (15 min) | Statut `EXPIRED` → écran échec + "Régénérer" |
| Caisse vide | Détecté au scan → popup agent, remise bloquée |
| Token réutilisé | `409 déjà utilisé` (anti-rejeu) |

### 5.3 Retrait BANQUE

```
Client : IBAN + titulaire + montant + PIN
→ POST /wallet/withdraw {method:bank, details:{iban,holder}}
→ débit wallet atomique
→ payout_request {status:PENDING}
→ ops valide → virement SEPA → status → COMPLETED
→ notif client
```

Frais : 1 € SEPA (converti devise wallet). Délai 1–2 j ouvrés.

### 5.4 Retrait MOBILE MONEY

```
Client : compte momo enregistré + montant + PIN
→ POST /wallet/withdraw {method:momo, details:{operator,phone}}
→ SI MOMO_PAYOUTS_ENABLED false → 503 en cours d'activation
→ SINON → payout agrégateur → statut PROCESSING → COMPLETED
```

### 5.5 Retrait PAYPAL

```
Client : email PayPal + montant + PIN
→ POST /wallet/withdraw {method:paypal, details:{email}}
→ PayPal Payouts API → PROCESSING → COMPLETED
```

---

## 6. DÉTAIL PAR PROVIDER — GUIDE D'INTÉGRATION

### 6.1 Stripe (cartes)

**Ce qui existe** : Checkout Session + poll statut.
**Ce qui manque** : webhook de confirmation serveur-à-serveur.

| Action | Détail |
|---|---|
| Compte | stripe.com → clés API |
| Env | `STRIPE_API_KEY=sk_live_...` |
| Webhook | Ajouter `POST /payments/checkout/webhook` (signature `Stripe-Signature`) pour confirmer sans poll |
| Recommandé | Webhook + `checkout.status` déjà pollé — le webhook rend la confirmation fiable à 100% |

### 6.2 PayPal

**Complet** : order → capture → crédit.

| Action | Détail |
|---|---|
| Compte | developer.paypal.com → REST app |
| Env | `PAYPAL_CLIENT_ID`, `PAYPAL_SECRET`, `PAYPAL_MODE` |
| Sandbox→Live | Basculer `PAYPAL_MODE=live` + clés live |
| Payouts (retrait) | PayPal Payouts API — activer dans le compte PayPal |

### 6.3 Banque (SEPA)

**Manuel ops** : payout_request → virement traité par l'équipe.

| Action | Détail |
|---|---|
| Automatiser | Intégrer un provider SEPA (ex : MANGOPAY, Lemonway) pour les virements auto |
| Actuellement | Fonctionnel mais **manuel** — ops valide chaque virement |

### 6.4 Espèces agent

**Complet** — réseau PAYBID + QR signés + float atomique.

| Action | Détail |
|---|---|
| Agents | Recruter/activer agents PAYBID réels (jamais d'agent fictif affiché) |
| Caisse | Partenaire approvisionne `agent_float` |
| Zones | Corridors (`GET /corridors`) définissent zones éligibles |

### 6.5 MOBILE MONEY — LE GROS CHANTIER

#### État actuel

- Frontend : UI momo complète (opérateurs, numéros, chips).
- Backend : endpoints `method:"momo"` existent mais **retournent 503**
  sans agrégateur (`MOMO_PAYOUTS_ENABLED` + clé).

#### Ce qu'il faut faire

**Étape 1 — Choisir un agrégateur** :

| Agrégateur | Couvre | API |
|---|---|---|
| **Wave** | SN, CI, UG, ML | Wave Payouts API |
| **Orange Money** | SN, CI, ML, CM, BF… | OM Web Payment |
| **MTN MoMo** | CI, GH, UG, CM, ZM… | MoMo Collection/Disbursement |
| **CinetPay** | Multi-pays, agrégateur local | Payout API |
| **PayDunya, Djamo, TouchPay…** | UEMOA/CEMAC | APIs diverses |

**Étape 2 — Implémenter le provider** :

Créer `backend/services/momo.py` :

```python
async def momo_payout(operator: str, phone: str,
                      amount: float, currency: str) -> dict:
    """Envoie un payout momo via l'agrégateur choisi."""
    # 1. Construire la requête selon la spec agrégateur
    # 2. POST vers son endpoint
    # 3. Retourner {ok, provider_ref, status}
```

Brancher dans `routers/wallet/withdraw.py` après le débit :

```python
if payload.method == "momo":
    from services import momo
    res = await momo.momo_payout(
        operator=details["operator"], phone=details["phone"],
        amount=payload.amount, currency=ccy)
    if not res.get("ok"):
        # rollback débit + erreur honnête
        raise HTTPException(502, "Payout momo refusé par le provider")
```

**Étape 3 — Activer** :

```env
MOMO_PAYOUTS_ENABLED=true
MOMO_AGGREGATOR_KEY=sk_...
```

**Étape 4 — Cash-IN momo** (recharge) : même provider,
endpoint `POST /wallet/recharge` avec `method:"momo"`.

**Prérequis côté agrégateur** : contrat + clés API + webhook de callback.

---

## 7. MATRICE D'ÉTAT — CE QUI MARCHE / CE QUI MANQUE

| Canal | Recharge | Retrait | Transfert | Bloquant restant |
|---|---|---|---|---|
| **Stripe** | ✅ | — | — | Webhook recommandé (prod) |
| **PayPal** | ✅ | ✅ | — | Basculer `PAYPAL_MODE=live` |
| **Banque SEPA** | — | ✅ | ✅ | Payout manuel → automatiser (provider) |
| **Mobile Money** | ⏳ | ⏳ | ✅ agent | **Agrégateur + `momo.py` + clés** |
| **Espèces** | ✅ | ✅ | ✅ | Agents réels à déployer |

---

## 8. PLAN D'ACTIVATION — DANS L'ORDRE

```
1. Backend .env      → toutes les clés providers renseignées
2. Stripe live       → sk_live + webhook
3. PayPal live       → mode=live + clés live + Payouts activé
4. Mobile money      → signer agrégateur → services/momo.py → MOMO_PAYOUTS_ENABLED=true
5. Réseau agents     → agents PAYBID actifs + caisses approvisionnées
6. Banque            → provider SEPA auto (ou ops manuel en attendant)
7. Corridors         → configurer zones/devises par corridor
8. Redeploy          → Dokploy → vérifier chaque canal
9. Tests E2E         → chaque flux en conditions réelles
```

---

## 9. ANNEXE — RÉFÉRENCE RAPIDE

### Endpoints par canal

| Canal | Créer | Confirmer | Statut |
|---|---|---|---|
| Stripe | `POST /payments/checkout/session` | — | `GET /payments/checkout/status/{id}` |
| PayPal | `POST /paypal/order` | `POST /paypal/capture` | — |
| Bank | `POST /wallet/withdraw` | — | `GET /wallet/transactions` |
| Momo | `POST /wallet/withdraw` | — | — |
| Espèces | `POST /wallet/withdraw-qr` | `POST /agent/wallet-qr/complete` | `GET /wallet/cash-withdrawal/{id}` |
| Recharge espèces | `POST /wallet/recharge-qr` | `POST /agent/wallet-qr/complete` | — |

### Collections MongoDB

| Collection | Contenu |
|---|---|
| `wallets` | Soldes par utilisateur |
| `wallet_tx` | Historique mouvements |
| `transfers` | Transferts |
| `cash_withdrawals` | Retraits espèces PENDING→COMPLETED |
| `cash_deposits` | Dépôts espèces |
| `payout_requests` | Payouts bank/momo |
| `agent_float` | Caisses agents |
| `float_movements` | Mouvements caisse |
| `used_qr_tokens` | Anti-rejeu QR |
| `bids` / `counter_bids` | Enchères |
| `paypal_orders` | Orders PayPal pending |

---

*Document généré à partir du code source sendbid-v03 — version 2.0.*
*Pour activer un canal : configurer les clés → implémenter le provider si requis → redeploy → tester E2E.*
