# RÉSEAU DE DISTRIBUTION — SENDBID / PAYBID

> Référence : `source/avenant_n1.md` §6 + audit réel (`AUDIT.md` §3-4).

## 1. Schéma du réseau

```mermaid
flowchart TD
  EXT[Régulateurs · Banques · Mobile money · PSP] --- CORE

  subgraph INT["Console interne (univers INTERNE)"]
    CORE[Entreprise agréée]
    SA2[Super Admin]
    CF[Conformité]
    FN[Finance]
    SV[SAV]
    MG[Manager]
  end

  subgraph PB["Univers PAYBID (agents)"]
    P[Partenaire · zone pays/région]
    SA[Super agent · holding ≥1 agence]
    AG[Agence · point fixe]
    GT[Guichet · caisse]
    GTR[Guichetier · opérateur de guichet]
    CO[Agent commerce · commerçant agréé]
    AM[Agent mobile · terrain]
  end

  subgraph SB["Univers SENDBID (clients)"]
    CL[Client · Wallet]
    BF[Bénéficiaire]
  end

  CORE --> P
  P --> SA
  P --> CO
  P --> AG
  SA --> AG
  AG --> GT --> GTR
  AG --> AM
  CO --> AM
  P --> AM

  CORE --> CL
  AG -- "QR dépôt / retrait" --> CL
  CO -- "QR encaissement" --> CL
  AM -- "QR remise" --> CL
  CL --> BF
```

## 2. Niveaux de responsabilité

| Niveau | Acteur | Responsabilité | Responsabilisation (accountability) |
|---|---|---|---|
| 0 | **Entreprise agréée** | Agrément, safeguarding des fonds, conformité globale, politique tarifaire | Envers les régulateurs et la loi |
| 1 | **Partenaire** | Développement et supervision du réseau de sa zone, conformité locale de 1er niveau | Envers l'Entreprise (contrat de zone) |
| 2 | **Super agent** | Gestion de ses agences, consolidation float/reporting | Envers son Partenaire |
| 3 | **Agence / Resp. d'agence** | Opérations comptoir, guichets, float local, encadrement guichetiers et agents mobiles rattachés | Envers son Super agent / Partenaire |
| 4 | **Guichet / Guichetier** | Exécution des opérations de caisse au comptoir, exactitude des montants | Envers le Responsable d'agence |
| 3' | **Agent commerce** | Encaissement/décaissement sur son point de vente | Envers son Partenaire |
| 5 | **Agent mobile** | Missions terrain, remises, encaissements | Envers son parent (agence, commerce ou partenaire) — **parent obligatoire** |
| — | **Client / Bénéficiaire** | Utilisation du service, exactitude de ses données | Envers les CGU |

## 3. Correspondance avec le code actuel — collision résolue

**Constat d'audit (L2)** : la collision `super_agent` redoutée n'existe plus dans
le code actuel. `routers/agent/agency.py` implémente déjà la sémantique de
l'Avenant : `agent_type: super_agent` = **Super Agence / holding** qui crée et
supervise ses agences physiques (`POST /agent/agencies`), chacune avec son
wallet central (`agency_wallets`) et ses guichets (`parent_agent_id`).

| Avenant | Rôle code actuel | Écart / action (L2) |
|---|---|---|
| Partenaire | `partner_admin` + `partner_zones[]` | ✅ aligné |
| **Super agent (holding)** | `agent_type: super_agent` | ✅ **déjà implémenté** — crée ses `agency` (agency.py §390-427) |
| Agence / Resp. d'agence | `agent_type: agency` (`parent_agent_id` → holding) | ✅ déjà implémenté + `agent_admin` (manager) |
| Guichet / Guichetier | `agent_type: guichet` + `controller` (`parent_agent_id` → agence) | ✅ aligné |
| Agent commerce | `agent_type: commerce` | ✅ **ajouté en L2** — `POST/GET /agent/commerces`, caisse propre, scan QR client |
| Agent mobile | `agent` + `agent_type: own` (`parent_agent_id` optionnel à l'inscription) | ✅ champ existant — obligation métier à confirmer (HYPOTHESES H7) |
| Client | utilisateur par défaut | ✅ |
| Interne | `admin`, `super_admin` (+ panels) | 🟡 Conformité/Finance/SAV/Manager à distinguer (L6) |

**Pas de migration de données nécessaire** : la nomenclature existante est
conservée telle quelle, la sémantique étant déjà celle attendue.

## 4. Flux d'argent à travers le réseau

```
Client → (agent: dépôt espèces QR) → float guichet → wallet client
Client → (transfert wallet-first) → escrow → agent PayBid → bénéficiaire
Commissions → réparties sur la chaîne : entreprise > partenaire >
              super agent > agence > guichet/agent (moteur L5)
```
