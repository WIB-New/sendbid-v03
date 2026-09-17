# PANELS WEB — Inventaire complet des URLs

**Dernière mise à jour** : 17/09/2026 (Message 676 + suivi)

Les panels HTML sont servis par FastAPI sous le préfixe `/api/web/`, redirigés via l'ingress Kubernetes. En prod (Dokploy), les sous-domaines dédiés remplaceront le préfixe.

---

## 🏢 Panel Admin (rôles autorisés : `admin`, `super_admin`)

| Section        | URL preview                                    | URL prod (Dokploy)                  |
|----------------|------------------------------------------------|-------------------------------------|
| Tableau de bord| `/api/web/admin`                               | `https://admin.sendbid.app/`        |
| Utilisateurs   | `/api/web/admin/users`                         | `https://admin.sendbid.app/users`   |
| Agents         | `/api/web/admin/agents`                        | `https://admin.sendbid.app/agents`  |
| Transferts     | `/api/web/admin/transfers`                     | `https://admin.sendbid.app/transfers`|
| Enchères live  | `/api/web/admin/auctions`                      | `https://admin.sendbid.app/auctions`|
| Wallets        | `/api/web/admin/wallets`                       | `https://admin.sendbid.app/wallets` |
| Audit logs     | `/api/web/admin/audit`                         | `https://admin.sendbid.app/audit`   |

**Login** : `admin@sendbid.app` / `Admin@123!`

**Actions disponibles** :
- 💳 Ajuster solde wallet (avec raison auditée)
- 🛡️ Mettre à jour le KYC (tier + statut)
- ⛔ Suspendre un compte
- ✅ Approuver / ⏸️ Suspendre / ▶️ Réactiver un agent
- 🔄 Forcer statut d'un transfert (COMPLETED, FROZEN, etc.)
- 📥 **Export CSV transferts** (filtres : statut, pays, dates, montants, mode)
- 📥 **Export CSV utilisateurs** (filtres : rôle, KYC, pays)
- 📜 Consulter le journal d'audit

---

## 👑 Panel Super-Administrateur (rôle : `super_admin` UNIQUEMENT)

| Section        | URL preview                                    | URL prod                            |
|----------------|------------------------------------------------|-------------------------------------|
| Tableau de bord| `/api/web/superadmin`                          | `https://super.sendbid.app/`        |

**Login** : `superadmin@sendbid.app` / `SuperAdmin@123!`

**Actions supplémentaires (destructives)** :
- 🗑️ Suppression définitive d'utilisateur
- 🗑️ Suppression définitive de transfert
- 🔥 Reset absolu d'un wallet
- 🎯 Forcer un KYC arbitraire (sans dossier)
- 📊 Statistiques système complètes (`/api/superadmin-ops/system-stats`)

**Endpoints super-admin exclusifs** :
```
DELETE /api/superadmin-ops/user/{id}?reason=...
DELETE /api/superadmin-ops/transfer/{id}?reason=...
POST   /api/superadmin-ops/user/grant-kyc
POST   /api/superadmin-ops/wallet/reset
GET    /api/superadmin-ops/system-stats
```

---

## 🤝 Panel Partenaire (rôle : `partner_admin`, `super_admin`)

| Section        | URL preview                                    | URL prod                            |
|----------------|------------------------------------------------|-------------------------------------|
| Tableau de bord| `/api/web/partner`                             | `https://partner.sendbid.app/`      |

**Login** : `partner@sendbid.app` / `Partner@123!`

Vue restreinte à la zone géographique du partenaire (champ `user.zone` / `partner_zone`).

---

## 🏦 Panel Agence (rôles : `agent_admin`, `super_agent`, `super_admin`)

| Section        | URL preview                                    | URL prod                            |
|----------------|------------------------------------------------|-------------------------------------|
| Tableau de bord| `/api/web/agency`                              | `https://agency.paybid.app/`        |
| Guichets       | `/api/web/agency/guichets`                     | `https://agency.paybid.app/guichets`|
| Opérations     | `/api/web/agency/operations`                   | `https://agency.paybid.app/operations`|
| Transferts     | `/api/web/agency/transfers`                    | `https://agency.paybid.app/transfers`|

**Login** : `agency@paybid.app` / `Agency@123!`

Piloté par le manager d'agence — vue restreinte aux guichets rattachés (agents dont `parent_agent_id = user.id`) et à leurs opérations.

---

## 👨‍💼 Panel Agent (rôles : `agent`, `super_agent`)

| Section        | URL preview                                    | URL prod                            |
|----------------|------------------------------------------------|-------------------------------------|
| Tableau de bord| `/api/web/agent`                               | `https://agent.paybid.app/`         |
| Enchères       | `/api/web/agent/auctions`                      | `https://agent.paybid.app/auctions` |
| Transferts     | `/api/web/agent/transfers`                     | `https://agent.paybid.app/transfers`|
| Float          | `/api/web/agent/float`                         | `https://agent.paybid.app/float`    |
| Gains          | `/api/web/agent/earnings`                      | `https://agent.paybid.app/earnings` |

**Login** : `agent@paybid.app` / `Agent@123!`

Interface complète pour un agent Paybid : voir ses enchères, transferts en cours, fonds de caisse, gains cumulés.

---

## 🌟 Panel Super-Agent (rôle : `super_agent`)

| Section        | URL preview                                    | URL prod                            |
|----------------|------------------------------------------------|-------------------------------------|
| Tableau de bord| `/api/web/superagent`                          | `https://superagent.sendbid.app/`   |
| Agents rattachés| `/api/web/superagent/agents`                  | `https://superagent.sendbid.app/agents`|
| Transferts     | `/api/web/superagent/transfers`                | `https://superagent.sendbid.app/transfers`|
| Gains          | `/api/web/superagent/earnings`                 | `https://superagent.sendbid.app/earnings`|

**Login** : `superagent@sendbid.app` / `Super@123!`

Vue d'un super-agent qui coordonne un réseau d'agents mobiles.

---

## 🌐 Pages Marketing (publiques, pas d'auth requise)

| Page           | URL preview                                    | URL prod                            |
|----------------|------------------------------------------------|-------------------------------------|
| Landing        | `/api/web/`                                    | `https://sendbid.app/`              |
| Features       | `/api/web/features`                            | `https://sendbid.app/features`      |
| Pricing        | `/api/web/pricing`                             | `https://sendbid.app/pricing`       |
| FAQ            | `/api/web/faq`                                 | `https://sendbid.app/faq`           |
| À propos       | `/api/web/about`                               | `https://sendbid.app/about`         |
| Download       | `/api/web/download`                            | `https://sendbid.app/download`      |

---

## 🔐 Login / Logout

Chaque panel utilise le même mécanisme :
- `POST /api/web/{role}/login` avec `email` + `password` (form-encoded) → 303 redirect + cookie `sb_web_session_{role}` (JWT httponly, samesite=lax, 12h)
- `POST /api/web/{role}/logout` → efface le cookie

Rôles valides pour `{role}` : `admin`, `superadmin`, `partner`, `agency`, `agent`, `superagent`

---

## 🔌 API JSON — Endpoints admin-ops (Bearer OU cookie)

Utilisables **depuis le navigateur** (cookie session) **ou depuis l'app mobile** (Bearer JWT).

### Admin + Super-Admin
```
GET  /api/admin-ops/dashboard                    Stats + audit récent
POST /api/admin-ops/kyc/update                   Approuver/refuser KYC
POST /api/admin-ops/wallet/adjust                Ajuster solde (delta signé + raison)
POST /api/admin-ops/user/update                  Modifier profil / suspendre
POST /api/admin-ops/transfer/override-status     Forcer statut transfert
POST /api/admin-ops/beneficiary/delete           Supprimer bénéficiaire
GET  /api/admin-ops/audit-log?limit=100          Journal complet
GET  /api/admin-ops/export/transfers.csv         Export CSV filtré (statut, pays, dates, montants, mode, agent)
GET  /api/admin-ops/export/users.csv             Export CSV filtré (rôle, KYC, pays)
POST /api/admin/agents/moderate                  Modérer un agent (approve/reject/suspend/reactivate)
```

### Super-Admin uniquement
```
DELETE /api/superadmin-ops/user/{id}?reason=...  Suppression définitive user
DELETE /api/superadmin-ops/transfer/{id}         Suppression définitive transfert
POST   /api/superadmin-ops/user/grant-kyc        Forcer KYC arbitraire
POST   /api/superadmin-ops/wallet/reset          Reset absolu du solde
GET    /api/superadmin-ops/system-stats          Stats système
```

Toutes les mutations sont journalisées dans `db.admin_audit_log`.
