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

## 3. Rôles existants (réels, d'après `seed.py` + `docs/OPERATIONS_AGENCE_VS_AGENT.md`)

| Rôle actuel | Sens réel dans le code | Univers |
|---|---|---|
| _(défaut)_ | Client SendBid | SendBid |
| `admin` | Opérateur plateforme (KYC, litiges, wallets) | Interne |
| `super_admin` | Gouvernance, supervise les admins | Interne |
| `partner_admin` + `partner_zones[]` | Partenaire de zone (SN/ML/BF/CI/TG/BJ/NE) | PayBid |
| `super_agent` | ⚠️ **= Agence physique** (guichets via `parent_agent_id`) | PayBid |
| `agent` + `agent_type: own\|independent` | Agent mobile individuel | PayBid |
| `agent_admin` | Manager d'agence / flotte d'agences | PayBid |

### ⚠️ Collision terminologique majeure

L'Avenant définit « Super agent » = **holding gérant ≥1 agences**.
Le code utilise `super_agent` = **l'agence elle-même**.
→ La hiérarchie Avenant (`Partenaire > SuperAgent > Agence > Guichet > AgentMobile`)
n'a pas d'équivalent direct : il manque un niveau entre `partner_admin` et
l'agence. Décision : renommer `super_agent` actuel en `agency` puis créer le vrai
niveau `super_agent`, ou introduire `holding_id` sur l'agence.

## 4. Panels web existants (Jinja2)

| Panel | Route | Thème |
|---|---|---|
| Super-Admin | `/api/web/superadmin` | moutarde |
| Admin | `/api/web/admin` | — |
| Partenaire | `/api/web/partner` | — |
| Agence | `/api/web/agency` | — |
| Agent mobile | `/api/web/agent` (+ ops) | — |
| Marketing/site | `/`, `/sendbid`, `/paybid`, `/download`… | — |

Manquants vs Avenant : **Conformité, Finance, SAV, Manager** (console interne),
**Guichetier**, **Agent commerce**, **Client web P12**, vrai **Super agent**.

## 5. Frontend existant

- `app/(tabs)` + routes client : univers **SendBid** (≈ 55 écrans : wallet,
  transferts, enchères, KYC tier1/tier2, pay-request QR, support…)
- `app/paybid/` : univers **PayBid** déjà séparé (tabs + agency/cashin/cashout/
  guichets + float + scan + signup/login propres)
- `app/admin/`, `app/agent/`, `app/partner/` : écrans par rôle, même codebase
- Thème : `appVariant` (`sendbid` navy / `paybid` marron)

## 6. Existant vs Avenant

| Exigence | État réel | Écart |
|---|---|---|
| D1-01 2 univers / 1 backend | ✅ Structurellement en place | Pas d'attribut `univers` dans le jeton ; routes non cloisonnées |
| Contrat d'interface QR (D1-19) | 🟡 pay-request + cashin/cashout existent | Pas de contrat versionné + jetons usage unique |
| Réseau complet (D2-11→21) | 🟡 partner_zones + agence + guichets + agents | Niveau SuperAgent manquant ; AgentCommerce absent ; collision `super_agent` |
| Panels par rôle (12) | 🟡 5 existent | 7 manquants ; thèmes non différenciés partout |
| Moteur commissions paramétré (§7) | ❌ | `earnings` = suivi, pas de calcul config-driven |
| Table pays actif/étude/bloqué (§9) | 🟡 `corridors` + `country_code` | Pas de statut réglementaire, blocage RU/CN, paliers/pays |
| Paliers KYC + plafonds (§8) | 🟡 `kyc` tiers + Didit + `payment-caps` | Plafonds non calés Avenant ; palier 0 absent |
| RBAC portée + univers (P1) | 🟡 `get_current_user`, `is_admin`, checks épars | Pas de matrice centralisée ni scope ni univers dans le token |
| Audit immuable (P1) | 🟡 notifications + historiques épars | Pas de journal append-only WORM |
| Sanctions/PEP + surveillance | 🟡 KYC Didit | Pas d'interface sanctions ni vélocité/fractionnement |
| Installation directe (P4b) | ❌ | `/download` existe (liens stores) ; pas d'APK signé/manifeste/PWA |
| Files réclamations Client/Agent (P5) | 🟡 `disputes` + `support_chat` | Pas de file « Agent » séparée |

## 7. Risques et dette relevés

1. **Tokens JWT de démo commités** dans `shots/` (tok_sb/tok_pb) — à retirer.
2. Panels Jinja2 + app RN web : deux technologies front web — décision STACK
   à documenter (Phase 3).
3. `super_agent` : renommage = migration sensible (Phase 3/L2).
4. Auth panels web : vérifier le cloisonnement interne (CSRF middleware existe).
5. Doc déjà abondante dans `docs/` — réutiliser `OPERATIONS_AGENCE_VS_AGENT.md`,
   `PANELS_URLS.md`, `ARCHITECTURE*.md`.

## 8. Découpage en lots proposé

| Lot | Contenu | Dépend |
|---|---|---|
| L0 | Sécurité repo : retrait tokens, `.gitignore` shots/ | — |
| L1 | RBAC univers + scopes + matrice permissions | audit rôles |
| L2 | Réseau : `super_agent`→`agency` + vrai niveau holding + `agent_commerce` | L1 + décision nomenclature |
| L3 | Contrat d'interface QR versionné | L1 |
| L4 | Table pays + blocages + paliers KYC configurables | L1 |
| L5 | Moteur commissions paramétré | L4 |
| L6 | Panels manquants + thèmes | L1, L2 |
| L7 | Installation directe /download + PWA | — |
| L8 | Site public SendBid + porte PayBid | — |
| L9 | Files réclamations + escalades | L1 |
| L10 | Recette e2e contrat d'interface | L3 |
