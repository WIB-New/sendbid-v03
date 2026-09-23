# 🏛️ Architecture Complète — Plateforme Fintech SENDFLOO
## Sites Sendbid + Paybid + 5 Panels Multi-Rôles

> **Date** : 22/09/2026
> **Version** : 1.0
> **Auteurs** : Équipe Ingénierie SENDFLOO (Full-stack, Fintech, DevOps, Mobile Money)
> **Portée** : Portail principal, sous-produits Sendbid & Paybid, 5 panels métier

---

## 📖 Sommaire

1. [Vision d'ensemble et structure du projet](#1-vision-densemble)
2. [Architecture applicative recommandée](#2-architecture-applicative)
3. [Sites publics (Portail / Sendbid / Paybid)](#3-sites-publics)
4. [Panels d'administration — Spécifications par rôle](#4-panels-administration)
   - 4.1 Super Admin
   - 4.2 Admin
   - 4.3 Partenaire
   - 4.4 Agence
   - 4.5 Agent mobile
5. [Modèle de données et matrice de permissions](#5-modele-donnees-permissions)
6. [Structure des routes (URL Mapping)](#6-routes-url-mapping)
7. [Wireframes / Structure des pages](#7-wireframes-structure-pages)
8. [Plan de déploiement générique](#8-plan-deploiement)
9. [Incohérences logiques détectées et solutions](#9-incoherences-solutions)
10. [Roadmap de mise en œuvre](#10-roadmap)

---

## 1. Vision d'ensemble

### 1.1 Objectifs stratégiques

La plateforme **SENDFLOO** est un écosystème fintech multi-produit ciblant la diaspora africaine et le réseau de distribution de cash en Afrique subsaharienne, Maghreb et Afrique de l'Est.

- **Sendbid** — Application client B2C : envoi d'argent international via enchères inversées entre agents payeurs
- **Paybid** — Application agent B2B : dashboard de gestion pour agences physiques et agents mobiles
- **Portail principal** — Vitrine institutionnelle, presse, investisseurs, recrutement

### 1.2 Organigramme conceptuel

```
                          SUPER ADMIN (siège global)
                                    |
                        ┌───────────┴───────────┐
                     ADMIN                  ADMIN...  (opérateurs délégués)
                        |
             ┌──────────┼──────────┐
        PARTENAIRE  PARTENAIRE  PARTENAIRE   (par zone géographique)
        (Zone A)    (Zone B)    (Zone C)
             |
     ┌───────┼────────┐
   AGENCE  AGENCE   AGENT MOBILE (indépendant)
     |
   Guichets + Sous-caisses
     |
   AGENT MOBILE (rattaché)
```

### 1.3 Sites et panels

| Composant                   | URL de production                                | Cible utilisateur                        |
|-----------------------------|--------------------------------------------------|------------------------------------------|
| 🌐 Portail SENDFLOO         | `www.api.sendbid.app/`                          | Grand public, presse, investisseurs      |
| 💸 Site Sendbid             | `www.api.sendbid.app/sendbid`                   | Diaspora, envoyeurs de fonds             |
| 🏪 Site Paybid              | `www.api.sendbid.app/paybid`                    | Agents / agences prospects               |
| 👑 Panel Super Admin        | `www.api.sendbid.app/superadmin`                | Direction générale (1-3 personnes)       |
| 🛡️ Panel Admin              | `www.api.sendbid.app/admin`                     | Opérations / support niveau 2 (5-20)     |
| 🤝 Panel Partenaire         | `www.api.sendbid.app/partner`                   | Franchisés par zone (10-50)              |
| 🏦 Panel Agence             | `www.api.sendbid.app/agency`                    | Managers d'agences (50-500)              |
| 🚶 Panel Agent mobile       | `www.api.sendbid.app/mobile-agent`              | Agents indépendants (500-10 000)         |

---

## 2. Architecture applicative

### 2.1 Stack technique recommandée

#### Frontend (mobile-first)

| Composant                | Technologie                        | Raison                                       |
|--------------------------|------------------------------------|----------------------------------------------|
| Apps mobiles natives     | **Expo SDK 54 (React Native)**    | Cross-platform iOS/Android, hot-reload       |
| Routing                  | **expo-router (file-based)**       | SSR-ready, deep linking                      |
| State                    | **Zustand + AsyncStorage**         | Léger, type-safe, persistance simple         |
| Animations               | **react-native-reanimated 3**      | 60 FPS natif                                 |
| Cartes                   | **react-native-maps**              | Support Google Maps + Apple Maps             |
| Notifications            | **expo-notifications + FCM/APNs**  | Push cross-plateforme                        |
| Auth biométrique         | **expo-local-authentication**      | FaceID / TouchID / Fingerprint               |

#### Sites publics (web)

| Composant                | Technologie                        | Raison                                       |
|--------------------------|------------------------------------|----------------------------------------------|
| Framework                | **Next.js 15 (App Router)**        | SSR, SEO, performance                        |
| Styling                  | **Tailwind CSS 4 + shadcn/ui**     | Design système cohérent, rapidité            |
| Animations               | **Framer Motion**                  | Micro-interactions modernes                  |
| i18n                     | **next-intl**                      | FR / EN (extensible)                         |
| Analytics                | **Plausible / Umami self-hosted**  | RGPD-compliant                               |

#### Panels d'administration (web)

| Composant                | Technologie                        | Raison                                       |
|--------------------------|------------------------------------|----------------------------------------------|
| Framework                | **Next.js 15 (App Router)**        | Performance + auth SSR                       |
| UI kit                   | **shadcn/ui + Tremor (dashboards)**| Tables + graphes production-ready            |
| Tables                   | **TanStack Table**                 | Tri, pagination, filtres avancés             |
| Charts                   | **Recharts + Tremor**              | Graphes react natifs                         |
| Forms                    | **React Hook Form + Zod**          | Validation client + serveur                  |
| Auth                     | **NextAuth.js + JWT cookies**      | Sessions httpOnly sécurisées                 |

#### Backend

| Composant                | Technologie                        | Raison                                       |
|--------------------------|------------------------------------|----------------------------------------------|
| Framework                | **FastAPI (Python 3.12)**          | Async natif, typing, OpenAPI auto            |
| Base de données          | **MongoDB 7 (replica set 3 nœuds)**| Flexibilité schéma, sharding par pays        |
| Cache                    | **Redis 7 (cluster 3 nœuds)**      | Sessions, rate-limit, WebSocket pubsub       |
| Message queue            | **RabbitMQ 3.13**                  | Traitement asynchrone (envoi SMS, hooks)     |
| Storage objet            | **MinIO S3-compatible**            | KYC documents, avatars, factures             |
| Search                   | **MeiliSearch**                    | Recherche users/transferts sous-secondes     |
| Paiements                | **Stripe SDK officiel**             | Certif PCI-DSS Level 1                        |
| SMS                      | **Twilio + fallback Africa's Talk**| Redondance pour Afrique                      |
| Email                    | **Resend + fallback SendGrid**     | Deliverability                                |
| WebSocket                | **Socket.IO (Redis adapter)**      | Enchères live + chat 3-parties               |

#### Infrastructure

| Composant                | Technologie                        | Raison                                       |
|--------------------------|------------------------------------|----------------------------------------------|
| Orchestration            | **Dokploy (Docker Compose)**       | Déjà en place, VPS auto-managé               |
| Reverse proxy            | **Traefik 3 + Let's Encrypt auto** | TLS auto, routage par domaine                |
| CDN                      | **BunnyCDN / Cloudflare**          | Cache statique global                        |
| Monitoring               | **Grafana + Prometheus + Loki**    | Métriques + logs centralisés                 |
| APM                      | **Sentry**                         | Erreurs frontend + backend                   |
| Backups                  | **restic → S3 Wasabi**             | Snapshots MongoDB horaires + 30j             |

### 2.2 Architecture globale (schéma)

```
                    ┌───────────────────────────────────────┐
                    │            CLIENTS EXTERNES            │
                    ├──────────┬──────────┬──────────┬───────┤
                    │ App iOS  │ App Android │ Web SPA │ Bots │
                    └────┬─────┴─────┬────┴────┬─────┴───┬───┘
                         │           │         │         │
                         └──────┬────┴─────────┴─────────┘
                                │
                       ┌────────▼────────┐
                       │  Cloudflare/CDN │
                       └────────┬────────┘
                                │
                       ┌────────▼─────────┐
                       │  Traefik (TLS)   │ ← Dokploy
                       └────────┬─────────┘
              ┌────────────┬────┴─────┬─────────────┬────────────┐
              │            │          │             │            │
     ┌────────▼───┐ ┌──────▼────┐ ┌──▼──────┐ ┌────▼──────┐ ┌───▼──────┐
     │ Next.js    │ │ Next.js   │ │ Next.js │ │ FastAPI   │ │ Static   │
     │ Portail    │ │ Panels    │ │ Sendbid │ │ API + WS  │ │ Docs     │
     │ /          │ │ /admin... │ │ /sendbid│ │ /api/*    │ │          │
     └────────────┘ └───────────┘ └─────────┘ └─────┬─────┘ └──────────┘
                                                    │
                    ┌───────────────────────┬───────┼───────┬─────────────┐
                    │                       │       │       │             │
              ┌─────▼─────┐         ┌───────▼───┐ ┌─▼────┐ ┌▼───────┐ ┌───▼────┐
              │ MongoDB   │         │ Redis     │ │ MinIO│ │RabbitMQ│ │Meili   │
              │ RS×3      │         │ Cluster×3 │ │ S3   │ │        │ │ Search │
              └───────────┘         └───────────┘ └──────┘ └────────┘ └────────┘
```

### 2.3 Sécurité transversale

- **TLS 1.3** obligatoire (HSTS, cert-transparency)
- **JWT httpOnly cookies** pour sessions panel (Bearer pour app mobile)
- **PIN 6 chiffres + biométrie** en gate de toute action sensible
- **Rate-limit** : 60 req/min par IP, 10 auth/min par email
- **KYC 3 niveaux** (Tier 0 → 3) selon volume
- **Chiffrement des documents KYC** au repos (AES-256)
- **Audit log immuable** (append-only, retention 10 ans pour conformité BCEAO/BCE)
- **CSRF double-submit cookie** sur mutations panel
- **CSP stricte** (nonce par requête, pas de inline)
- **Secrets management** : Docker secrets + Dokploy vault
- **3-DS 2** obligatoire pour cartes CE et US

---

## 3. Sites publics

### 3.1 Portail principal (`/`)

**Objectif** : Vitrine institutionnelle, aiguillage vers Sendbid ou Paybid, contenu SEO.

**Pages** :
| Route          | Nom              | Contenu                                         |
|----------------|------------------|-------------------------------------------------|
| `/`            | Accueil          | Hero + tagline "Money moves. Africa thrives."  |
| `/mission`     | Notre mission    | Valeurs, chiffres clés, team                   |
| `/sendbid`     | → Sendbid site   | Redirection interne (voir §3.2)                |
| `/paybid`      | → Paybid site    | Redirection interne (voir §3.3)                |
| `/blog`        | Blog / Presse    | Articles SEO, communiqués                      |
| `/investors`   | Investisseurs    | Pitch deck, financials, contacts               |
| `/careers`     | Nous rejoindre   | Offres d'emploi                                |
| `/legal`       | Mentions légales | CGU, RGPD, cookies                             |
| `/contact`     | Contact          | Formulaire + adresses locales                  |

### 3.2 Site Sendbid (`/sendbid`)

**Objectif** : Convertir les envoyeurs (diaspora) en utilisateurs de l'app.

**Pages** :
| Route                         | Nom               | Contenu                                      |
|-------------------------------|-------------------|----------------------------------------------|
| `/sendbid`                    | Accueil           | Tagline + calculateur temps réel de frais    |
| `/sendbid/how-it-works`       | Comment ça marche | 3 étapes animées (envoyer / enchérir / retirer) |
| `/sendbid/countries`          | Pays desservis    | Carte interactive Afrique                    |
| `/sendbid/fees`               | Frais             | Comparateur vs Western Union, MoneyGram      |
| `/sendbid/security`           | Sécurité          | KYC, PCI-DSS, licences fintech               |
| `/sendbid/download`           | Télécharger       | App Store + Google Play + QR code            |
| `/sendbid/support`            | Support           | FAQ + chat live                              |
| `/sendbid/legal`              | Légal Sendbid     | CGU spécifiques                              |

### 3.3 Site Paybid (`/paybid`)

**Objectif** : Recruter des agents et agences pour densifier le réseau de payout.

**Pages** :
| Route                        | Nom                   | Contenu                                          |
|------------------------------|-----------------------|--------------------------------------------------|
| `/paybid`                    | Accueil               | "Devenez agent payeur - jusqu'à 3 000 €/mois"    |
| `/paybid/how-it-works`       | Comment ça marche     | Enchères, dashboard, commissions                 |
| `/paybid/earnings`           | Vos gains             | Simulateur revenus (missions × commission)       |
| `/paybid/agency`             | Ouvrir une agence     | Programme agence (multi-guichets)                |
| `/paybid/apply`              | Postuler              | Formulaire onboarding + upload KYC business      |
| `/paybid/testimonials`       | Témoignages           | Vidéos + stats agents en place                   |
| `/paybid/download`           | Télécharger l'app     | App Store + Google Play                          |
| `/paybid/legal`              | Légal Paybid          | Contrat type agent, conditions commission        |

---

## 4. Panels d'administration

### 4.1 👑 Super Admin (`/superadmin`)

**Périmètre** : Direction générale, sécurité plateforme, arbitrage ultime.

#### Attributions
1. **Gouvernance des Admins** — création, suspension, révocation, changement de scope des comptes Admin
2. **Configuration plateforme** — frais globaux, corridors actifs, devises supportées, statuts KYC
3. **Sécurité & audit** — accès complet à `admin_audit_log`, révocation de sessions, rotation de secrets
4. **Contrôle Super Agences / Partenaires** — validation des dossiers Partenaires, définition des zones
5. **Actions destructives** — suppression définitive de comptes, transferts, override statuts
6. **Financials & compliance** — clôture comptable mensuelle, exports SAFT/FEC, déclarations BCEAO
7. **Feature flags** — activation/désactivation de fonctionnalités globales (VIP, biométrie, etc.)

#### Fonctionnalités exclusives
- `DELETE /users/{id}` — suppression cascade user
- `DELETE /transfers/{id}` — suppression transfert
- `POST /users/{id}/grant-kyc-tier3` — override manuel KYC
- `POST /wallets/reset` — reset absolu d'un solde
- `GET /system-stats` — santé et volumétrie complètes
- `POST /admins` — création compte Admin
- `POST /admins/{id}/suspend` — suspension Admin
- `GET /audit-log?filters` — historique complet (rétention 10 ans)
- `POST /feature-flags` — activation feature

#### Dashboard KPIs
- **Chiffres clés** : Volume €/24h, transferts jour, transferts échoués, nouveaux users 24h, agents actifs
- **Top 10 corridors** par volume et par marge
- **Alertes** : disputes ouvertes > 24h, agents suspendus > 5%, wallets négatifs, KYC en attente > 48h
- **Cash-flow global** : soldes clients, floats agents, provisions escrow, marges brutes
- **Compliance** : ratio KYC verifiés, transactions suspectes (AML), déclarations manquantes
- **Infra** : uptime API, latence P95, erreurs 5xx, saturation MongoDB/Redis

#### Rapports
- Bilan mensuel (P&L + volumétrie par corridor)
- Rapport audit trail exhaustif (CSV/PDF)
- Rapport conformité BCEAO/COBAC/UE (agrégé par pays)

---

### 4.2 🛡️ Admin (`/admin`)

**Périmètre** : Opérations quotidiennes, support niveau 2, modération.

#### Attributions
1. **Gestion utilisateurs** — validation KYC, ajustement solde (avec raison), suspension temporaire
2. **Gestion agents/agences** — approbation, modération, affectation à un Partenaire
3. **Gestion transferts** — override statut (COMPLETED / CANCELLED / FROZEN), remboursements
4. **Support niveau 2** — répondre aux tickets escaladés depuis le chat client
5. **Consultation reporting** — vue globale, exports CSV (transferts, users, wallets)
6. **Gestion contenus** — corridors, taux de change manuels (override en cas d'urgence)

#### Fonctionnalités
- Lecture/écriture sur users, agents, transferts, wallets, disputes, KYC (SAUF suppression physique)
- Modification statut de transfert (audit obligatoire)
- Ajustement wallet (audit obligatoire, plafonné à ±5 000 € sans co-signature)
- Génération de codes de retrait manuels

#### Limitations
- ❌ Ne peut PAS créer / supprimer des Admins
- ❌ Ne peut PAS supprimer physiquement un user ou un transfert
- ❌ Ne peut PAS forcer un KYC Tier 3 (uniquement Tier 0-2)
- ❌ Ne peut PAS modifier les feature flags globaux
- ❌ Ne peut PAS reset absolu de wallet

#### Dashboard KPIs
- **Aujourd'hui** : transferts en cours, disputes ouvertes, KYC en attente, tickets support
- **Ma file** : items assignés à moi (queue de travail)
- **Cadences** : temps moyen validation KYC, temps moyen résolution dispute
- **Top agents** de la journée (rating, volume)
- **Recherche universelle** : cherche user/agent/transfert/dispute par ID, email, téléphone, SBtag

#### Rapports
- Journée du support (tickets traités)
- Litiges résolus / en cours
- KYC traités (accepté/rejeté ratio)

---

### 4.3 🤝 Partenaire (`/partner`)

**Périmètre** : Représentation opérationnelle sur une **zone géographique définie** (pays / région / groupe de villes).

#### Attributions
1. **Recrutement local** — validation KYC des agences et agents mobiles de sa zone
2. **Contrôle réseau** — supervision des agences physiques et agents mobiles rattachés
3. **Arbitrage litiges locaux** — première ligne de résolution avant escalade Admin
4. **Reporting zone** — volumes, marges, incidents de sa zone
5. **Commission de zone** — % sur toutes les transactions traitées dans sa zone (paramétré par SuperAdmin)
6. **Constitution du réseau commercial propre** — un Partenaire peut créer des sous-Partenaires (nouvelle hiérarchie proposée : voir §9)

#### Fonctionnalités
- ✅ **Lecture** : tous les agents/agences/transferts de sa zone
- ✅ **Écriture** : approuver / rejeter dossier agent ou agence (impact statut = `pending_partner` → `active`)
- ✅ **Modification** : édition profil agent (adresse, coordonnées) sans impact KYC
- ✅ **Suspension temporaire** d'un agent/agence de sa zone (max 30 jours, escalade Admin ensuite)
- ✅ **Validation** de KYC Tier 2 pour agences (Tier 3 nécessite Admin)
- ✅ **Résolution** de litige local (les 2 parties dans sa zone)
- ❌ **Pas de** modification de wallet
- ❌ **Pas de** override de transfert
- ❌ **Pas de** suppression physique

#### Périmètre zone
- Un Partenaire est associé à **une ou plusieurs zones** (`partner_zones: ["SN", "ML", "BF"]`)
- Une zone = code ISO 3166 pays OU un identifiant de région personnalisé (ex : `SN-DKR` = Dakar)
- Les zones sont **définies par le Super Admin** et **modifiables** uniquement par lui
- **Exclusivité territoriale** : une zone ne peut être attribuée qu'à un seul Partenaire principal (voir §9 pour résolution des chevauchements)

#### Dashboard KPIs
- **Ma zone** : nombre d'agences actives, agents mobiles, transferts jour, volume €
- **Performance** : marge dégagée (ma part), classement mensuel vs autres Partenaires
- **File d'attente** : dossiers en attente de ma validation (agences, agents, disputes)
- **Alertes** : agents suspendus, disputes non résolues > 24h
- **Carte** : géolocalisation temps réel des agents disponibles

#### Rapports
- Bilan mensuel de ma zone (volume, marge, top-agences)
- Journal des validations effectuées
- Reporting agent-par-agent (volume, rating, incidents)

---

### 4.4 🏦 Agence (`/agency`)

**Périmètre** : Établissement physique disposant de plusieurs guichets fixes et sous-caisses.

#### Structure
```
Agence (agent_type = "super_agent" ou "agency")
├── Guichet 1 (parent_agent_id → agence)
│   └── Caisse #1 (peut être physique/logique)
├── Guichet 2
│   └── Caisse #2
└── Agents mobiles rattachés (parent_agent_id → agence, agent_type = "own")
```

#### Attributions
1. **Gestion des guichets** — création, activation/désactivation, réglage capacité de caisse
2. **Répartition des missions** — assigner les transferts entrants au bon guichet
3. **Suivi consolidé** — dashboard réseau (tous guichets + agents rattachés)
4. **Opérations comptoir** — encaissement / décaissement direct via un guichet
5. **Recharge & règlement** — approvisionnement des sous-caisses, règlement au siège
6. **Coaching** — voir la performance de chaque guichet et agent mobile rattaché

#### Fonctionnalités
- ✅ Lecture/écriture sur ses propres guichets et agents rattachés (via `parent_agent_id`)
- ✅ Encaissement client (`POST /agent/agency/cashin`)
- ✅ Décaissement client (`POST /agent/agency/cashout`)
- ✅ Placer des offres (bids) sur les enchères ouvertes dans son pays
- ✅ Chat 3-parties sur les transferts en cours
- ✅ Fonds de caisse consolidé + par guichet
- ❌ Pas d'accès aux agences/agents des autres réseaux
- ❌ Pas de KYC Tier 3 (doit passer par Partenaire → Admin)
- ❌ Pas de suppression d'agent mobile rattaché (suspension seulement, cascade Partenaire)

#### Dashboard KPIs
- **Fonds de caisse total** (multi-devises) + par guichet
- **Missions du jour** consolidées + par guichet
- **Top guichet** de la journée
- **Alertes** : caisse < 10% capacité, guichet inactif > 6h, dispute reçue
- **Enchères disponibles** dans la zone (à saisir en priorité)
- **Gains cumulés** semaine/mois/total

#### Rapports
- Bilan hebdomadaire agence (volumes, commissions, incidents)
- Registre de caisse (audit-ready pour contrôle fiscal)
- Rapport de règlement au siège (montants versés, restant dû)

---

### 4.5 🚶 Agent mobile (`/mobile-agent`)

**Périmètre** : Personne physique (parfois via son entreprise personnelle) mobile, opérant seule ou rattachée à une agence.

#### Deux modes de fonctionnement
- **Mode indépendant** (`parent_agent_id = null`) : opère pour son propre compte, KYC personnel Tier 2 minimum
- **Mode rattaché** (`parent_agent_id = <agency_id>`) : opère sous licence d'une agence, la commission est partagée

#### Attributions
1. **Réception d'enchères** en temps réel (notifications push géolocalisées)
2. **Placement d'offres** sur les transferts disponibles
3. **Décaissement mobile** — livrer les fonds au bénéficiaire (à domicile / rendez-vous)
4. **Encaissement** limité (uniquement pour son propre compte, pas de dépôts clients tiers)
5. **Chat 3-parties** avec expéditeur et bénéficiaire
6. **Gestion de son float personnel** (déclaration, recharge, règlement)

#### Fonctionnalités
- ✅ Lecture/écriture sur SES propres transferts, missions, gains
- ✅ Scanner QR bénéficiaire
- ✅ Confirmer remise avec code retrait
- ✅ Voir enchères dans sa zone (rayon 15 km configurable)
- ❌ Aucune vue sur d'autres agents ou agences
- ❌ Pas d'encaissement client tiers (spécifique agence)
- ❌ Pas de sous-caisses (est lui-même la caisse)

#### Dashboard KPIs
- **Aujourd'hui** : missions acceptées, remises effectuées, gains
- **Mon float** : espèces en main, capacité restante
- **Ma note** : rating moyen, dernières évaluations
- **Mon niveau** : Bronze / Argent / Or / Platine + progression vers le suivant
- **Missions disponibles** : liste triée par distance + montant

#### Rapports
- Gains hebdomadaires / mensuels
- Historique missions (téléchargeable)
- Justificatifs pour déclaration fiscale (facture agrégée mensuelle)

---

## 5. Modèle de données et matrice de permissions

### 5.1 Rôles et hiérarchie

```
Niveau 100 : SUPER_ADMIN         (unique / très restreint)
Niveau  80 : ADMIN               (multi-instance)
Niveau  60 : PARTNER             (par zone)
Niveau  40 : AGENCY              (établissement)
Niveau  30 : AGENT_MOBILE_LINKED (rattaché agence)
Niveau  20 : AGENT_MOBILE_OWN    (indépendant)
Niveau  10 : USER                (client final)
```

Un rôle **hérite implicitement** de tous les droits des niveaux inférieurs dans SA branche (Super Admin voit tout).

### 5.2 Matrice de permissions

Légende : ✅ Autorisé · ➕ Autorisé avec audit obligatoire · ⚠️ Autorisé avec cosignature · ❌ Interdit

| Ressource / Action                  | SuperAdmin | Admin | Partner | Agency | Agent Own | Agent Linked | User |
|-------------------------------------|:----------:|:-----:|:-------:|:------:|:---------:|:------------:|:----:|
| **USERS**                           |            |       |         |        |           |              |      |
| Lister tous users                   |     ✅     |  ✅   |   🎯    |   ❌   |     ❌    |      ❌      |  ❌  |
| Créer user                          |     ✅     |  ✅   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Éditer profil user                  |     ✅     |  ➕   |   ❌    |   ❌   |     ❌    |      ❌      | 🙋‍♂️  |
| Suspendre user                      |     ✅     |  ➕   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Supprimer user (hard)               |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **KYC**                             |            |       |         |        |           |              |      |
| Valider KYC Tier 1                  |     ✅     |  ✅   |   ✅    |   ❌   |     ❌    |      ❌      |  ❌  |
| Valider KYC Tier 2                  |     ✅     |  ✅   |   🎯    |   ❌   |     ❌    |      ❌      |  ❌  |
| Valider KYC Tier 3                  |     ✅     |  ✅   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Forcer KYC (grant)                  |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **AGENTS / AGENCES**                |            |       |         |        |           |              |      |
| Créer agent/agence                  |     ✅     |  ✅   |   ✅    |   ❌   |     ❌    |      ❌      |  ❌  |
| Valider dossier (activer)           |     ✅     |  ✅   |   🎯    |   ❌   |     ❌    |      ❌      |  ❌  |
| Suspendre                           |     ✅     |  ✅   |   🎯    |   ❌   |     ❌    |      ❌      |  ❌  |
| Supprimer                           |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Créer sous-guichet                  |     ✅     |  ✅   |   ❌    |   ✅   |     ❌    |      ❌      |  ❌  |
| Rattacher agent mobile              |     ✅     |  ✅   |   🎯    |   ✅   |     ❌    |      ❌      |  ❌  |
| **TRANSFERTS**                      |            |       |         |        |           |              |      |
| Lister tous                         |     ✅     |  ✅   |   🎯    |   🌐   |     🌐    |      🌐      |  🙋‍♂️  |
| Voir détails                        |     ✅     |  ✅   |   🎯    |   🌐   |     🌐    |      🌐      |  🙋‍♂️  |
| Override statut                     |     ✅     |  ➕   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Rembourser                          |     ✅     |  ➕   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Supprimer                           |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **WALLETS**                         |            |       |         |        |           |              |      |
| Voir tous soldes                    |     ✅     |  ✅   |   ❌    |   ❌   |     ❌    |      ❌      |  🙋‍♂️  |
| Ajuster (delta)                     |     ✅     |  ⚠️    |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Reset absolu                        |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **DISPUTES**                        |            |       |         |        |           |              |      |
| Ouvrir                              |     ✅     |  ✅   |   ✅    |   ✅   |     ✅    |      ✅      |  🙋‍♂️  |
| Résoudre local                      |     ✅     |  ✅   |   🎯    |   🎯   |     ❌    |      ❌      |  ❌  |
| Résoudre en dernier ressort         |     ✅     |  ✅   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **ADMIN AUDIT**                     |            |       |         |        |           |              |      |
| Voir audit log complet              |     ✅     |  🎯   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Filtrer par acteur                  |     ✅     |  ✅   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **FEATURE FLAGS**                   |            |       |         |        |           |              |      |
| Toggle globale                      |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| **ADMINS / PARTNERS**               |            |       |         |        |           |              |      |
| Créer Admin                         |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Créer Partenaire                    |     ✅     |  ✅   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |
| Redéfinir zone Partenaire           |     ✅     |  ❌   |   ❌    |   ❌   |     ❌    |      ❌      |  ❌  |

Légende détaillée :
- 🎯 = **scope-restricted** (uniquement les ressources de sa zone / son réseau)
- 🌐 = **own-only** (uniquement les items où l'agent est impliqué)
- 🙋‍♂️ = **self-only** (l'utilisateur agit sur ses propres données)

### 5.3 Collections MongoDB (schéma cible)

| Collection             | Description                                         | Indexes clés                                         |
|------------------------|-----------------------------------------------------|------------------------------------------------------|
| `users`                | Comptes tous rôles confondus                        | `email`, `phone`, `profile_id`, `role`, `country`   |
| `admins`               | Rôles admin/superadmin/partner (extension user)     | `user_id`, `role`, `partner_zones`                   |
| `agents`               | Profil agent/agence + super_agent                   | `user_id`, `parent_agent_id`, `country`, `city`, `available` |
| `guichets`             | Sous-caisses d'une agence                           | `parent_agent_id`, `label`                           |
| `transfers`            | Transferts client → agent                           | `user_id`, `agent_id`, `status`, `created_at`       |
| `bids`                 | Offres agents sur enchères                          | `transfer_id`, `agent_id`                            |
| `wallets`              | Soldes multi-devises                                | `user_id`, `currency`                                |
| `wallet_tx`            | Mouvements wallet                                   | `user_id`, `type`, `created_at`                      |
| `beneficiaries`        | Carnet de bénéficiaires client                      | `user_id`, `country`                                 |
| `kyc`                  | Dossiers KYC                                        | `user_id`, `status`, `tier`                          |
| `disputes`             | Litiges                                             | `transfer_id`, `user_id`, `status`                   |
| `admin_audit_log`      | Audit trail immuable                                | `actor_id`, `action`, `target_id`, `created_at`     |
| `chat_rooms`           | Rooms de chat par transfert                         | `transfer_id`                                        |
| `chat_messages`        | Messages 3-parties                                  | `transfer_id`, `created_at`                          |
| `float_accounts`       | Fonds de caisse par agent                           | `agent_id`, `currency`                               |
| `agent_float_movements`| Mouvements de caisse                                | `agent_id`, `created_at`                             |
| `partner_zones`        | Attribution zones aux Partenaires                   | `partner_id`, `country_code`                         |
| `feature_flags`        | Toggles globaux                                     | `key`                                                 |
| `corridors`            | Corridors envoi-réception                           | `source_country`, `dest_country`                     |
| `sessions`             | Sessions web (JWT track pour révocation)            | `user_id`, `revoked`                                 |

---

## 6. Routes URL Mapping

### 6.1 Ingress Traefik (production)

Domaine principal : `sendbid.app`

```
sendbid.app                     → Portail Next.js (/)
sendbid.app/sendbid             → Site Sendbid Next.js
sendbid.app/paybid              → Site Paybid Next.js
sendbid.app/admin               → Panel Admin Next.js
sendbid.app/superadmin          → Panel SuperAdmin Next.js
sendbid.app/partner             → Panel Partenaire Next.js
sendbid.app/agency              → Panel Agence Next.js
sendbid.app/mobile-agent        → Panel Agent Mobile Next.js
api.sendbid.app                 → FastAPI (/api/*, /ws/*)
```

Ou avec sous-domaines dédiés (recommandé pour la sécurité — CSP + cookies isolés) :

```
sendbid.app                     → Portail
send.sendbid.app                → Site Sendbid
pay.sendbid.app                 → Site Paybid
admin.sendbid.app               → Panel Admin
super.sendbid.app               → Panel SuperAdmin
partner.sendbid.app             → Panel Partenaire
agency.sendbid.app              → Panel Agence
agent.sendbid.app               → Panel Agent Mobile
api.sendbid.app                 → API FastAPI
ws.sendbid.app                  → WebSocket dédié (Redis-backed)
```

### 6.2 Structure des routes internes Next.js (panels)

Exemple pour `/admin` :

```
app/
├── layout.tsx                  Auth + sidebar
├── page.tsx                    Dashboard KPIs
├── users/
│   ├── page.tsx                Liste + recherche + filtres
│   ├── [id]/page.tsx           Fiche user
│   └── [id]/edit/page.tsx      Édition
├── agents/
│   ├── page.tsx                Liste agents
│   └── [id]/moderate/page.tsx  Modération
├── transfers/
│   ├── page.tsx                Liste transferts
│   └── [id]/page.tsx           Fiche + actions
├── wallets/
│   ├── page.tsx                Liste wallets
│   └── [id]/adjust/page.tsx    Ajustement
├── kyc/
│   ├── page.tsx                File d'attente
│   └── [id]/review/page.tsx    Review
├── disputes/
│   └── page.tsx
├── audit/
│   └── page.tsx
├── exports/
│   └── page.tsx                Export CSV
└── settings/
    └── page.tsx                Préférences perso
```

Le pattern est **répété** pour chaque panel avec les sections adaptées au rôle.

---

## 7. Wireframes / Structure des pages

### 7.1 Layout général des panels

```
┌─────────────────────────────────────────────────────────────────┐
│  🅢 SENDBID Panel Admin              🔔 3   👤 admin@sendbid.app │  ← Topbar
├────────────┬────────────────────────────────────────────────────┤
│            │                                                     │
│ 📊 Dashboard│  ┌──────────────────────────────────────────┐   │
│ 👥 Users   │  │           BREADCRUMB + TITRE               │   │
│ 👨 Agents   │  ├──────────────────────────────────────────┤   │
│ 💸 Transfers│  │                                            │   │
│ 💳 Wallets │  │           CONTENU PRINCIPAL                │   │
│ 🛡️ KYC     │  │  (tables, formulaires, graphiques)         │   │
│ ⚡ Auctions│  │                                            │   │
│ ⚖️ Disputes│  │                                            │   │
│ 📜 Audit   │  │                                            │   │
│ 📥 Exports │  │                                            │   │
│            │  └──────────────────────────────────────────┘   │
│ ⚙️ Réglages│                                                     │
│ 🚪 Sortir  │                                                     │
└────────────┴────────────────────────────────────────────────────┘
```

### 7.2 Wireframe Dashboard Admin

```
┌── STATS RANGÉE 1 ──────────────────────────────────────────────┐
│ [Users: 1247]   [Agents: 68]   [Transfers today: 342]         │
│  ↑ +12 (24h)     ↑ +2         ↑ +58 vs hier                    │
└────────────────────────────────────────────────────────────────┘

┌── STATS RANGÉE 2 ──────────────────────────────────────────────┐
│ [Volume €: 78k]  [Disputes: 6]  [KYC en attente: 12]           │
└────────────────────────────────────────────────────────────────┘

┌── GRAPHE ─────────────────────────────┬── ALERTES ─────────────┐
│  📈 Volume EUR / 30 jours              │ ⚠️ 2 transferts frozen │
│  (courbe interactive)                  │ ⚠️ Agent M. Diop KO    │
│                                        │ 🔔 3 KYC > 48h attente │
└────────────────────────────────────────┴────────────────────────┘

┌── TABLE : Derniers transferts ─────────────────────────────────┐
│  ID    │ Expéditeur │ Destination │ Montant │ Statut  │ Actions │
│  ...   │ ...        │ SN Dakar    │ 250 €   │ 🔵 BID  │ [Voir]  │
└────────────────────────────────────────────────────────────────┘
```

### 7.3 Wireframe Panel Partenaire (spécifique zone)

```
┌── HEADER ZONE ──────────────────────────────────────────────────┐
│  🌍 Zone : Sénégal + Mali    │ 🏦 42 agences   👥 128 agents   │
└─────────────────────────────────────────────────────────────────┘

┌── CARTE INTERACTIVE ────────────┬── FILE VALIDATION ─────────────┐
│  🗺️ Sénégal + Mali              │ Dossiers en attente : 5        │
│  (agents géolocalisés)          │ • Agence M. Ndiaye — Thiès    │
│  🟢 disponibles                  │   [Valider] [Rejeter]         │
│  🔴 hors ligne                   │ • Agent mobile Sow — Dakar    │
│                                 │   [Valider] [Rejeter]         │
└─────────────────────────────────┴────────────────────────────────┘

┌── PERFORMANCE ZONE ─────────────────────────────────────────────┐
│  📊 Volume € 30j : 245 000 €  (part Partenaire : 4 200 €)      │
│  🏆 Classement : 3ᵉ sur 12 Partenaires                          │
└─────────────────────────────────────────────────────────────────┘
```

### 7.4 Wireframe Panel Agence

```
┌── FONDS DE CAISSE CONSOLIDÉ ────────────────────────────────────┐
│  💰 Total : 3 250 000 XOF (≈ 4 950 €)                          │
│  ├─ Guichet 1 : 1 200 000 XOF  🟢                              │
│  ├─ Guichet 2 :   800 000 XOF  🟢                              │
│  └─ Guichet 3 : 1 250 000 XOF  🟡 (< 25% capacité)             │
└─────────────────────────────────────────────────────────────────┘

┌── ACTIONS RAPIDES ──────────────────────────────────────────────┐
│  [💰 Encaisser client]  [💸 Décaisser client]                  │
│  [📥 Recharger caisse]  [🏦 Règlement au siège]                 │
│  [📊 Rapport journée]   [⚙️ Guichets]                           │
└─────────────────────────────────────────────────────────────────┘

┌── ENCHÈRES DISPONIBLES (zone : Dakar) ──────────────────────────┐
│  #1234 · 300 € · Guédiawaye · 3.2 km · [Placer offre]          │
│  #1235 · 150 € · Rufisque   · 12 km   · [Placer offre]         │
└─────────────────────────────────────────────────────────────────┘
```

### 7.5 Wireframe Panel Agent Mobile

```
┌── MON STATUT ───────────────────────────────────────────────────┐
│  🟢 En ligne (tap pour basculer hors ligne)                    │
│  💰 Float : 250 000 XOF (383 €)  · Capacité 500 000            │
│  ⭐ 4.7  · Missions total : 214   · [🥇 OR ▲]                   │
└─────────────────────────────────────────────────────────────────┘

┌── MISSIONS DISPONIBLES (rayon 15 km) ───────────────────────────┐
│  #4521 · 200 € · Almadies · 2 km · 15 min ETA · [Enchérir]     │
│  #4522 · 350 € · Yoff     · 8 km · 30 min ETA · [Enchérir]     │
└─────────────────────────────────────────────────────────────────┘

┌── EN COURS ─────────────────────────────────────────────────────┐
│  #4519 · M. Fall → M. Ndiaye · READY_FOR_PICKUP · [Chat] [Scan]│
└─────────────────────────────────────────────────────────────────┘

┌── GAINS ────────────────────────────────────────────────────────┐
│  Aujourd'hui : 12 € · Semaine : 89 € · Mois : 340 €            │
└─────────────────────────────────────────────────────────────────┘
```

---

## 8. Plan de déploiement générique

### 8.1 Prérequis serveur

```bash
# VPS type recommandé
CPU:         4 vCPU (Intel Xeon Cascade Lake ou +)
RAM:         16 GB
Disque:      200 GB NVMe SSD
Bande pass.: 500 Mbps illimité
OS:          Ubuntu 24.04 LTS
```

### 8.2 Stack Docker Compose (extrait)

Un exemple `docker-compose.yml` **sans identifiants réels** — les secrets sont injectés depuis Dokploy vault ou `.env` non commité :

```yaml
version: "3.8"

x-common-env: &common-env
  TZ: Europe/Paris
  LANG: fr_FR.UTF-8

services:
  traefik:
    image: traefik:v3.1
    command:
      - "--api.insecure=false"
      - "--providers.docker=true"
      - "--entrypoints.web.address=:80"
      - "--entrypoints.websecure.address=:443"
      - "--certificatesresolvers.le.acme.tlschallenge=true"
      - "--certificatesresolvers.le.acme.email=${ACME_EMAIL}"
      - "--certificatesresolvers.le.acme.storage=/acme.json"
    ports: ["80:80", "443:443"]
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - traefik_certs:/acme.json

  portal:
    build: ./portal
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.portal.rule=Host(`sendbid.app`)"
      - "traefik.http.routers.portal.tls.certresolver=le"

  panel-admin:
    build: ./panels/admin
    labels:
      - "traefik.http.routers.admin.rule=Host(`admin.sendbid.app`)"
      - "traefik.http.routers.admin.tls.certresolver=le"
    environment:
      <<: *common-env
      NEXT_PUBLIC_API_URL: "https://api.sendbid.app"

  # ... panel-super, panel-partner, panel-agency, panel-agent identiques

  api:
    build: ./backend
    environment:
      MONGO_URL: "mongodb://mongo:27017/sendfloo"
      REDIS_URL: "redis://redis:6379/0"
      JWT_SECRET_FILE: /run/secrets/jwt_secret
      STRIPE_KEY_FILE: /run/secrets/stripe_key
    secrets:
      - jwt_secret
      - stripe_key
    depends_on: [mongo, redis, minio, rabbitmq]
    labels:
      - "traefik.http.routers.api.rule=Host(`api.sendbid.app`)"

  mongo:
    image: mongo:7
    volumes: [mongo_data:/data/db]
    command: mongod --replSet rs0 --bind_ip_all

  redis:
    image: redis:7-alpine
    command: redis-server --save 60 1 --requirepass-file /run/secrets/redis_pass
    secrets: [redis_pass]

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER_FILE: /run/secrets/minio_user
      MINIO_ROOT_PASSWORD_FILE: /run/secrets/minio_pass
    secrets: [minio_user, minio_pass]
    volumes: [minio_data:/data]

  rabbitmq:
    image: rabbitmq:3.13-management-alpine

  meilisearch:
    image: getmeili/meilisearch:latest

volumes:
  traefik_certs:
  mongo_data:
  minio_data:

secrets:
  jwt_secret: {external: true}
  stripe_key: {external: true}
  redis_pass: {external: true}
  minio_user: {external: true}
  minio_pass: {external: true}
```

### 8.3 Variables d'environnement (structure `.env.example`)

⚠️ **Aucune valeur réelle ne doit être commitée** — utiliser `.env.example` comme squelette :

```bash
# --- Common ---
ENVIRONMENT=production
ACME_EMAIL=devops@sendbid.app

# --- Backend ---
JWT_SECRET_KEY=CHANGE_ME
MONGO_URL=mongodb://mongo:27017/sendfloo
REDIS_URL=redis://:CHANGE_ME@redis:6379/0
STRIPE_SECRET_KEY=sk_live_CHANGE_ME
STRIPE_WEBHOOK_SECRET=whsec_CHANGE_ME
TWILIO_ACCOUNT_SID=AC_CHANGE_ME
TWILIO_AUTH_TOKEN=CHANGE_ME
RESEND_API_KEY=re_CHANGE_ME

# --- Frontend panels ---
NEXT_PUBLIC_API_URL=https://api.sendbid.app
NEXT_PUBLIC_WS_URL=wss://api.sendbid.app
NEXT_PUBLIC_MAPS_KEY=CHANGE_ME
NEXTAUTH_SECRET=CHANGE_ME
NEXTAUTH_URL=https://admin.sendbid.app

# --- Mobile app (EAS) ---
EXPO_PUBLIC_BACKEND_URL=https://api.sendbid.app
EXPO_PUBLIC_APP_VARIANT=sendbid  # ou paybid

# --- MinIO ---
MINIO_ROOT_USER=CHANGE_ME
MINIO_ROOT_PASSWORD=CHANGE_ME
```

### 8.4 Script d'initialisation (post-deploy)

Exemple `scripts/init_platform.sh` :

```bash
#!/bin/bash
set -e

echo "🚀 Initialisation SENDFLOO..."

# 1. MongoDB : replica set
docker exec mongo mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'mongo:27017'}]})"

# 2. Créer indexes clés
docker exec mongo mongosh sendfloo --eval "
  db.users.createIndex({email:1},{unique:true});
  db.users.createIndex({phone:1},{unique:true, sparse:true});
  db.transfers.createIndex({user_id:1, status:1});
  db.agents.createIndex({parent_agent_id:1});
  db.admin_audit_log.createIndex({created_at:-1});
"

# 3. Seed compte SuperAdmin initial
docker exec api python -m scripts.seed_superadmin

# 4. Créer buckets MinIO
docker exec minio mc mb local/kyc-docs local/avatars local/invoices

# 5. Configurer MeiliSearch
docker exec meilisearch curl -X POST 'http://localhost:7700/indexes' -H "Authorization: Bearer $MEILI_KEY" -d '{"uid":"users","primaryKey":"id"}'

echo "✅ Initialisation terminée."
```

### 8.5 Monitoring et backups

```bash
# Backup MongoDB horaire vers S3 Wasabi
0 * * * * docker exec mongo mongodump --archive | restic backup --stdin --stdin-filename mongo-$(date +\%Y\%m\%d\%H).archive

# Backup MinIO quotidien
0 3 * * * docker exec minio mc mirror local s3-wasabi/sendfloo-backup/$(date +\%Y-\%m-\%d)/

# Health check API (Uptime Kuma / Cronitor)
*/5 * * * * curl -f https://api.sendbid.app/api/health || alert
```

---

## 9. Incohérences logiques détectées et solutions

### 9.1 ⚠️ Conflit Partenaire vs Admin sur modération d'agences

**Description** :
Le rôle Admin est décrit comme ayant "droits complets sur tous les acteurs" et le Partenaire "gère les agences de sa zone". Sans clarification, deux opérateurs (Admin + Partenaire local) peuvent modifier le même dossier au même moment.

**Solution proposée** :
- Séparer les **échelons de validation KYC** :
  - Tier 0 (basique) : automatique
  - Tier 1 (identité) : validé par Partenaire OU Admin (indifférent)
  - Tier 2 (agent/agence pro) : validé par Partenaire ; peut être revu par Admin
  - Tier 3 (haute confiance, KYB fort) : Admin obligatoire ; peut être demandé par Partenaire
- **Verrou optimiste** en base : chaque document a un `version` incrémenté, une écriture avec version obsolète échoue et force un refresh
- Un Admin peut **override** une décision Partenaire, mais **avec obligation d'audit + notification au Partenaire**

### 9.2 ⚠️ Chevauchement de zones Partenaires

**Description** :
Si 2 Partenaires prétendent à la même zone (ex : "Dakar"), à qui revient un nouvel agent qui s'y inscrit ?

**Solution proposée** :
- **Exclusivité territoriale par défaut** : une zone n'est jamais dans `partner_zones` de 2 Partenaires actifs simultanément
- Contrainte MongoDB : index unique sur `(partner_zones[], status: "active")`
- **Cas de partage volontaire** (ex : ville avec 2 Partenaires historiques) → champ `partner_zone_shared: true` + règle de round-robin ou attribution manuelle par Admin lors de la création du dossier

### 9.3 ⚠️ Agent mobile — statut hybride

**Description** :
Un agent mobile peut être "indépendant" ou "rattaché à une agence". Que se passe-t-il si un agent rattaché veut passer indépendant, ou si l'agence-mère est suspendue ?

**Solution proposée** :
- Champ `agent_type: "own" | "linked"` + `parent_agent_id: string | null`
- **Migration linked → own** : demande soumise à Partenaire zone (approbation ≥ 24h)
- **Cas agence suspendue** : les agents linked sont automatiquement basculés en `agent_type: "own_pending"` (peuvent continuer à travailler mais leur commission passe temporairement au taux "indépendant" jusqu'à validation Partenaire)

### 9.4 ⚠️ Litiges à arbitrer par Partenaire — mais si dispute cross-zone ?

**Description** :
"Le Partenaire arbitre les litiges locaux". Mais un transfert France → Sénégal implique un expéditeur en France (potentiellement pas dans une zone Partenaire) et un agent au Sénégal.

**Solution proposée** :
- Règle : la **zone de l'agent qui a exécuté** détermine le Partenaire arbitre
- Le Partenaire peut résoudre les litiges où **au moins l'une des 2 parties** est dans sa zone
- Si les 2 parties sont dans des zones Partenaires différentes → escalade automatique à un Admin
- Bouton "Escalader Admin" toujours disponible côté Partenaire (si complexe)

### 9.5 ⚠️ Sous-Partenaires (réseau commercial d'un Partenaire)

**Description** :
"Le Partenaire peut constituer son propre réseau commercial" — cela crée une hiérarchie de 2ᵉ niveau qui complique les permissions.

**Solution proposée** :
- Introduire un rôle `sub_partner` avec `parent_partner_id`
- Un Sub-Partner a les mêmes droits que le Partenaire parent **restreints à un sous-ensemble de zones/agences** défini par le parent
- Sur toutes les actions du Sub-Partner, le Partenaire parent conserve un **droit de regard** (audit log + notification) et peut **révoquer** unilatéralement
- Cette hiérarchie est **plafonnée à 2 niveaux** (pas de sub-sub-partner) pour éviter la dérive

### 9.6 ⚠️ Admin peut-il voir la marge Partenaire ?

**Description** :
Non explicité dans la spec. Un Admin est un opérateur salarié SENDFLOO ; un Partenaire est un franchisé. Faut-il que l'Admin voie les revenus commerciaux du Partenaire ?

**Solution proposée** :
- **Oui pour Admin** (support, litige, vérification), **oui pour SuperAdmin**, **non pour un autre Partenaire**
- Ajouter un champ `partner_confidential: true` sur les données commercialement sensibles (rémunération, contrat commission %) — visibles Admin+SuperAdmin seulement

### 9.7 ⚠️ SuperAdmin unique ou multiple ?

**Description** :
Le rôle "niveau d'autorisation le plus élevé" laisse penser à un rôle unique. Mais en pratique, il faut au moins 2 SuperAdmin (pour couverture 24/7 + succession).

**Solution proposée** :
- Rôle **SuperAdmin multi-instance** (max 3 configurable)
- Toute action **destructive irréversible** (suppression user/transfert, rotation de secret global) nécessite **2 SuperAdmin sur 3** (validation à 2 clés / "4-eyes principle")
- Traçabilité complète : chaque SuperAdmin voit qui a validé quoi

### 9.8 ⚠️ Agent mobile — indépendance opérationnelle vs conformité fiscale

**Description** :
Un agent mobile "indépendant" opère "pour son propre compte" — mais est-il déclaré fiscalement ? Ses commissions doivent-elles être fiscalisées par SENDFLOO ou par lui ?

**Solution proposée** :
- L'agent doit fournir un **numéro d'entreprise / SIRET / NINEA** lors du KYC Tier 2
- SENDFLOO fournit une **facture agrégée mensuelle** (justificatif commissions perçues)
- L'agent est responsable de sa déclaration fiscale locale (précisé dans les CGU)
- Ajouter un champ `tax_id` obligatoire pour role=agent

---

## 10. Roadmap de mise en œuvre

### Phase 1 — Fondations (fait)
- ✅ Apps mobiles Sendbid + Paybid livrées (iOS + Android)
- ✅ Backend FastAPI avec endpoints core (auth, transferts, wallets, KYC, agents)
- ✅ Panels HTML basiques (`/api/web/{admin,superadmin,agency,partner,agent,superagent}`)
- ✅ Seeder DB massif (~172 users, ~64 agents, ~414 transferts)
- ✅ Export CSV filtré (transferts + users)
- ✅ Audit log immuable

### Phase 2 — Sites publics (4 semaines)
- 🔲 Portail Next.js `/`
- 🔲 Site Sendbid `/sendbid` avec calculateur temps réel
- 🔲 Site Paybid `/paybid` avec simulateur revenus
- 🔲 SEO, blog, i18n FR/EN

### Phase 3 — Panels web natifs (6-8 semaines)
- 🔲 Migration des panels HTML vers Next.js 15 + shadcn/ui + Tremor
- 🔲 Auth NextAuth.js sessions cookies
- 🔲 Tableaux TanStack + graphes Recharts
- 🔲 CSRF double-submit
- 🔲 Recherche universelle MeiliSearch

### Phase 4 — Consolidation permissions (2 semaines)
- 🔲 Implémentation matrice permissions (§5.2) via middleware FastAPI
- 🔲 Verrou optimiste (`version` field) sur documents partagés
- 🔲 Rôle `sub_partner`
- 🔲 Validation 4-eyes pour SuperAdmin

### Phase 5 — Observabilité (2 semaines)
- 🔲 Grafana + Prometheus + Loki
- 🔲 Sentry frontend + backend
- 🔲 Uptime Kuma + alerting Telegram/Slack

### Phase 6 — Conformité (variable selon pays)
- 🔲 Rapport BCEAO (WAEMU) trimestriel automatisé
- 🔲 Rapport BCE (Belgique / EU) mensuel
- 🔲 Anti-blanchiment (AML) — intégration Sanctions List (OFAC, UE, ONU)
- 🔲 Certification PCI-DSS SAQ-A (Stripe assure Level 1)

---

## 📋 Récapitulatif visuel des livrables

| # | Livrable                                    | Statut         |
|---|---------------------------------------------|----------------|
| 1 | Architecture applicative complète           | ✅ Documentée  |
| 2 | Modèle de données + collections MongoDB     | ✅ Documentée  |
| 3 | Matrice de permissions 7-rôles × 15-actions | ✅ Documentée  |
| 4 | Wireframes par panel                        | ✅ Documentés  |
| 5 | Structure des routes URL                    | ✅ Documentée  |
| 6 | Plan de déploiement Dokploy générique       | ✅ Documenté   |
| 7 | 8 incohérences détectées + solutions        | ✅ Résolues    |
| 8 | Roadmap 6 phases                             | ✅ Établie     |

---

## 🎯 Recommandations finales de l'équipe

1. **Prioriser Phase 3 (panels web natifs Next.js)** — les panels HTML actuels sont suffisants pour l'usage interne mais deviendront un frein pour grossir (300 Partenaires + 5 000 agents)
2. **Séparer les sous-domaines** dès la Phase 2 pour isoler les cookies de session et les CSP par panel — sécurité + isolation
3. **Formaliser le processus 4-eyes** pour les actions SuperAdmin destructives dès le go-live production
4. **Documenter juridiquement** le statut de sous-Partenaires (§9.5) avant de le proposer en production
5. **Automatiser le KYB (Know-Your-Business)** pour agences via intégration Kompass/Pappers/RegulaForensics — supprime 80% du travail Partenaire manuel

---

*Document rédigé par l'équipe ingénierie SENDFLOO — 22/09/2026*
*Contact : `architecture@sendbid.app`*
