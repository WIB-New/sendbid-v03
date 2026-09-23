# 🌐 SENDBID + PAYBID — URLs officielles

Toute la plateforme est hébergée sur **`api.sendbid.app`** (backend FastAPI).
Les applications mobiles (Sendbid & Paybid) sont packagées séparément via EAS Build.

---

## 🏛️ Sites publics

| URL | Description |
|---|---|
| **`https://api.sendbid.app/`** | Portail global (présente Sendbid + Paybid) |
| **`https://api.sendbid.app/sendbid`** | Site produit **Sendbid** (transfert client) |
| **`https://api.sendbid.app/paybid`** | Site produit **Paybid** (agent) |
| `https://api.sendbid.app/features` | Fonctionnalités |
| `https://api.sendbid.app/pricing` | Tarifs |
| `https://api.sendbid.app/about` | À propos |
| `https://api.sendbid.app/faq` | FAQ |
| `https://api.sendbid.app/download` | Télécharger l'app mobile |

---

## 🎛️ Panels d'administration (5 rôles)

| Rôle | URL | Périmètre |
|---|---|---|
| 👑 **Super-Admin** | `https://api.sendbid.app/superadmin` | Supervise les Admins · gouvernance · config système |
| 🛡️ **Admin** | `https://api.sendbid.app/admin` | Toutes opérations · KYC · litiges · wallets · exports |
| 🌍 **Partenaire** | `https://api.sendbid.app/partner` | Gère agents & agences de sa zone (SN/ML/BF etc.) |
| 🏦 **Agence** | `https://api.sendbid.app/agency` | Point fixe · guichets · agents rattachés |
| 👤 **Agent mobile** | `https://api.sendbid.app/mobile-agent` | Terrain · encaissement · décaissement (indépendant) |

---

## 🔌 API mobile (JWT Bearer)

Les apps Sendbid & Paybid appellent :

| Base URL | Méthode |
|---|---|
| `https://api.sendbid.app/api/*` | JWT dans `Authorization: Bearer …` |

Endpoints principaux : `/api/auth/*`, `/api/wallet/*`, `/api/transfers/*`,
`/api/chat/*`, `/api/beneficiaries/*`, `/api/payment-methods/*`,
`/api/notifications/register-token`, etc.

---

## 🌐 Domaines DNS à configurer (chez le registrar)

| Enregistrement | Type | Valeur |
|---|---|---|
| `api.sendbid.app` | A | `51.254.221.7` |
| `sendbid.app` | A | `51.254.221.7` *(optionnel — redirige vers `/sendbid`)* |
| `www.sendbid.app` | A | `51.254.221.7` *(optionnel)* |
| `paybid.sendbid.app` | A | `51.254.221.7` *(optionnel — redirige vers `/paybid`)* |

---

## 🔐 Comptes de démonstration

Voir `/app/memory/test_credentials.md`.

| Panel | Email | Mot de passe |
|---|---|---|
| Super-Admin | `superadmin@sendbid.app` | `SuperAdmin@123!` |
| Admin | `admin@sendbid.app` | `Admin@123!` |
| Partenaire | `partner@sendbid.app` | `Partner@123!` |
| Agence | `agency@paybid.app` | `Agency@123!` |
| Agent mobile | `agent@paybid.app` | `Agent@123!` |

---

## ✨ Notes techniques

- Les URLs propres (`/admin`, `/sendbid`, etc.) sont automatiquement mappées
  vers `/api/web/*` par la middleware **`PanelHostRewriteMiddleware`** quand :
  - Host = `api.sendbid.app` (prod), ou
  - Variable d'env `PANEL_BARE_URLS=1` (dev)
- Protection **CSRF** double-submit-cookie sur tous les POST panels (`sb_csrf`)
- Auth cookie panels : `sb_web_session_<role>` (HttpOnly, SameSite=Lax, 24h)
- Auth mobile : `Authorization: Bearer <jwt>` (stateless)

*Dernière mise à jour : juin 2026*
