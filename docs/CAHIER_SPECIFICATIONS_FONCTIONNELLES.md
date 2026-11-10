# Cahier de Spécifications Fonctionnelles — SENDBID & PAYBID

> **Version** : 1.0 — Novembre 2025
> **Destinataire** : nouvelle recrue produit/tech — document d'onboarding fonctionnel
> **Repo** : `sendbid-v02` (monorepo : `backend/` FastAPI + `frontend/` Expo RN)
> **Backend prod** : `https://sendbid.51-195-109-156.sslip.io` (Dokploy / OVH)
> **Apps** : SENDBID (`com.sendbid.app`) client · PAYBID (`com.paybid.app`) agent

---

## 1. Vision produit

SENDBID est une plateforme de **transfert d'argent international** dont le modèle économique repose sur un **système d'enchères descendantes** :

- Le client SENDBID crée un transfert en fixant un **taux de frais maximum** (invisible pour les agents).
- Les agents PAYBID de la zone de destination **enchérissent à la baisse** sur le taux de frais pendant des rounds chronométrés.
- Le premier agent qui propose un taux acceptable gagne — le client paie moins, l'agent gagne une commission, SENDBID prend sa marge.

**PAYBID** est l'application des **agents** : ce sont des commerçants/agences qui détiennent une caisse d'espèces et remettent l'argent aux bénéficiaires contre commission. Un agent peut aussi déclarer ses entrées/sorties de caisse, gérer son float (avance de fonds), demander un prêt de trésorerie.

**Principe fondateur** : aucune fausse donnée, aucun faux succès. Tout écran reflète l'état réel du backend ; tout paiement passe par un vrai provider ; si un canal n'est pas configuré, l'UI le dit honnêtement.

---

## 2. Acteurs et rôles

| Rôle | App | Description |
|---|---|---|
| `client` | SENDBID | Utilisateur final : recharge, envoie, retire |
| `agent` (`agent_type="own"`) | PAYBID | **Commerce indépendant** : commerçant seul, sa caisse, rattaché directement à la plateforme/zone |
| `agent` (guichet / mobile) | PAYBID | Agent rattaché à une agence (`parent_agent_id`) : compte créé par le chef d'agence, caisse propre, ne voit que ses opérations |
| `super_agent` = chef d'agence | PAYBID + panel | Dirige une **agence** : crée les comptes de ses guichets et agents mobiles (`POST /agent/guichets`), caisse commune, monitoring temps réel de tous ses guichets |
| `controller` | PAYBID | Compte lecture seule créé par le chef d'agence : surveille tous les guichets, ne peut rien opérer (audit interne) |
| `partner_admin` | Panel web | **Partenaire commercial** : responsable d'une zone — **crée des agences** (qui créent elles-mêmes leurs agents), supervise agences+agents de sa zone, valide les KYC, voit tout l'historique de sa zone, commissions sur le volume |
| `admin` | Panel web + app admin | Opérations plateforme : transferts, utilisateurs, réconciliation |
| `super_admin` | Panel web | Propriétaire : tout accès, configuration globale |

### Hiérarchie confirmée (vision produit)

```
super_admin (plateforme)
  └── partner_admin — zone géographique
        └── super_agent — CHEF D'AGENCE (créée par le partenaire)
              ├── guichets — agents au comptoir (compte créé par le chef)
              ├── agents mobiles — terrain, rattachés à l'agence
              └── controller — lecture seule (monitoring interne)
  (en parallèle) commerces indépendants — agent_type "own", sans agence
```

**Règle de création** : le partenaire ne crée PAS d'agents directement — il crée des
**agences**, et chaque chef d'agence crée ses propres agents (guichets + mobiles).
Le guichet/agent mobile est un compte opérationnel : il enchérit et remet l'argent,
mais ne peut rien créer ni voir au-delà de son propre périmètre.

---

## 3. Architecture technique

### 3.1 Stack

| Couche | Technologie |
|---|---|
| Frontend | Expo / React Native / TypeScript / Expo Router (`frontend/app/`) |
| Backend | FastAPI + MongoDB async (`backend/`) |
| Temps réel | WebSocket `/api/ws` + polling fallback (3 s) |
| Push | Expo Push / FCM (`backend/services/push.py`) |
| KYC vidéo | Didit (hosted verification, webhook) |
| Paiements | Stripe (carte), PayPal (orders+payouts), agrégateur MoMo (CinetPay/MTN/Wave/custom) |
| SMS OTP | Twilio (`services/twilio_service.py`) |
| Email | Provider SMTP configuré côté serveur |

### 3.2 Structure du repo

```
backend/
  server.py                  # FastAPI app, routes montées, pages /pay/{tag} et /reset
  routers/
    auth/                    # login, OTP, PIN, biométrie, mot de passe, RGPD, contact_change
    transfers/               # core (CRUD), auction (enchères), receipts
    wallet/                  # core, recharge (QR), withdraw, p2p
    agent/                   # auctions, earnings, agency, guichets, wallet_qr, float
    payments.py, paypal.py, momo.py   # providers
    corridors.py             # pays + villes + capacités de remise
    kyc.py, kyc_corporate.py
    chat.py, support_chat.py, notifications.py, beneficiaries.py,
    contacts.py, sessions.py, profile.py, maps.py, misc.py, admin*.py
    web_panels/              # panels HTML : admin, agency, partner, superadmin, marketing
  services/                  # momo, payments, didit, push, fx, maps, twilio, settings
  data/countries.json        # 250 pays : code, nom, devise, capitale, villes, taux FX
frontend/
  app/                       # Expo Router — SENDBID (racine) + paybid/ (variante)
  src/components/            # PinGate, CenteredModal, ResultModal, Screen, HubScreen…
  src/                       # api, store (auth/draft), i18n (7 langues), theme, confirm, toastBus
  android/                   # projet natif (build local Gradle, APP_VARIANT=sendbid|paybid)
  eas.json                   # profils EAS : preview-sendbid / preview-paybid
```

### 3.3 Variantes applicatives

Un seul codebase frontend → 2 apps via `APP_VARIANT` (`app.config.js`, `build.gradle`) :
- `sendbid` → package `com.sendbid.app`, thème bleu `#022a6b`
- `paybid` → package `com.paybid.app`, thème bleu PAYBID
- Routes PAYBID sous `app/paybid/`, routes SENDBID à la racine. Guard d'auth oriente selon le rôle.

---

## 4. Parcours fonctionnels — SENDBID (client)

### 4.1 Onboarding & compte
1. Inscription : nom, email/mot de passe, **pays via sélecteur (250 pays, noms complets + drapeaux)**, ville filtrée par pays, téléphone avec indicatif auto.
2. OTP de vérification (email + SMS).
3. Création du **PIN 6 chiffres** ; biométrie proposée (touche empreinte intégrée au pavé PIN).
4. Attribution d'un **SBTag** (`profile_id` type `SB000123`) = identifiant de réception P2P + lien public `BACKEND/pay/{tag}`.
5. Mot de passe oublié : lien réel → page backend `/reset?token=…` (web + deep-link app).
6. Profil modifiable **sous OTP** : tout changement (nom, adresse, ville via sélecteur, pays via sélecteur) exige un code envoyé par email/SMS. Email et téléphone ont chacun une procédure OTP dédiée.

### 4.2 KYC (3 paliers)

| Tier | Nom | Plafond/mois | Requis |
|---|---|---|---|
| 0 | Basique | 200 € | Compte créé |
| 1 | Bronze | 2 000 € | Formulaire infos personnelles + n° pièce |
| 2 | Gold | 10 000 € | **Didit** : scan pièce + selfie liveness (WebView, webhook + polling) |
| 3 | Platinum | Illimité | KYC entreprise (KBIS, statuts, UBO) — `/kyc/corporate` |

L'écran Statut KYC affiche les vrais flags (email_verified, phone_verified, tier, statut).

### 4.3 Recharge du wallet — 4 canaux réels

| Canal | Endpoint | Notes |
|---|---|---|
| **Espèces** | `POST /wallet/recharge-qr` | Génère un QR montré à un agent → poll `/wallet/cash-deposit/{id}` jusqu'à `COMPLETED` |
| **Carte** | `POST /payments/checkout/session` → Stripe Checkout → poll `/payments/checkout/status/{sid}` | Débit EUR, conversion auto en devise du wallet |
| **Mobile Money** | `POST /momo/recharge` | Via agrégateur configuré (CinetPay…) : checkout_url ou push USSD ; webhook `/momo/callback` + poll statut. **Onglet masqué si non configuré** |
| **PayPal** | `POST /paypal/order` → capture | Ordre + capture réels |

Règles : montant min/max selon tier KYC ; erreur 503 explicite si provider non configuré (jamais de faux succès).

### 4.4 Transfert — flow principal `/transfer/new → /details → /recap → /success`

1. **Pays destinataire** (corridors, modes de remise dynamiques par pays : `cash`, `bank`, `momo` — momo masqué si pas d'opérateur dans le pays).
2. **Montant** — minimum par devise : XAF/XOF 500 · EUR/USD/GBP 5 · NGN 2 000 · GHS/MAD 50 · KES 500 · TZS 10 000.
3. **Bénéficiaire** : existant, nouveau, ou **scan SBTag** (pré-remplit nom/téléphone/pays/ville/email).
4. **Détails** : mode de remise (cash → ville+téléphone ; bank → banque+compte ; momo → opérateur+numéro), objet du transfert, source des fonds, **taux de frais max** (secret pour les agents).
5. **Récap** → validation **PIN/biométrie** (anti-doublon : verrou pendant le chargement).
6. **Enchères** : 5 rounds standard + 1 round premium, ~60 s chacun, **aucun round sauté** même vide. Dès qu'un agent accepte → `AGENT_ASSIGNED` → redirection auto vers le détail. Expiration/remboursement = fallback uniquement.
7. **Chronologie cash** : créé → fonds reçus/payés → confié à l'agent → retrait final. Libellés distincts expéditeur/bénéficiaire.
8. Bénéficiaire notifié à la création. Annulation possible tant qu'aucun agent n'est assigné (remboursement intégral wallet). Relance possible avec +1 % de frais suggéré.

### 4.5 Retrait — `wallet/withdraw`
- **Cash** : `POST /wallet/withdraw-qr` → QR montré à l'agent.
- **Banque / MoMo / PayPal** : `POST /wallet/withdraw` → payout provider ; **rollback du débit wallet si le provider refuse**.

### 4.6 Autres fonctions
- **P2P** : envoi direct à un SBTag (`/users/by-tag/{tag}` — rate-limited).
- **Contacts** : import, scan ; "Discuter" → **chat privé P2P** (room `peer:<profile_id>`) pour les utilisateurs SENDBID connus ; message clair sinon.
- **Chat transfert** : `/chat/[transferId]` messages + photos.
- **Bénéficiaires** : CRUD, anti-doublon au scan.
- **Notifications** : centre in-app (badge non-lus), push Expo/FCM, bip+vibration sur événements financiers.
- **Programme fidélité, parrainage, litiges, reçus PDF, transferts programmés, limites (demande d'augmentation), sessions, sécurité (MDP/PIN), RGPD (export/suppression), support FAQ + contact (vrai ticket `/support/contact`) + chat support, documents légaux (`/legal?doc=`).**

---

## 5. Parcours fonctionnels — PAYBID (agent)

### 5.1 Accès
- Login agent dédié, rôles `agent`/`super_agent`/agence.
- Même mécanismes : PIN, biométrie au pavé, mot de passe oublié partagé.

### 5.2 Enchères (écran "Offres en direct")
- Réception **WebSocket** : `auction_invite`, `new_bid`, `round_started`, `agent_assigned`, `auction_closed`, `auction_expired` + polling.
- La modale d'offre affiche : bénéficiaire (avatar, ville, pays), **montant à remettre**, meilleure offre live, badge round `Rn/6`. **Le plafond de frais client n'apparaît JAMAIS** — l'agent enchérit à l'aveugle ; rejet générique si dépassement.
- Actions : **Enchérir** (taux saisi + ETA) · **Accepter** (au taux plafond) · **Décliner**. PIN requis → bip/vibration. La modale se ferme seule si l'offre est prise/expirée.
- L'offre la plus basse gagne ; assignation immédiate à l'acceptation du plafond.

### 5.3 Caisse ("Espèces")
- Solde caisse commun, KPIs du jour (entrées/sorties/net), historique des mouvements.
- **Déclarer une entrée/sortie** avec justificatif — crédits/débits tracés, mouvements liés aux transferts remis.
- Scan QR : **recharge client** (scan QR de recharge) et **retrait client** (scan QR de retrait, vérification code à 10 chiffres + identité).
- Guichets (agence) : attribution de caisse par guichet/agent.

### 5.4 Autres
- **Gains** : commissions par transfert, total période.
- **Transferts** : historique des remises effectuées.
- **Float** : avance de fonds plateforme (demande, remboursement).
- **Prêt de trésorerie** : demande d'avance.
- **Compte/Gestion** : profil agent, mouvements détaillés.

### 5.5 Guichet d'agence sur PC — panel `/web/agent` (opérationnel)

Les guichetiers travaillent sur ordinateur, pas sur mobile. Le panel web agent
expose **toutes** les actions métier (mêmes fonctions backend que l'app) :

| Page | Actions |
|---|---|
| `/web/agent/auctions` | Enchérir (taux % + ETA), Accepter, Décliner — plafond client jamais affiché |
| `/web/agent/remise/{id}` | Remise en 2 étapes : code → identité bénéficiaire affichée → confirmation (débit caisse + COMPLETED atomique) |
| `/web/agent/operations` | **Comptoir** : soldes caisse, scan unifié de code client, encaissement cash-in (ID client + montant + PIN), décaissement cash-out (code + PIN) |
| `/web/agent/transfers` | Historique + bouton « Remettre » sur les transferts actifs |
| `/web/agent/float`, `/earnings` | Soldes par devise, détail des commissions |

**3 méthodes de saisie du code client** : webcam PC (html5-qrcode, résolution
auto), douchette USB (mode clavier, champ en focus), saisie manuelle.

**Flux de création** : le chef d'agence (`super_agent`) crée le compte du
guichetier via `POST /agent/guichets` → le guichetier se connecte au panel
`/web/agent` avec ses identifiants → il ne voit et n'opère que SON périmètre
(isolation par `agent_id`). Le chef conserve la vue consolidée
(`/agent/agency/monitor`, panel `/web/agency`).

Sécurité : session cookie + CSRF middleware, PIN agent requis sur cash-in/out,
caisse atomique avec rollback, aucune fuite du plafond de frais client.

---

## 6. Règles métier clés

1. **Anti-doublon** : verrou UI pendant PIN/réseau, idempotence backend sur transferts/retraits/recharges.
2. **Frais cachés** : le taux client n'est jamais exposé aux agents (ni label, ni erreur, ni valeur par défaut) — validation backend silencieuse.
3. **Statuts véridiques** : aucun statut affiché sans réalité backend ; `AGENT_ASSIGNED` reconnu (pas seulement `ASSIGNED`).
4. **Échecs honnêtes** : provider non configuré → message d'activation explicite (503) ; rejet payout → rollback wallet ; jamais de débit pour opération impossible.
5. **Statuts transfert** : `DRAFT → PENDING_PAYMENT → BIDDING → AGENT_ASSIGNED → PROCESSING_BANK|PROCESSING_MOMO|READY_FOR_PICKUP → COMPLETED` ; fins : `CANCELLED_USER, EXPIRED, FAILED, DISPUTED` ; `VIP_DELIVERY` pour remise VIP.
6. **Codes** : code de retrait 10 chiffres serveur, QR signé (HMAC) usage unique.
7. **Corridors** : 250 pays par défaut émetteurs ET récepteurs ; désactivation ops par pays (`is_receiver`/`is_sender`), `disabled_modes`, `momo` uniquement si opérateur dans le pays.
8. **Pagination** : transactions wallet paginées (`page/limit`, "Charger plus").

---

## 7. Notifications

| Type | Mécanisme |
|---|---|
| In-app | `create_notification` → centre `/notifications` + badge |
| Feedback | `paymentFeedback`/`scanFeedback` = bip + vibration (encaissement, assignation…) |
| Push | `services/push.py` → Expo/FCM (nécessite APK natif + backend déployé) |
| WS | `/api/ws` : statuts transfert, enchères — polling fallback 3 s |

---

## 8. Panels web back-office (`/api/web/*`)

| Panel | Rôle | Contenu |
|---|---|---|
| `superadmin` | super_admin | Config globale, pays/corridors, commissions, règlements |
| `admin` | admin | Users, agents, transferts, réconciliation, KYC |
| `agency` | agence | Guichets, agents, caisse, mouvements |
| `partner` | partner_admin | Vue zone : agents, transferts, KYC à valider, commissions |
| `agent` | agent/guichet | **Opérationnel** : enchères, remise, scan QR webcam, caisse (cf. §5.5) |
| `marketing` | public | Landing pages produit |

+ Endpoints publics utiles : `GET /api/corridors`, `GET /api/countries/sending`, `GET /api/support/faq`, `GET /api/pay/{tag}` (page HTML), `GET /api/reset` (page reset MDP).

---

## 9. Sécurité

- PIN 6 chiffres (hashé) + **biométrie** (LocalAuthentication, touche intégrée au pavé — visible seulement si hardware+enrôlée+token).
- **OTP systématique** : profil modifié, email changé, téléphone changé, reset MDP, inscription.
- Sessions listables/révocables (`/sessions`), JWT.
- QR HMAC signés, codes serveur, rate-limit sur endpoints sensibles (`/users/by-tag`).
- RGPD : export 48 h, suppression 7 jours — irréversibles avec confirmation.

---

## 10. Configuration & déploiement

### Variables backend (Dokploy) — production
```env
# Stripe
STRIPE_API_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_CONNECT_ACCOUNT_TYPE=express,
STRIPE_CONNECT_DEFAULT_COUNTRY, STRIPE_CONNECT_REFRESH_URL, STRIPE_CONNECT_RETURN_URL
# PayPal
PAYPAL_CLIENT_ID, PAYPAL_SECRET, PAYPAL_MODE=live  (+ Payouts activé côté PayPal)
# Agrégateur Mobile Money
MOMO_PROVIDER=cinetpay|mtn|wave|custom
MOMO_AGGREGATOR_KEY, MOMO_AGGREGATOR_SECRET, MOMO_PROVIDER_URL?,
MOMO_CALLBACK_URL=https://.../api/momo/callback
MOMO_COLLECT_ENABLED=true, MOMO_PAYOUTS_ENABLED=true
# Didit KYC, Twilio SMS, SMTP email
# MONGO_URL, DB_NAME, JWT_SECRET, QR_HMAC_SECRET, CSRF_SECRET, PUBLIC_BACKEND_URL
```

### Build APK (local — EAS quota gratuit épuisé)
```bash
cd frontend/android
# local.properties : sdk.dir=C:/Users/.../Android/Sdk   (slashes, pas backslashes !)
APP_VARIANT=sendbid ./gradlew assembleRelease    # → SENDBID.apk
APP_VARIANT=paybid ./gradlew assembleRelease     # → PAYBID.apk
# sortie : app/build/outputs/apk/release/app-release.apk (~119 Mo)
```
`EXPO_PUBLIC_BACKEND_URL` doit pointer le backend prod avant bundling.

---

## 11. État du projet (au 09/11/2025)

**Code** : fonctionnalités complètes implémentées — paiements réels, enchères live WS, KYC Didit, chat P2P, sélecteurs pays/ville, safe-area Android, confirmations unifiées, zéro `Alert.alert`, zéro fausse donnée.

**Reste opérationnel (non-code)** :
1. **Redeploy Dokploy** — le serveur en ligne date d'avant les derniers commits (`/pay`, `/reset`, `/momo/*` → 404 actuellement).
2. **Clés production** dans Dokploy : Stripe live (`sk_live_` ou `rk_` avec droits Checkout — la clé collée dans un chat doit être **rotée**), PayPal live + Payouts activé, agrégateur momo (compte CinetPay à ouvrir si absent).
3. **Rebuild + install** des 2 APK (derniers builds locaux datés 09/11 ~19h40, avant les derniers commits).
4. Webhooks à déclarer chez les providers (Stripe, momo callback).

---

## 12. Glossaire

- **SBTag/PBTag** : identifiant public (`profile_id`) pour recevoir des fonds / pré-remplir un bénéficiaire.
- **Corridor** : pays de destination avec ses capacités (modes de remise, devise, villes, taux FX).
- **Enchère descendante** : agents qui baissent le taux de frais pour gagner la remise.
- **Float** : avance de trésorerie plateforme à un agent.
- **Didit** : provider SaaS de vérification d'identité (document + liveness).
- **Agrégateur momo** : intermédiaire unique (ex. CinetPay) routant collecte+payout vers tous les opérateurs (Orange, MTN, Moov, Wave).
