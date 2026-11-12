# ACTEURS — Inventaire complet de l'écosystème SENDBID / PAYBID

> Référence : `source/avenant_n1.md` §6 + audit `AUDIT.md` §3.
> Univers : **SENDBID** (clients) · **PAYBID** (réseau d'agents) · **INTERNE**
> (console de l'entreprise) · **EXTERNE** (parties tierces).

## 1. Univers SENDBID — les clients

| Acteur | Définition | Fonctions | Droits | Relations |
|---|---|---|---|---|
| **Client (expéditeur)** | Personne physique titulaire d'un Wallet SendBid | Envoyer de l'argent (wallet-first), payer par QR, gérer bénéficiaires, recharger/retirer son wallet, KYC paliers 0-2, réclamations, fidélité/parrainage | Opère sur ses propres données et son wallet uniquement. Aucun accès aux fonctions agent | Lié à des bénéficiaires ; interagit avec les agents PayBid via QR (dépôt/retrait) et les transferts |
| **Bénéficiaire** | Destinataire d'un transfert (client ou non-client) | Recevoir : cash chez agent, wallet mobile, compte bancaire ; confirmer réception | Aucun accès applicatif obligatoire (peut être non-inscrit) | Créé/géré par l'expéditeur |

## 2. Univers PAYBID — le réseau de distribution

| Acteur | Définition | Fonctions | Droits | Hiérarchie |
|---|---|---|---|---|
| **Partenaire** | Opérateur d'une zone géographique (pays/région) — `partner_admin` + `partner_zones[]` | Supervise super agents, agences, commerces et agents mobiles de sa zone ; tableaux de bord zone ; conformité locale de premier niveau | Lecture/gestion limitée à `partner_zones` | Rattachement : Entreprise. Supervise : tout son réseau de zone |
| **Super agent (holding)** | Entité gérant **≥1 agences** — niveau *absent du code actuel* (L2) | Consolidation multi-agences, float global, reporting, ouverture d'agences | Vue consolidée de ses agences uniquement | Sous un Partenaire. Au-dessus des Agences |
| **Responsable d'agence** | Dirigeant d'un point fixe — `agent_admin` (manager) ou `super_agent` actuel | Crée guichets et caisses, affecte les guichetiers, gère le float par guichet, encaissement/décaissement comptoir, supervise agents mobiles rattachés | Gestion de SON agence (scope `agence`) | Sous un Super agent ou Partenaire. Au-dessus des guichets |
| **Guichetier** | Employé derrière un guichet (sous-compte via `parent_agent_id`) | Opère la caisse du guichet : cashin/cashout client, remise de transferts, float guichet | Périmètre = son guichet, identifiants « agence-only », appareil lié | Dans une Agence |
| **Agent commerce** | Commerçant indépendant agréé (boutique, kiosque) — *nouveau type L2* | Encaisse/décaisse pour les clients via QR ; peut rattacherr des agents mobiles | Périmètre = son point de vente | Rattache à un Partenaire (ou agence). Au-dessus de ses agents mobiles |
| **Agent mobile** | Agent de terrain indépendant — `agent` + `agent_type: own\|independent` | Missions/enchères, remise de transferts, encaissements terrain | Périmètre = ses opérations (scope `own`) ; **parent obligatoire** (agence \| commerce \| partenaire) | Sous une Agence, un Commerce ou un Partenaire |

## 3. Univers INTERNE — la Console (H1b)

| Acteur | Définition | Fonctions | Droits |
|---|---|---|---|
| **Super Admin** | Gouvernance plateforme | Gouverne les admins, config système, rôles, pays, agréments | Global — tout, y compris gestion des autres rôles internes |
| **Conformité** | Officer KYC/AML | Valide KYC/KYB, alertes sanctions/PEP, surveillance transactions, blocages, déclarations réglementaires | Validation/blocage ; pas de gestion financière |
| **Finance** | Trésorerie et règlements | Floats réseau, règlements agents, commissions, rapprochements, exports comptables | Lecture financière globale + actions de règlement ; pas de validation KYC |
| **SAV** | Support client/agent | Files de tickets Client ET Agent, escalades vers Manager | Lecture dossiers clients/agents + réponses ; pas d'action financière |
| **Manager** | Supervision opérationnelle | Reçoit les escalades (litiges, float, création d'agence, incidents) | Arbitrage sur les escalades de son périmètre |

## 4. Acteurs EXTERNES

| Acteur | Rôle | Interface |
|---|---|---|
| PSP (Stripe, PayPal, mobile money) | Rails de paiement | API techniques |
| Opérateurs mobile money | Réception/émission wallet mobile | API agrégateurs |
| Banques partenaires | Comptes de garantie (safeguarding), virements | Bancaire |
| Fournisseurs KYC (Didit…) | Vérification d'identité | API |
| Régulateurs | Agrément, supervision, déclarations | Reporting réglementaire |
| Auditeurs | Contrôle | Exports lecture |

## 5. Droits transverses (rappel)

- Un jeton d'un univers **ne peut jamais** appeler une route d'un autre univers
  (`universe` dans le JWT — L1).
- Périmètres (scope) : `own` < `guichet` < `agence` < `zone` < `réseau` < `global`.
- Toute action sensible est journalisée (audit append-only — L1).
