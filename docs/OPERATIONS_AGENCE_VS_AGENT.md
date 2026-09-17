# Opérations Paybid — Agence vs Agent Mobile

> **Date** : 17/09/2026
> **Source** : Audit du code (`/app/backend/routers/agent/`, `/app/backend/routers/agent_float.py`, `/app/frontend/app/paybid/`)
> **Portée** : Toutes les opérations fonctionnelles implémentées dans le produit à ce jour.

---

## 📖 Rappel des rôles

| Rôle backend                             | Description                                                                                          | Environnement                        |
|------------------------------------------|------------------------------------------------------------------------------------------------------|--------------------------------------|
| `role = agent`, `agent_type = own`       | **Agent mobile individuel** — personne physique opérant via son entreprise personnelle, mobile      | App Paybid + Panel `/api/web/agent` |
| `role = agent`, `agent_type = super_agent` | **Agence** — établissement physique disposant de plusieurs guichets fixes et de plusieurs caisses    | App Paybid + Panel `/api/web/agency` |
| `role = agent_admin`                     | **Manager d'agence côté siège** — encadre une flotte d'agences (variante admin plateforme)          | Panel `/api/web/agency`             |

L'agence dispose de sous-comptes (les guichets/caisses) rattachés par `parent_agent_id`. Un agent mobile est autonome et n'a pas de sous-comptes.

---

## 1️⃣ Enrôlement / Onboarding

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                       | Écran frontend                          |
|--------------------------------------------------------|:--------:|:---------------:|----------------------------------------|-----------------------------------------|
| Inscription agent (avec choix `agent_type`)            |   ✅     |       ✅        | `POST /agent/signup`                   | `/paybid/signup.tsx`                    |
| Connexion Paybid                                       |   ✅     |       ✅        | `POST /auth/login`                     | `/paybid/login.tsx`                     |
| Consulter la liste des super-agents publics (rattachement) | ✅   |       ✅        | `GET /agent/super-agents/public`       | Sélection lors du signup                |
| Consulter mon profil agent complet                     |   ✅     |       ✅        | `GET /agent/me`                        | `/paybid/(tabs)/profile.tsx`            |
| Activer/désactiver la disponibilité (EN LIGNE / HORS LIGNE) | ✅  |       ✅        | `POST /agent/availability`             | `/paybid/(tabs)/index.tsx` (toggle)     |
| Modération / activation par un administrateur          |   ✅     |       ✅        | `POST /admin/agents/moderate`          | Panel Admin (`/api/web/admin/agents`)   |

---

## 2️⃣ Réception & Distribution des transferts

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                                | Écran frontend                          |
|--------------------------------------------------------|:--------:|:---------------:|-------------------------------------------------|-----------------------------------------|
| Voir les enchères disponibles en temps réel            |   ✅     |       ✅        | `GET /agent/auctions`                           | `/paybid/(tabs)/auctions.tsx`           |
| Placer une offre (bid) sur un transfert                |   ✅     |       ✅        | `POST /agent/auctions/{transfer_id}/bid`        | `/paybid/(tabs)/auctions.tsx`           |
| Voir mes transferts / missions attribués               |   ✅     |       ✅        | `GET /agent/transfers`                          | `/paybid/(tabs)/transfers.tsx`          |
| Démarrer une livraison / pickup                        |   ✅     |       ✅        | `POST /agent/transfers/{transfer_id}/start`     | `/paybid/transfer/[id].tsx`             |
| Scanner le bénéficiaire (vérifier code retrait)        |   ✅     |       ✅        | `POST /transfers/verify-code` (partagé)         | `/paybid/scan.tsx`                      |
| Confirmer la remise / valider et encaisser             |   ✅     |       ✅        | `POST /agent/transfers/{transfer_id}/complete`  | `/paybid/transfer/[id].tsx` / scan      |
| Chat 3-parties avec l'expéditeur et le bénéficiaire    |   ✅     |       ✅        | WS `/chat/{transfer_id}` (partagé)              | `/paybid/transfer/[id].tsx` → chat      |

> 💡 **Distinction pratique** : l'agence répartit ses missions en interne entre ses guichets ; l'agent mobile traite ses missions seul.

---

## 3️⃣ Opérations de caisse (encaissement / décaissement / déclaration)

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                       | Écran frontend                                        |
|--------------------------------------------------------|:--------:|:---------------:|----------------------------------------|-------------------------------------------------------|
| Déclarer un approvisionnement (nouvelle entrée espèces)|   ✅     |       ✅        | `POST /agent/float/declare`            | `/paybid/cash.tsx` / `/paybid/float.tsx`              |
| Consulter le solde de caisse (fonds de caisse / float) |   ✅     |       ✅        | `GET /agent/float`                     | `/paybid/(tabs)/index.tsx`, `/paybid/float.tsx`       |
| Consulter les mouvements de caisse détaillés           |   ✅     |       ✅        | `GET /agent/float/movements`           | `/paybid/movements.tsx`, `/paybid/(tabs)/account.tsx` |
| **Encaisser** — recharger le compte d'un client        |   ✅     |       ❌        | `POST /agent/agency/cashin`            | `/paybid/agency/cashin.tsx`                           |
| **Décaisser** — payer un retrait ou un transfert client|   ✅     |       ❌        | `POST /agent/agency/cashout`           | `/paybid/agency/cashout.tsx`                          |

> 🏦 **Exclusif Agence** : les opérations d'encaissement/décaissement client au comptoir sont réservées aux guichets d'agence (les agents mobiles n'ont pas de comptoir fixe pour recevoir les clients).

---

## 4️⃣ Gestion des guichets / sous-caisses — 🏦 AGENCE UNIQUEMENT

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                          | Écran frontend                          |
|--------------------------------------------------------|:--------:|:---------------:|-------------------------------------------|-----------------------------------------|
| Lister toutes les caisses/sous-agents de l'agence      |   ✅     |       ❌        | `GET /agent/agency/cashboxes`             | `/paybid/(tabs)/account.tsx`, `/paybid/agency-ops.tsx` |
| Consulter le détail d'une caisse spécifique            |   ✅     |       ❌        | `GET /agent/agency/cashboxes/{cashbox_id}`| `/paybid/cashbox/[id].tsx`              |
| Voir les opérations consolidées de tous les guichets   |   ✅     |       ❌        | `GET /agent/agency/operations`            | `/paybid/agency-ops.tsx`                |
| Piloter les guichets depuis un tableau de bord web     |   ✅     |       ❌        | Panel `/api/web/agency/guichets`          | `/api/web/agency/guichets`              |
| Voir les opérations réseau depuis le web               |   ✅     |       ❌        | Panel `/api/web/agency/operations`        | `/api/web/agency/operations`            |

> 🚫 **Non disponible pour l'agent mobile** : un agent mobile n'a pas de sous-caisses par définition — il est lui-même la « caisse ».

---

## 5️⃣ Recharge & Règlement avec le siège

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                       | Écran frontend                          |
|--------------------------------------------------------|:--------:|:---------------:|----------------------------------------|-----------------------------------------|
| Demander une recharge de caisse (virement bancaire)    |   ✅     |       ✅        | `POST /agent/cash-recharge`            | `/paybid/cash-recharge.tsx`             |
| Demander une recharge par dépôt espèces au siège       |   ✅     |       ✅        | `POST /agent/cash-recharge`            | `/paybid/cash-recharge.tsx`             |
| Demander une facilité / encours (loan)                 |   ✅     |       ✅        | `POST /agent/loan-request`             | `/paybid/loan-request.tsx`              |
| Règlement au siège (reverser le fonds de caisse)       |   ✅     |       ✅        | `POST /agent/float/settle`             | `/paybid/float.tsx`                     |

> 💡 Ces opérations ont été renommées dans l'UI en français financier : "Règlement au siège", "Fonds de caisse", "Déclaration d'espèces".

---

## 6️⃣ Fidélité, Niveaux & Gains

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                       | Écran frontend                          |
|--------------------------------------------------------|:--------:|:---------------:|----------------------------------------|-----------------------------------------|
| Consulter mes gains / commissions cumulées             |   ✅     |       ✅        | `GET /agent/earnings`                  | `/paybid/(tabs)/earnings.tsx`           |
| Retirer mes gains vers un wallet ou compte bancaire    |   ✅     |       ✅        | `POST /wallet/withdraw` (partagé)      | `/paybid/(tabs)/account.tsx` → earnings |
| Voir mon dashboard : missions, note moyenne, gains 7j  |   ✅     |       ✅        | `GET /agent/dashboard`                 | `/paybid/(tabs)/index.tsx`              |
| Consulter mon **niveau d'agent** (Bronze/Argent/Or/Platine) | ✅  |       ✅        | (dérivé de `rating` + `transfers_count`)| Badge sur profil + cartes d'offres      |
| Animation level-up lorsqu'un palier est franchi        |   ✅     |       ✅        | (client uniquement, AsyncStorage)      | Badge pulse + "NEW" rouge               |

---

## 7️⃣ Chat & Communication

| Opération                                              | Agence 🏦 | Agent mobile 🚶 | Endpoint backend                       | Écran frontend                          |
|--------------------------------------------------------|:--------:|:---------------:|----------------------------------------|-----------------------------------------|
| Chat 3-parties (Expéditeur / Agent / Bénéficiaire)     |   ✅     |       ✅        | `WS /chat/{transfer_id}`               | `/paybid/transfer/[id].tsx` → chat      |
| Support Paybid (chat interne)                          |   ✅     |       ✅        | `/api/support/*`                       | `/paybid/support-chat` (route partagée) |

---

## 8️⃣ Reporting côté panel web

| Panel HTML                                             | Agence 🏦 | Agent mobile 🚶 | Chemin                                 |
|--------------------------------------------------------|:--------:|:---------------:|----------------------------------------|
| Tableau de bord agent (missions, gains, float)         |   ❌     |       ✅        | `/api/web/agent`                       |
| Enchères disponibles                                   |   ❌     |       ✅        | `/api/web/agent/auctions`              |
| Mes transferts                                         |   ❌     |       ✅        | `/api/web/agent/transfers`             |
| Mon fonds de caisse                                    |   ❌     |       ✅        | `/api/web/agent/float`                 |
| Mes gains cumulés                                      |   ❌     |       ✅        | `/api/web/agent/earnings`              |
| Dashboard agence + KPIs consolidés                     |   ✅     |       ❌        | `/api/web/agency`                      |
| Liste des guichets rattachés                           |   ✅     |       ❌        | `/api/web/agency/guichets`             |
| Opérations en/sortie du réseau                         |   ✅     |       ❌        | `/api/web/agency/operations`           |
| Transferts du réseau                                   |   ✅     |       ❌        | `/api/web/agency/transfers`            |

---

## 🔑 Récapitulatif — Ce qui différencie l'Agence de l'Agent mobile

### ✅ Exclusivités Agence
1. **Guichets multiples** — chaque agence pilote plusieurs sous-caisses (`parent_agent_id`)
2. **Encaissement client au comptoir** — `POST /agent/agency/cashin`
3. **Décaissement client au comptoir** — `POST /agent/agency/cashout`
4. **Vue consolidée des opérations** de tous les guichets
5. **Détail par cashbox individuel** — piloter chaque guichet séparément
6. **Panel web agence** avec dashboard multi-caisses

### ✅ Exclusivités Agent mobile
1. **Mobilité géographique** — pas rattaché à un point fixe (distance calculée en temps réel dans les enchères)
2. **Panel web agent individuel** — dashboard simplifié adapté à une seule personne
3. **Autonomie complète** — pas de reporting vers une agence-mère

### 🔄 Fonctions partagées (mais indépendantes)
- Enchères, offres, missions, chat
- Déclaration espèces, règlement au siège, recharge
- Gains, niveaux Bronze/Argent/Or/Platine
- Onboarding, KYC, disponibilité

---

*Document généré automatiquement à partir de l'audit du code source Paybid — 17/09/2026.*
