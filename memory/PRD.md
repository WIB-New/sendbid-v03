# SENDBID — App Mobile Client (PRD)

## Vision
Application mobile React Native Expo pour les transferts d'argent internationaux SENDBID, mettant en relation les clients (expéditeurs) avec un réseau d'agents (payeurs) via un système d'enchères temps réel.

## Stack
- **Frontend**: React Native Expo SDK 54, Expo Router (file-based routing), Zustand, Plus Jakarta Sans, react-native-qrcode-svg, expo-linear-gradient, expo-local-authentication, expo-secure-store
- **Backend**: FastAPI **modulaire** (10 routers + core/) + MongoDB + WebSocket (uvicorn)
- **Sécurité**: JWT, bcrypt password+PIN, HMAC-SHA256 QR signing, brute force PIN lockout, weak PIN rejection, P2P atomique, WebSocket auth, CORS strict en prod via `ALLOWED_ORIGINS`

## Architecture backend (refactorée)
```
/app/backend/
├── server.py         # entry point (assemblage app + middlewares + routers)
├── seed.py           # admin/demo/agents idempotents
├── core/
│   ├── config.py     # env + IS_PROD + ALLOWED_ORIGINS
│   ├── db.py         # Mongo client + helpers (now_utc, iso, clean_doc)
│   ├── security.py   # password, PIN (incl. is_weak_pin), JWT, QR HMAC
│   ├── deps.py       # get_current_user, get_user_from_token (WS), require_pin
│   └── manager.py    # WebSocket ConnectionManager singleton
└── routers/
    ├── auth.py            # register, OTP, login, biometric, PIN, forgot/reset
    ├── wallet.py          # balance, recharge QR, withdraw QR, P2P atomique
    ├── transfers.py       # 4 étapes + auction WebSocket + reçu PDF
    ├── chat.py            # 3-party chat (sender/agent/beneficiary)
    ├── beneficiaries.py   # CRUD max 100
    ├── payment_methods.py # card/Apple/Google Pay/PayPal/MoMo
    ├── kyc.py             # tier 1 form + tier 2 Didit mock
    ├── notifications.py
    ├── profile.py         # PATCH preferences + change-password
    └── misc.py            # referral, loyalty, scheduled, disputes, documents, support, countries
```

## Écrans frontend (50)
1. **Onboarding & Auth (10)** : Splash, 4 onboarding, Welcome, Login (biométrie verte), SignUp, OTP 3min, Create PIN (rejet faibles), Forgot/Reset 10min
2. **Tabs (4)** : Home Dashboard, Transfers list, Wallet, Profile
3. **Transfer Flow (8)** : new → details → recap (PIN) → success (code 10 chiffres + QR HMAC) → auction WebSocket 90s → agent assigned → map multi-modes → chat 3 parties → [id] détails + reçu PDF
4. **Wallet (3)** : Recharge QR, Withdraw QR (PIN), P2P (PIN)
5. **Profile (1)** + **Settings** + **Beneficiaries (max 100)** + **Payment Methods**
6. **KYC (3)** : Tier 1 form, Tier 2 Didit WebView mock, Status badges
7. **Modules (7)** : Notifications, Referral, Support+FAQ, Loyalty, Scheduled, Disputes, Documents

## Règles critiques implémentées (toutes validées par tests)
- ✅ Code retrait 10 chiffres généré côté serveur
- ✅ QR signé HMAC-SHA256, validité 48h
- ✅ Chat room ouverte AGENT_ASSIGNED, fermée COMPLETED
- ✅ Recharge/retrait espèces uniquement via QR chez l'agent
- ✅ PIN 6 chiffres requis : transfert, retrait, P2P
- ✅ Bouton biométrique vert sous "Se connecter"
- ✅ Compteur 3 minutes OTP (email+SMS)
- ✅ Lien email forgot-password 10 minutes

## Sécurité ajoutée (Phase 2)
- ✅ `dev_email_otp` / `dev_phone_otp` / `dev_reset_token` gatés par `ENVIRONMENT=development`
- ✅ Rejet PIN faibles : tous identiques (000000), séquentiels (123456, 654321), patterns communs (112233, 121212, 123123, 789456…)
- ✅ Password length ≥ 8 sur register, reset-password, change-password
- ✅ P2P atomique via `find_one_and_update` conditionnel (`balance >= amount`)
- ✅ WebSocket `?token=<jwt>` optionnel : token invalide → close 4401, transfer non-owné → close 4403
- ✅ CORS configurable via `ALLOWED_ORIGINS` (dev=`*`, prod=liste explicite)
- ✅ Brute force PIN : 5 essais → lockout 15 min (HTTP 423)

## Tests
- Phase 1 (initial backend): **37/37 PASS**
- Phase 2 (refactor + sécurité): **50/50 PASS** (37 régressions + 13 sécurité)
- Phase 3 (frontend E2E): **~93%** initial, puis **100%** sur le bug HIGH critique (success → auction) après application du pattern `hadDraftRef` sentinel + suppression de `clearDraft` du goNext

## Comptes démo (`/app/memory/test_credentials.md`)
- Client : `client@sendbid.app` / `Client@123!` / PIN `123456` / Solde 1250.50€
- Admin : `admin@sendbid.app` / `Admin@123!`

## Mocks (à brancher en prod)
OTP email/SMS (DEV only), reset password (DEV only), Didit KYC, Apple/Google Pay/PayPal/MoMo (UI), Stripe, Google Maps, FCM push, agents seedés.

## Innovation business
**Système d'enchères inversé** unique : agents se concurrencent en temps réel sur les frais (1-5%), réduit les coûts client + accélère la remise. Combiné avec parrainage (+5€/filleul) et fidélité multi-tier (Bronze→Platinum).

## Session 16/09/2026 — Message 676 (Phases 1→4)
- **Phase 1 ✅ Seeding massif** : `/app/backend/scripts/seed_data.py` — 80 users multi-pays (FR/BE/CH/CA/US/SN/CI/ML/BF/CM/MA/NG/GH/BJ/TG), 300 transferts avec statuts variés (COMPLETED/READY_FOR_PICKUP/PROCESSING/BIDDING/EXPIRED/…), 15 agents Paybid dont 3 super-agents avec 2-3 sous-caisses chacun, 263 bénéficiaires, 911 wallet_tx, 16 disputes, 697 chat_messages 3-parties. Comptes démos additionnels : `user1..80@sendbid.demo` / `Demo@2026!`, `agent1..15@paybid.demo` / `Agent@2026!`.
- **Phase 2 ✅ Refonte UI Sendbid** :
  - `beneficiaries.tsx` : drapeaux nationaux, regroupement automatique par pays (accordéon si >6), badge coloré du mode de remise, thème dynamique
  - `payment-methods.tsx` : 3 sections repliables (Cartes / MoMo / PayPal), preview 2 items + bouton « Voir tout » vers `/payment-methods/list?type=…`
  - `payment-methods/list.tsx` : nouvel écran dédié pour la vue exhaustive par type
- **Phase 3 ✅ Ajustements Paybid** :
  - `sbtag.tsx` : thème dynamique (marron pour Paybid), nom `PBTag`/`SBTag` selon variant, pay link `paybid.app`/`sendbid.app`
  - `paybid/cash-recharge.tsx` : Mobile Money retiré (uniquement Virement bancaire + Dépôt espèces)
  - `paybid/(tabs)/account.tsx` : « ESPÈCES EN CAISSE » → « FONDS DE CAISSE », « Verser au siège » → « Règlement au siège », « Déclarer espèces » → « Déclaration d'espèces »
- **Phase 4 ⏳ Builds iOS** : `eas.json` enrichi de `preview-ios-sendbid` et `preview-ios-paybid` (simulator profile — sans credentials Apple). Builds lancés en parallèle sur EAS (IDs `8fc69538` Sendbid, `0b2f5a1d` Paybid). Suivi sur https://expo.dev/accounts/albertfas/projects/sendbid/builds
- **Tests** : 11/11 pytest PASS (iteration_23) — aucune régression backend

## Backlog (session suivante)
- Push Notifications Firebase (nécessite build natif)
- Niveaux Agents (Bronze/Argent/Or/Platine) — champ `agent_level` seedé mais UI non implémentée
- Biométrie native (FaceID/Fingerprint) en fallback PIN
- IPA iOS internal distribution (nécessite Apple Developer Program 99$/an + credentials interactifs)



## Session 16/09/2026 (suite) — Points 1→5 confirmés utilisateur

### Point 1 ✅ Test visuel (Bénéficiaires + Moyens de paiement)
- Screenshots confirmés : drapeaux nationaux affichés, regroupement par pays (accordéon BE), badges Espèces colorés, header 3 compteurs, sections cartes/momo/paypal repliables

### Point 2 ✅ Badges Niveaux Agents (Bronze/Argent/Or/Platine)
- `AgentLevelBadge.tsx` refactoré en libellés FR
- Intégré dans : `paybid/(tabs)/profile.tsx` (hero) + `AgentBidCard.tsx` + `transfer/auction.tsx`
- Backend `auction.py` : broadcast `agent_level` + `agent_transfers_count` dans chaque bid WS
- Seuils : Bronze <50 tx OU rating <4.0 · Argent 50-199 & ≥4.2 · Or 200-999 & ≥4.5 · Platine ≥1000 & ≥4.7

### Point 3 ✅ Biométrie native (fallback PIN)
- PinGate.tsx : bouton bio renforcé (grande icône + "Déverrouillage rapide") 
- Login.tsx : prompt d'onboarding post-PIN "Activer FaceID ?" (une seule fois via AsyncStorage)
- Flow backend déjà en place : `/auth/biometric-enable`, `/auth/biometric-login`

### Point 4 ⏳ Builds mobiles complets
- iOS Simulator (Sendbid + Paybid) : **FINISHED** ✅
  - Sendbid : `Im07gKAEVF4iT893pTsNaAgup9OaBtbyCayu5SkOYww.tar.gz`
  - Paybid : `ETzvZTeEefm4DalE2CRGyYgrYLOZPkoKKOSllnFMjjA.tar.gz`
- Android APK v12 (Sendbid + Paybid) : IN_PROGRESS avec toutes les nouveautés Points 1→5

### Point 5 ✅ Panels Admin/Super-Admin/Agence
- `/api/admin-ops/*` (admin+super_admin) : dashboard, kyc/update, wallet/adjust, user/update, transfer/override-status, beneficiary/delete, audit-log
- `/api/superadmin-ops/*` (super_admin exclusif) : DELETE user, DELETE transfer, grant-kyc, wallet/reset, system-stats
- Panel HTML `/api/web/agency` (rôle agent_admin)
- Audit log complet dans `admin_audit_log`
- Compte demo `agency@paybid.app / Agency@123!` ajouté
- URLs preview : `/api/web/{admin,superadmin,partner,agency,agent,superagent}`
- Tests : 16/16 pytest PASS (iteration_24)


## Session 17/09/2026 — Post-Message 676 (Panels + Historique + Level-up)

### Task 1 ✅ Cookie-based auth admin-ops
- `core/deps.py` : `get_current_user` accepte désormais Bearer OU cookies panel (`sb_web_session_{admin,superadmin,partner,agency,agent,superagent}`)

### Task 2 ✅ Panels HTML enrichis
- Template `admin.html` : boutons Actions (💳 Solde, 🛡️ KYC, ⛔ Susp., 🗑️ Supp., ✅ Approuver, 🔄 Forcer statut, 🔥 Reset)
- Modal générique + fetch() vers `/api/admin-ops/*` avec `credentials: include`
- Sections `guichets` + `operations` pour Agence
- Journal d'audit rechargeable

### Task 3 ✅ Badges niveau dans historique client
- `AgentLevelBadge` dans `transfer/[id].tsx` (ActorRow) + `(tabs)/transfers.tsx` (chaque ligne)
- Lit `tx.agent_snapshot.agent_level`

### Task 4 ✅ Animation level-up
- Props `agentId` + `autoDetect` + `highlight` sur `AgentLevelBadge`
- Persiste dernier niveau vu (AsyncStorage) → pulse 8s + badge NEW rouge en cas de promotion
- Activé sur profil Paybid + rows historique client

### Tests
- 19/19 pytest PASS (iteration 25) — backend + panels + cookie auth + E2E
- Builds finaux : 2 APK Android v12 + 2 iOS Simulator = **FINISHED** ✅ tous téléchargeables

### Backlog
- ⚠️ CSRF sur `/api/admin-ops/*` (recommandation testing agent, non-bloquant)


## Session juin 2026 — Push, Partner UI, CSRF, Dokploy VPS

### Task 1 ✅ Réactivation `expo-notifications`
- Package `expo-notifications@0.32.17` déjà présent — plugin ajouté dans `app.config.js` avec icône dynamique (couleur Sendbid/Paybid)
- `src/push.ts` réécrit : projectId lu depuis `Constants.expoConfig.extra.eas.projectId`, endpoint `/api/notifications/register-token`, alias rétrocompatible `registerForPushAndSync`
- Doc APNs complète : `/app/docs/PUSH_NOTIFICATIONS_APNS.md` (setup Apple Developer, upload Expo dashboard, alternative CLI, tests, dépannage)

### Task 2 ✅ Web panel Partenaire
- `/app/backend/routers/web_panels/partner.py` : dashboard + 4 sections (`agents`, `agencies`, `transfers`, `disputes`) scoped par `user.partner_zones`
- Actions POST : approuver / suspendre / rejeter un agent de sa zone (403 hors zone)
- Sidebar dédié dans `admin.html` (nav conditionnelle `role == 'partner'`)
- Sections `agencies` et `disputes` ajoutées au template avec forms CSRF-safe
- Seed enrichie : `partner_zones = ["SN", "ML", "BF"]` pour `partner@sendbid.app`

### Task 3 ✅ Protection CSRF Web Panels
- `core/csrf_middleware.py` : **pure ASGI middleware** (pas BaseHTTPMiddleware — évite bug encode/starlette#1438)
- Double-submit-cookie : `sb_csrf` (SameSite=Lax, non-httpOnly, 12h)
- Bloque POST/PUT/PATCH/DELETE sur `/api/web/*` sans token valide (403)
- Mobile API (`/api/*`) non impactée (JWT Bearer)
- Toutes les forms login/logout et actions Partenaire embarquent `<input name="csrf_token">`

### Task 4 ✅ Complétion Arabe (i18n)
- `/app/frontend/src/i18n/ar.ts` étendu de 61 → **264 clés** (parité complète avec fr.ts / en.ts)

### Task 5 ✅ Déploiement Dokploy sur VPS OVH
- Serveur Ubuntu 26.04 (`51.254.221.7`) opérationnel :
  - Docker Engine 29.8.1 installé
  - UFW configuré (22 / 80 / 443 / 3000)
  - Dokploy healthy (`http://51.254.221.7:3000`)
  - Traefik reverse proxy actif (ports 80/443)
- Scripts fournis :
  - `deploy/install-dokploy-ubuntu.sh` (idempotent, gère unattended-upgrades)
  - `docker-compose.yml` multi-services (MongoDB self-hosted + backend + sendbid-frontend + paybid-frontend)
  - `deploy/.env.production.example` (toutes variables prod)
  - `deploy/DEPLOY-DOKPLOY.md` (guide DNS + UI Dokploy step-by-step)

### Tests
- 18/18 pytest PASS (iteration 28) — CSRF middleware + Partner panel + notifications endpoint
- Bug JSONResponse tronqué corrigé (pure ASGI middleware)

### Prochaines étapes (utilisateur)
- Configurer DNS `sendbid.app` / `api.sendbid.app` / `paybid.sendbid.app` vers `51.254.221.7`
- Créer compte admin Dokploy sur `http://51.254.221.7:3000`
- Déployer via docker-compose.yml en remplissant les variables `.env`
- Uploader clé APNs `.p8` sur dashboard Expo pour builds iOS Store
- Migration i18n complète (39 fichiers) — non commencée, à planifier

## Session juin 2026 (suite) — Sites web + Panels URLs propres + Déploiement live OVH

### Task 6 ✅ Sites publics multi-produits
- **Portail global** `api.sendbid.app/` : hero double gradient Sendbid/Paybid, stats live DB, écosystème 5 rôles, CTA final
- **Site Sendbid** `api.sendbid.app/sendbid` : hero avec mockup enchère live 30s, comment ça marche, corridors (8 flags), comparatif vs banques/Wise/Western Union
- **Site Paybid** `api.sendbid.app/paybid` : hero mockup alertes push agent, agent mobile vs agence, niveaux gamifiés Bronze→Platine avec bonus, journée type
- Nav globale rebrand SENDBID+PAYBID avec logo dual S/P, dark theme cohérent, responsive
- Footer avec liens vers 5 panels

### Task 7 ✅ URLs propres pour les 5 panels
- Middleware `core/panel_rewrite_middleware.py` (pure ASGI) : rewrite `/admin`, `/superadmin`, `/agency`, `/partner`, `/mobile-agent`, `/sendbid`, `/paybid`, `/features`, `/pricing`, `/faq`, `/download`, `/about` → `/api/web/*`
- Aliases : `/mobile-agent` → `/api/web/agent`
- Activation par Host `api.sendbid.app` ou env `PANEL_BARE_URLS=1`
- `_url_prefix()` mis à jour pour renvoyer `""` sur ces hosts (liens propres)
- CSRF + auth cookies inchangés (compatibles avec les 2 formes d'URL)

### Task 8 ✅ Déploiement live OVH (Traefik + Docker)
- Code uploadé en `/home/ubuntu/sendbid/` sur `51.254.221.7`
- 2 conteneurs Docker : `sendbid-mongo-1` (healthy) + `sendbid-backend-1` (healthy)
- Traefik dynamique config : `/etc/dokploy/traefik/dynamic/sendbid.yml` (HTTP + HTTPS + LetsEncrypt)
- Secrets générés (JWT_SECRET, QR_HMAC_SECRET, CSRF_SECRET, MONGO_PASSWORD)
- **Tests validés via Host: api.sendbid.app** : tous les endpoints (portail, sendbid, paybid, 5 panels, /api/health) → HTTP 200
- Prêt pour production dès que DNS `api.sendbid.app` → `51.254.221.7`
- SSL Let's Encrypt auto-provisionné à la première requête HTTPS

### Docs mis à jour
- `docs/PANELS_URLS.md` — URLs officielles finales (9 URLs publiques + 5 panels)
- `docs/DEPLOYMENT_STATE_OVH.md` — État déploiement + prochaines actions user


## Iteration 32 — E2E cash transfer + Admin chat entry (2026-09-23)

### Task 1 ✅ E2E cash transfer flow test
- `backend/tests/test_e2e_cash_transfer_flow.py` — couvre les 9 phases du flux :
  Client login → wallet check → FX rate → draft → confirm (débit escrow) →
  auction auto-assignment → agent auth via JWT direct → start pickup → validate-code → complete → vérif commission + status COMPLETED.
- Test passe en ~33s. Restreint l'auction aux agents user-linked pour reproductibilité.
- Seed automatique du wallet client + agent_float XAF si manquant.

### Task 2 ✅ 3-Party Chat Admin/Support entry point
- Nouvelle route web panel `GET/POST /web/admin/transfers/{id}/chat` (backend/routers/web_panels/admin.py) — permet aux admin/super_admin d'entrer dans le chat d'un transfert et d'envoyer des messages tagués `role='admin'`.
- Template `templates/panels/admin_chat.html` avec pill "Support" séparé et style visuel distinct.
- Bouton "💬 Chat" ajouté dans la liste des transferts (`templates/panels/admin.html`).
- Frontend `app/chat/[transferId].tsx` affiche désormais un pill "Support" quand un message admin existe ou quand l'utilisateur EST admin.
- Backend `routers/chat.py` : `_simulate_agent_reply` est maintenant **gatée** — le bot ne répond que si l'agent assigné n'a PAS de `user_id` (agent simulateur). Si un vrai agent est en ligne, aucun bot ne pollue la conversation.

### iOS Ad Hoc builds — État
- Bloqué : EAS iOS exige un premier setup interactif du Distribution Certificate.
- Documentation complète : `docs/IOS_BUILDS_STATUS.md` avec étapes manuelles pour l'utilisateur.
- Scripts prêts : `scripts/trigger_ios_builds_background.sh` (relance non-interactive une fois credentials OK).
- Android APKs déjà générés et disponibles sur `/download`.

