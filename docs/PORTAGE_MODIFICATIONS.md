# 📦 PORTAGE — Toutes les modifications appliquées (version avancée)

**Objet** : document à remettre à l'agent IA de ton boss pour mettre à jour sa version SENDBID/PAYBID en retard.
**Base** : ce dépôt `sendbid-v02` à jour au commit `1f303f00` — toutes les corrections et fonctionnalités ci-dessous sont incluses.
**Méthode de portage** : l'agent doit appliquer chaque bloc (fichier + changement + règle) sur la version du boss, dans l'ordre, en respectant les conventions du projet.

---

## 1. SÉCURITÉ & AUTHENTIFICATION

### 1.1 PIN oublié — OTP email (remplace le logout forcé)
- **Backend** `routers/auth/pin.py` : 3 endpoints
  - `POST /auth/pin/forgot-send` → code 6 chiffres envoyé à l'email enregistré (hashé en base, expiré 10 min, max 5 essais, email masqué renvoyé)
  - `POST /auth/pin/forgot-verify` → échange le code contre un jeton de reset usage unique (10 min)
  - `POST /auth/pin/reset` → nouveau PIN + notification de sécurité au titulaire + jeton consommé
- **Frontend** `src/components/PinRecovery.tsx` *(nouveau)* : modale 3 étapes (envoi email → saisie code → nouveau PIN + confirmation, bouton « Renvoyer le code »)
- **Frontend** `src/components/AppLockGate.tsx` : `onCancel` n'appelle **plus** `logout()` — il ouvre `PinRecovery` ; prop `cancelLabel="Code PIN oublié ?"`
- **Frontend** `src/components/PinGate.tsx` : prop `cancelLabel` optionnelle (défaut « Annuler ») ; **`useSafeAreaInsets` → `paddingBottom += insets.bottom`** pour que le bouton ne soit pas masqué par la barre de navigation Android

### 1.2 Biométrie partout
- `PinGate` : `allowBiometric = true` par défaut — empreinte/Face ID proposé à chaque demande de PIN (login, verrouillage, transfert, P2P, retrait, enchère, caisse, scan agent)
- Backend : la biométrie produit un `transaction_token` accepté par `require_transaction_auth` sur tous les endpoints sensibles
- `routers/auth/pin.py` `/biometric-verify` : token signé vérifié (`biometric_enabled` + `biometric_token` en base)

### 1.3 Durcissements auth
- `routers/auth/pin.py` `change_pin` : récupère le `pin_hash` depuis Mongo (retiré par `get_current_user`) — route morte réparée
- `routers/auth/password.py` `change_password` : idem
- Rate limiting (`core/rate_limit.py`) sur login, OTP verify/resend, forgot/reset, agent signup (10/min)
- OTP masqués dans les logs (`routers/auth/otp.py`) ; codes de retrait en `secrets` crypto (`core/security.py`)
- `/validate-code` restreint aux agents, PII masquées (`routers/agent/transfers.py`)
- `list_bids` : check propriété du transfert (`routers/transfers/bids.py`)
- `/complete-mock` désactivé en prod (`IS_PROD`)
- KYC : `session_id` validé (non vide, ≤128) `routers/kyc.py`
- Email OTP : raise 503 si envoi échoue `routers/auth/otp.py`
- HTML échappé dans les templates transfer (`routers/transfers/core.py`)
- `session_id` vérifié, XSS bloqué

### 1.4 Vérification compte obligatoire
- `require_verified_user` (`core/deps.py`) sur wallet/P2P/transferts — email+téléphone vérifiés avant opérations financières
- `require_kyc_for_amount` (`core/deps.py`) : plafonds par tier KYC (norme AML) sur transferts
- `require_transaction_auth` : PIN 6 chiffres OU transaction_token biométrique — 5 essais → 15 min blocage

---

## 2. COMPTABILITÉ & ARGENT (critique)

### 2.1 Double écriture caisse agent — `routers/agent/wallet_qr.py`
Règle : **aucune création/destruction d'e-money**. Chaque opération = 3 écritures :

| Opération | Wallet client | Caisse agent (physique) | Wallet agent (e-money) |
|---|---|---|---|
| **Recharge** client donne cash | **+X** | **+X** (devise locale) | **−X** (vend son e-money) |
| **Retrait** agent remet cash | **−X** | **−X** (devise locale, convertie) | **+X** (rachète l'e-money) |

- Débit wallet agent **atomique** (`find_one_and_update` filtré `balance >= amount`) **avant** le crédit client, avec rollback si échec
- Conversion FX (`services/fx.py`) quand devise client ≠ devise agent — la caisse est débitée dans **sa devise locale** (fini le bug « caisse insuffisante » EUR/XAF)
- Motif enrichi : **nom du client** (pas juste le profile_id) + `counterparty` dans les mouvements
- Prévisualisation scan agent : montant espèces en devise locale (`cash_amount`) + montant wallet client séparés

### 2.2 Atomique partout
- `transfers/complete.py` : débit escrow `find_one_and_update` conditionnel → fini double paiement par race
- `cashout` réservé à l'agent **assigné** (fini vol de commission)
- `transfers/confirm` : draft consommé **avant** débit + rollback si insert échoue + montants revérifiés serveur
- Webhook **Stripe signé** + conversion FX dans le webhook
- P2P (`routers/wallet/p2p.py`) : débit conditionnel + rollback crédit destinataire

### 2.3 Escrow → Enchère → Refund
```
Transfert confirmé → transfer_escrow (−montant) [fonds bloqués]
  ├─ Agent remet → COMPLETED → release à l'agent
  ├─ ≥ 200 EUR, aucun agent → EXPIRED → refund auto (+montant)
  └─ < 200 EUR, aucun agent → ABSORBED (plateforme prend en charge)
```
- `EXPIRED` → remboursement automatique client (`transfers/complete.py`)
- `retry-auction` : **re-bloque les fonds atomiquement** + vérif solde avant relance (fini le trou de l'ancienne version qui relançait sans re-débiter)
- Refund lié au transfert (`transfer_id` + `ref_transfer_id`) pour la timeline du reçu

### 2.4 FX — microservice = seule source de vérité
- `services/fx.py` → `api-forexplatform.sendbid.app` (cross_rate/convert, cache 60s, pivot EUR fallback)
- Utilisé par : transferts, P2P, retraits, Stripe webhook, gains agents, enchères multi-devises, cash ops
- **Jamais** de taux statique en frontend
- Endpoint `GET /transfers/fx-rate` renvoie `rate` + `fx_margin_percent` du corridor
- Frontend : conversion **synchrone** à la frappe (plus de `useEffect` bidirectionnel lent) ; arrondi par devise (`fmtAmount` : 2 décimales EUR, 0 XAF) ; taux adaptatif (`fmtRate` : 0.0015 + inverse « 1 EUR = 655,96 XAF »)

---

## 3. LIBELLÉS & I18N

### 3.1 Libellés FR unifiés — `frontend/src/txLabels.ts`
Jamais de type technique à l'utilisateur. Mapping centralisé + appliqué sur 11+ écrans :

| Type technique | Affiché |
|---|---|
| `transfer_escrow` | Fonds bloqués — transfert |
| `refund` | Remboursement — enchère expirée |
| `wallet_recharge`/`wallet_withdraw` | Recharge/Retrait du wallet |
| `p2p_in`/`p2p_out` | Argent reçu/envoyé (P2P) |
| `declare`, `payout`, `cashin`, `settlement`, `adjustment`, `transfer_payout` | Déclaration de caisse, Paiement bénéficiaire, Encaissement client, Versement au siège, Régularisation, Remise transfert |
| `agent_earnings` | Gain agent |

Appliqué sur : accueil, wallet, « Mes opérations », détail opération (`wallet/op/[id]`), reçu transfert, `transfer/[id]`, enchères PAYBID, `paybid/float`, `paybid/cash`, `paybid/(tabs)/wallet`, transferts programmés.

### 3.2 i18n — 7 langues
- `src/i18n/` : dictionnaires **FR (source), EN, ES, PT, AR, DE, IT** complets (~900+ chaînes chacun) — traduction auto par chaîne-source FR via `t()`/`TText`
- Écrans principaux SENDBID + PAYBID migrés vers `t()`

---

## 4. UX/UI — CORRECTIONS MAJEURES

### 4.1 Modales — `src/components/CenteredModal.tsx`
- Safe-area + centrage + max-height 88% + scroll interne + clavier
- Android : `KeyboardAvoidingView` **ne compresse plus** la carte (fini les modales coupées « Déclarer espèces », « Remise d'excédent »)
- Stripe/PayPal modales : header non masqué par l'encoche

### 4.2 Liens externes — `app/paybid/transfer/[id].tsx`
- `openExternal()` : `openURL` direct (le `canOpenURL` Android renvoyait faux négatif pour `tel:`) + fallback `wa.me` pour WhatsApp + message clair si numéro absent → fini « Impossible d'ouvrir ce lien »

### 4.3 Overflow
- Longues références/IDs : `numberOfLines`, `flexShrink`, troncature dans listes + détails caisse (`float.tsx`, `cash.tsx`, `paybid/transfer/[id]`)

### 4.4 Scan QR contact — `app/contact-scan.tsx` *(nouveau)*
- Vrai scanner `expo-camera` + saisie manuelle SBTag → décode `https://{APP_DOMAIN}/pay/{profile_id}` → `/wallet/p2p` pré-rempli
- `app/contacts.tsx` : bouton « Scanner un QR contact » → `/contact-scan` (avant : `/agent/scan` démo → dashboard)
- `app/wallet/p2p.tsx` : bouton « Scanner un SBTag (QR) » dans la section destinataire

### 4.5 Toasts professionnels
- `src/toastBus.ts` : type `warning` + titre optionnel — succès/échec/information visibles partout, aucun catch silencieux
- Chargement (spinner) sur tous les boutons API + gardes anti-double-clic

### 4.6 Transfert — UX enchère
- `app/transfer/new.tsx` : formulaire vidé après initiation (`c78d4604`)
- `app/transfer/auction.tsx` : `verifyTerminalStatus()` — les événements WebSocket terminaux obsolètes n'écrasent plus un statut plus récent (fetch `/transfers/{id}` avant d'appliquer ABSORBED/EXPIRED)
- Bouton **« Modifier puis relancer »** sur enchère expirée → récap pré-rempli → ajuster frais/bénéficiaire → nouvelle enchère
- Intro animée (globe centré puis à gauche, textes stables)

### 4.7 Faux succès supprimés
- `withdraw.tsx` : méthodes bank/momo/PayPal → désactivées « Bientôt » (elles débitaient sans virement) + promesse retournée à PinGate
- `add-card` : stub démo désactivé (carte jamais tokenisée) → message honnête
- `call.tsx` : faux appel « chiffré E2E » → composeur natif réel
- `next-round`, `upgrade`, `contacts`, `sessions`, `security`, `support-chat`, `earnings` : plus de faux succès après erreur API ; `earnings` guards anti-crash (`Number(... ?? 0).toFixed`)

---

## 5. PAYBID (app agent)

- `paybid/(tabs)` : missions, enchères, wallet, float, profil
- `paybid/scan.tsx` : recharge/retrait client — montant espèces locale + wallet client, PIN obligatoire
- `paybid/cash.tsx` + `float.tsx` : déclarations, approvisionnement, mouvements caisse — libellés FR + nom client + refs tronquées
- `paybid/agency/cashin.tsx` / `cashout.tsx` : opérations agence, PIN requis
- `paybid/(tabs)/auctions.tsx` : offre dans la fenêtre 60 s, PinGate + garde anti-double-tap
- `paybid/transfer/[id].tsx` : remise en 2 étapes (code → identité → remise confirmée), `FloatTx.counterparty` ajouté
- Seuil code retrait : 10 chiffres

---

## 6. PANEL ADMIN (web)

`backend/routers/web_panels/admin.py` + `templates/panels/admin.html` :
- Dashboard enrichi : KPIs (users, agents, transferts, volume, float, **revenus frais**, **expirés/remboursés**, guichets) — `_admin_kpis()` calcule `fees_eur` + `expired`
- **Centre d'alertes** : recharges, avances, litiges, enchères bloquées, agents à valider, KYC — liens directs
- **Dernières requêtes** : tableau rendu (chargé mais jamais affiché avant)
- Sections : users → fiche compte (crédit, KYC, PIN, MDP, suspendre), agents, transferts, enchères live, offres, requêtes, notifications, wallets, audit logs, chat 3 parties
- Demandes d'augmentation de limites : visibles + Approuver/Refuser (`4eb5db1a`, `c1d1b76a`)
- Chaque action admin → `admin_audit_log` (acteur/avant/après/motif)
- CSRF middleware sur `/api/web/*` + sous-domaines panels

---

## 7. NOTIFICATIONS & PUSH

- `routers/notifications.py` : `create_notification` in-app
- Push device agents sur nouvelles offres + boucle marketing (`ccd314b1`, `1f303f00`)
- Comptage réel des push réussies (res non vide ≠ succès)
- `services/notify.py` : email SendGrid + fallback SMTP Gmail, SMS Twilio, `send_email`/`send_sms`

---

## 8. PAIEMENTS

- Stripe : webhook signé, conversion FX, `payment-methods.tsx` safe-area
- PayPal : défaut `live` en prod (`PAYPAL_MODE` env prioritaire, `144bf182`)
- Retrait/recharge UX + limites personnalisables admin (`0a4fa411`)

---

## 9. BUILD / DÉPLOIEMENT

- `frontend/android/build.gradle` : `gradle.projectsEvaluated` force `minSdkVersion = 24` tous sous-projets (fini erreur prefab 22 vs 24)
- `frontend/.env` : `EXPO_PUBLIC_BACKEND_URL=https://sendbid.51-195-109-156.sslip.io` (ancien `57-129-179-22` mort → cause du « Impossible de joindre le serveur »)
- `APP_VARIANT=sendbid|paybid` → package `com.sendbid.app` / `com.paybid.app` (`android/app/build.gradle`, `eas.json`)
- APK : `cd frontend/android && gradlew.bat assembleRelease` → `app/build/outputs/apk/release/app-release.apk` → copiés `sendbid-release.apk` / `paybid-release.apk` (~116 MB)
- `.gitignore` : `*-release.apk` exclus (limite GitHub 100 MB)
- Dokploy/Traefik : réécritures `/admin`, `/superadmin`, `/sendbid`, `/paybid`, `/partner`, `/agency` → `/api/web/*`

---

## 10. DOCUMENTS CRÉÉS (à porter aussi)

| Fichier | Contenu |
|---|---|
| `docs/ARCHITECTURE.md` | Carte fonctionnalité → fichier (backend routers/services/core, frontend écrans/composants), règles métier, build |
| `docs/PLAN_DE_TESTS.md` | 40 cas exécutables SENDBID/PAYBID + critères Go/No-Go |
| `docs/PORTAGE_MODIFICATIONS.md` | Ce document |

---

## ⚠️ POINTS À VALIDER PAR LE BOSS (choix métier, pas bugs)

1. **Seuil 200 EUR** : < 200 EUR → `ABSORBED` (plateforme prend en charge, pas de remboursement client, pas d'annulation) ; ≥ 200 EUR → `EXPIRED` → refund. À confirmer comme politique voulue.
2. **Marge FX** `fx_margin_percent` (corridor ~1%) renvoyée mais **non appliquée** au taux affiché — client reçoit le taux marché brut. Décider si la marge doit réduire le reçu bénéficiaire.
3. **Sessions JWT** : valides 7 j même après « révocation » (limitation stateless).
4. **Signup PAYBID → login** : actuellement `router.replace("/paybid/login")` après inscription — à changer pour un flux continu (OTP → create-pin → attente approbation) si le boss le veut.

**Ordre de portage conseillé** : §1 (sécurité) → §2 (comptabilité, critique) → §4 (UX) → §3 (libellés/i18n) → §5-8 → §9 (build) → §6 (admin). Chaque bloc est indépendant et testable.
