# AUDIT — Phase 0 : cartographie du dépôt existant

> Branche : `main-V2` · Date : 2026-11-12 · Source de vérité : `source/avenant_n1.md`

## 1. Stack réelle

| Couche | Technologie | Emplacement |
|---|---|---|
| Backend | **FastAPI** + MongoDB (Motor) — Python async | `backend/` |
| Mobile + web apps | **Expo / React Native + React Native Web**, Expo Router | `frontend/app/`, `frontend/src/` |
| Panels web | **Jinja2 server-rendered** dans le backend | `backend/templates/panels/` + `routers/web_panels/` |
| Auth | JWT Bearer + PIN 6 chiffres + OTP (email/SMS/PhoneVerify) | `core/security.py`, `routers/auth/` |
| Services externes | Stripe, PayPal, Mobile Money, Twilio, PhoneVerify, Didit (KYC), FXP (taux), Expo Push | `services/` |

## 2. Modules backend existants

| Module | Contenu |
|---|---|
| `routers/auth/` | core, otp, password, pin, biometric, contact_change, rgpd, models |
| `routers/wallet/` | core, p2p, pay_request, recharge, withdraw, models |
| `routers/transfers/` | core, auction, receipts, models |
| `routers/agent/` | core, agency, guichets, auctions, transfers, earnings, wallet_qr, models |
| `routers/web_panels/` | superadmin, admin, agency, agent_admin, agent_ops, partner, marketing, auth_panel, csrf |
| Autres | admin, admin_ops, kyc, kyc_corporate, payments, paypal, momo, corridors, beneficiaries, contacts, notifications, sessions, profile, support_chat, chat, calls, maps, payment_methods, agency_wallet, agent_float |

## 3. Rôles existants (réels, d'après `seed.py` + `OPERATIONS_AGENCE_VS_AGENT.md`)

| Rôle actuel | Sens réel dans le code | Univers |
|---|---|---|
| _(défaut)_ | Client SendBid | SendBid |
| `admin` | Opérateur plateforme (KYC, litiges, wallets) | Interne |
| `super_admin` | Gouvernance, supervise les admins | Interne |
| `partner_admin` + `partner_zones[]` | Partenaire de zone (SN/ML/BF/CI/TG/BJ/NE) | PayBid |
| `super_agent` | ⚠️ **= Agence physique** (guichets rattachés via `parent_agent_id`) | PayBid |
| `agent` + `agent_type: own\|independent` | Agent mobile individuel | PayBid |
| `agent_admin` | Manager d'agence / flotte d'agences | PayBid |

### ⚠️ Collision terminologique majeure

L'Avenant définit « Super agent » = **holding gérant ≥1 agences**.
Le code utilise `super_agent` = **l'agence elle-même**.
→ La hiérarchie Avenant (`Partenaire > SuperAgent > Agence > Guichet > AgentMobile`)
n'a **pas** d'équivalent direct : il manque un niveau entre `partner_admin` et
l'agence. Décision à prendre : renommer `super_agent` actuel en `agency` et
créer le vrai niveau `super_agent`, ou introduire `holding_id` sur l'agence.

## 4. Panels web existants (server-rendered Jinja2)

| Panel | Route | Template | Thème |
|---|---|---|---|
| Super-Admin | `/api/web/superadmin` | `admin.html` | moutarde |
| Admin | `/api/web/admin` | `admin.html` + `admin_chat.html` | — |
| Partenaire | `/api/web/partner` | `partner` | — |
| Agence | `/api/web/agency` | `agency`/templates | — |
| Agent mobile | `/api/web/agent` (+ ops) | `agent.html` | — |
| Marketing/site | `/`, `/sendbid`, `/paybid`, `/download`… | `marketing/` | — |

Manquants vs Avenant : **Conformité, Finance, SAV, Manager** (console interne
distincte), **Guichetier**, **Agent commerce**, **Client web P12**, vrai
**Super agent** (cf. §3).

## 5. Frontend existant

- `app/(tabs)` + routes client : univers **SendBid** (≈ 55 écrans : wallet,
  transferts, enchères, KYC tier1/tier2, pay-request QR, support…)
- `app/paybid/` : univers **PayBid** déjà séparé (tabs propres + agency/
  cashin/cashout/guichets + float + scan + signup/login propres)
- `app/admin/`, `app/agent/`, `app/partner/` : écrans par rôle dans la même
  codebase
- Thème : `appVariant` (`sendbid` navy / `paybid` marron) via
  `Constants.expoConfig.extra.appVariant`

## 6. Ce qui existe déjà vs dossier Avenant

| Exigence Avenant | État réel | Écart |
|---|---|---|
| 2 univers / 1 backend (D1-01) | ✅ Structurellement en place (`paybid/` + même backend + `appVariant`) | Pas d'attribut `univers` dans le jeton ; routes non cloisonnées par univers |
| Contrat d'interface QR (D1-19) | 🟡 Pay-request + cashin/cashout agent existent | Pas de contrat versionné `qr_scanned/client_confirmed/agent_finalized` avec jetons usage unique |
| Réseau Partenaire>SuperAgent>Agence>Guichet>AgentMobile | 🟡 partner_admin(zones) + agence(super_agent) + guichets(parent_agent_id) + agents | Niveau SuperAgent manquant ; AgentCommerce absent ; collision de nom `super_agent` |
| Panels par rôle (12) | 🟡 5 panels existent | 7 manquants (Conformité, Finance, SAV, Manager, Guichetier, AgentCommerce, Client web) ; thèmes non différenciés partout |
| Moteur de commissions paramétré | ❌ | Pas de moteur config-driven ; `earnings` = suivi, pas calcul paramétrable |
| Table pays actif/étude/bloqué | 🟡 `corridors` + `country_code` existent | Pas de statut réglementaire, pas de blocage Russie/Chine, pas de paliers par pays |
| Paliers KYC + plafonds | 🟡 `kyc` + `tier1/tier2` + Didit + `payment-caps` | Plafonds non calés sur le barème Avenant ; palier 0 (150 €) absent |
| RBAC portée + univers | 🟡 `get_current_user`, `require_verified_user`, `is_admin`, checks rôle épars | Pas de matrice centralisée ; pas de scope (own/agence/zone/réseau) ; pas d'univers dans le token |
| Journal d'audit immuable | 🟡 notifications + historiques épars | Pas de journal append-only WORM unifié |
| Filtrage sanctions/PEP | 🟡 KYC Didit | Pas d'interface sanctions/PEP ni surveillance vélocité/fractionnement |
| Installation directe (P4b) | ❌ Page `/download` existe (template `install.html`) | Pas d'APK signé + empreintes + manifeste maj + PWA iOS |
| Files réclamations Client/Agent | 🟡 `disputes` + `support_chat` | Pas de file « Agent » séparée |

## 7. Risques et dette relevés

1. **Tokens JWT de démo commités** dans `shots/` (tok_sb/tok_pb) — à retirer.
2. Panels Jinja2 + app React Native web : deux technologies de front web —
   l'Avenant suggère un seul front ; décision STACK à documenter.
3. `super_agent` : renommage = migration de données sensible (Phase 3).
4. Auth panels web : vérifier que les accès internes sont cloisonnés
   (CSRF middleware existe).
5. Beaucoup de doc déjà produite (`docs/`) — réutiliser
   `OPERATIONS_AGENCE_VS_AGENT.md`, `PANELS_URLS.md`, `ARCHITECTURE*.md`.

## 8. Découpage en lots proposé (ajusté à l'existant)

| Lot | Contenu | Dépend |
|---|---|---|
| L0 | Sécurité repo : retrait tokens, `.gitignore` shots/ | — |
| L1 | RBAC univers + scopes + matrice permissions (P1 partiel) | audit rôles |
| L2 | Modèle réseau : renommage `super_agent`→`agency` + niveau `super_agent`(holding) + `agent_commerce` | L1 + décision nomenclature |
| L3 | Contrat d'interface QR versionné (P3) | L1 |
| L4 | Table pays + blocages + paliers KYC configurables (P8 socle) | L1 |
| L5 | Moteur commissions paramétré (P7) | L4 |
| L6 | Panels manquants + thèmes (P6) | L1, L2 |
| L7 | Installation directe /download + PWA (P4b) | — |
| L8 | Site public SendBid + porte PayBid (P4) | — |
| L9 | Files réclamations + escalades (P5) | L1 |
| L10 | Recette e2e contrat d'interface (P9) | L3 |
