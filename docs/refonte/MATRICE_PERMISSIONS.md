# MATRICE DES PERMISSIONS — rôle × ressource × action

> Actions : L=lire · C=créer · M=modifier · S=supprimer · V=valider · X=exporter · —=aucun
> Scopes : `own` (soi) · `guichet` · `agence` · `zone` · `réseau` · `global`
> Implémentation : `backend/core/permissions.py` (L1) — cette matrice est la
> référence ; le code ne doit pas s'en écarter.

## 1. Univers SENDBID

| Ressource | Client | Bénéficiaire |
|---|---|---|
| Son compte/profil | L M | — |
| Son wallet (solde, historique) | L X | — |
| Transferts (envoyer, suivre, annuler, relancer) | L C M | L (réception) |
| Demandes de paiement (QR) | L C | L (payer) |
| Bénéficiaires | L C M S | — |
| Moyens de paiement (carte…) | L C S | — |
| Réclamations | L C | — |
| Documents KYC | C L (les siens) | — |
| Données d'autres clients | — | — |

## 2. Univers PAYBID

| Ressource | Partenaire (zone) | Super agent (holding) | Resp. agence | Guichetier | Agent commerce | Agent mobile |
|---|---|---|---|---|---|---|
| Son compte | L M | L M | L M | L M | L M | L M |
| Agences | L C† zone | L C† | L (la sienne) | — | — | — |
| Guichets | L zone | L | L C M agence | L (le sien) | — | — |
| Affectation guichetier | — | — | C M agence | — | — | — |
| Float | L zone | L X | L C M agence | L C* guichet | L C* | L* |
| Agents mobiles | L zone | L | L C agence | — | L C | L |
| Encaissement client (QR) | — | — | V | V guichet | V | V* |
| Décaissement client | — | — | V | V guichet | V | V* |
| Missions/enchères | L zone | L | L C agence | — | L | L C own |
| Transferts de sa zone | L X zone | L | L agence | — | L | L own |
| Commissions/gains | L X zone | L X | L agence | L guichet | L | L own |
| Tickets agent | L C zone | L C | L C agence | L C | L C | L C own |
| Création agence (demande) | V zone | C | — | — | — | — |
| Création super agent | — | — | — | — | — | — |
| Données clients hors opération | — | — | — | — | — | — |

† création avec validation Conformité requise · * selon droits opérationnels
du parent (un agent mobile n'encaisse pas au comptoir).

## 3. Console INTERNE

| Ressource | Super Admin | Conformité | Finance | SAV | Manager |
|---|---|---|---|---|---|
| Utilisateurs (tous) | L C M S V X | L V (KYC) | L | L | L |
| Rôles internes | L C M S | — | — | — | — |
| KYC/KYB dossiers | L X | L V X | — | L | L V |
| Alertes sanctions/PEP | L | L C V X | — | — | L |
| Wallets / soldes | L X | L | L M X | L | L |
| Floats réseau | L X | — | L M V X | — | L V |
| Commissions (config) | L C M | — | L M X | — | — |
| Pays (table régulatoire) | L C M | L V | — | — | — |
| Tickets Client | L X | — | — | L C M | L V |
| Tickets Agent | L X | — | — | L C M | L V |
| Escalades | L | — | — | C | L V M |
| Journal d'audit | L X | L X | L X | L | L X |
| Exports réglementaires | — | C X | C X | — | — |
| Config système | C M | — | — | — | — |

## 4. Règles d'application (serveur)

1. `universe` du jeton ∈ {`sendbid`, `paybid`, `interne`} — un jeton d'un
   univers est refusé sur les routes d'un autre univers.
2. `scope` ∈ {`own`, `guichet`, `agence`, `zone`, `réseau`, `global`} —
   l'accès est borné au scope du rôle.
3. Hiérarchie réseau : un acteur ne voit/gère que sa sous-branche
   (`parent_id` chaîné).
4. Toute action V/M/S sensible → entrée dans le journal d'audit append-only.
5. Tests négatifs obligatoires : guichetier ≠ créer guichet ; agent sans
   parent refusé ; token paybid refusé sur route sendbid ; partenaire hors
   zone refusé.
