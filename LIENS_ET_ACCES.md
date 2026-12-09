# LIENS & ACCÈS — SENDBID + PAYBID
**Serveur production : `https://sendbid.51-195-109-156.sslip.io`**

---

## 📱 APPLICATIONS MOBILES (APK Android)

| App | Lien de téléchargement | Version |
|---|---|---|
| **SENDBID** (client) | *en cours de build — voir section finale* | v1.0.0 (fraîche, avec traductions 7 langues) |
| **PAYBID** (agent) | *en cours de build — voir section finale* | v1.0.0 (fraîche, avec traductions 7 langues) |

Page publique de téléchargement : **https://sendbid.51-195-109-156.sslip.io/download**

> ⚠️ Les APK actuellement sur la page `/download` datent du 27 novembre — avant toutes les corrections et traductions. Les nouveaux liens seront ceux des builds lancés aujourd'hui.

---

## 🖥️ PANELS WEB (tous vérifiés en ligne — HTTP 200)

| Panel | URL | Usage |
|---|---|---|
| **Admin** | https://sendbid.51-195-109-156.sslip.io/admin | Gestion utilisateurs, transferts, agents, KYC, audit |
| **Agence** | https://sendbid.51-195-109-156.sslip.io/agency | Dashboard agence : guichets, opérations, transferts |
| **Agent** | https://sendbid.51-195-109-156.sslip.io/agent | Console agent : enchères, float, gains |
| **Super-Agent** | https://sendbid.51-195-109-156.sslip.io/superagent | Réseau d'agents, supervision zone |
| **Super-Admin** | https://sendbid.51-195-109-156.sslip.io/superadmin | Vue complète plateforme |
| **Site vitrine** | https://sendbid.51-195-109-156.sslip.io/ | Landing page publique |

Sous-pages admin utiles : `/admin/users` · `/admin/transfers` · `/admin/agents` · `/admin/wallets` · `/admin/settings` · `/admin/audit`
Sous-pages agence : `/agency/guichets` · `/agency/operations` · `/agency/transfers`

---

## 🔑 COMPTES D'ACCÈS (seeds démo — source : `backend/seed.py`)

| Rôle | Email | Mot de passe | Accès |
|---|---|---|---|
| Super-Admin | `superadmin@sendbid.app` | `SuperAdmin@123!` | Tout |
| Boss | `boss@sendbid.app` | `Boss@2026` | Tout (super_admin) |
| Manager | `manager@sendbid.app` | `Manager@2026` | Admin |
| Agence PayBid | `agency@paybid.app` | `Agency@123!` | Dashboard agence |
| HQ Agence | `hq@paybid.app` | `Hq@2026` | Dashboard agence |
| Super-Agent | `superagent@sendbid.app` | `Super@123!` | Console super-agent |
| Partenaire/Hub | `partner@sendbid.app` / `hub@sendbid.app` | `Partner@123!` / `Hub@2026` | Panel partenaire |

> 🔴 **SÉCURITÉ — ACTION REQUISE AVANT PRODUCTION RÉELLE** : ces mots de passe sont dans le code source du repo. Les changer impérativement sur le serveur de production avant tout accès externe, et idéalement les retirer du seed.

---

## 🔧 API

| Endpoint | URL |
|---|---|
| Health check | https://sendbid.51-195-109-156.sslip.io/api/health → `{"status":"ok","mongo":"up"}` ✅ |
| Base API | https://sendbid.51-195-109-156.sslip.io/api/ |

---

## ☁️ EXPO / EAS

| Item | Valeur |
|---|---|
| Compte propriétaire | **wib-builder** (info@worldwide-international.business) |
| Projet EAS | `sendbid` — ID `fd5c4286-585f-4433-a068-44fe5519f6ec` |
| Dashboard builds | https://expo.dev/accounts/wib-builder/projects/sendbid/builds |
| Variantes | `com.sendbid.app` (client) / `com.paybid.app` (agent) |

> Note : un ancien projet (`7730c3d8-...`) appartient à un compte Expo différent et inaccessible — les nouveaux builds se font désormais sous **wib-builder**.
