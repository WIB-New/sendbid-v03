# RAPPORT FINAL — Refonte SENDBID / PAYBID (branche `main-V2`)

> Date : 2026-11-13 — Exécuté sur la base réelle du dépôt (FastAPI + MongoDB + Expo RN),
> pas sur la stack supposée par le méta-prompt (Django + PostgreSQL, voir HYPOTHESES).

## 1. Résumé exécutif

La refonte a été exécutée **en delta** sur l'existant, conformément à la règle
« cartographier avant de toucher » (P0 du dossier). Constat majeur de l'audit :
le dépôt était déjà bien plus avancé que le dossier ne le supposait — univers
PayBid séparé, 5 panels web en production, hiérarchie holding→agence→guichet
fonctionnelle, QR signés HMAC à usage unique, paliers KYC. Les lots livrés
comblent les **vrais écarts** : RBAC par univers, registre pays + blocages
sanctions, moteur de commissions paramétré, contrat d'interface QR versionné
avec consentement client, console interne (Conformité/Finance/SAV/Manager/
Guichetier), installation directe honnête + PWA iOS, files de réclamations
séparées client/agent.

**9 lots livrés en commits atomiques** sur `main-V2`, chacun testé par
compilation + validation fonctionnelle ciblée.

## 2. Travail par phase

### Phase 0 — Audit et cadrage ✅
Dossier `docs/refonte/` : sources (Avenant n°1 + Prompt Master corrigé),
`AUDIT.md`, `TRACABILITE.md`, `HYPOTHESES.md`. Erreur de stack du prompt
(Django/PostgreSQL) corrigée avant tout code — commit `6dc97366`.

### Phase 2 — Acteurs, réseau, matrice ✅
`ACTEURS.md`, `RESEAU_DISTRIBUTION.md`, `MATRICE_PERMISSIONS.md`.

### Lots techniques (ordre d'exécution réel)

| Lot | Commit | Réalisé |
|---|---|---|
| L0 Sécurité | `ce381276` | Tokens de session `shots/` retirés du suivi git (fuite), `.gitignore` |
| L1 RBAC | `81e71626` | `core/permissions.py` : univers sendbid/paybid/interne + scopes (own/agence/zone/réseau/guichet/global) dérivés du rôle ; `services/audit.py` journal append-only ; garde `require_universe` sur routes agent + `agent_float` |
| L2 Réseau | `a1b67cb4` | `agent_type: commerce` (création par l'agence, caisse propre, liste) ; **collision `super_agent` résolue sans migration** : le code fait déjà de `super_agent` la Super Agence/holding |
| L4 Pays | `a5208dc2` | `config/countries.json` : 31 pays, vagues 1-3, licences, listes sanctions, rétention, paliers KYC par pays ; `services/countries.py` ; blocage draft + confirmation transfert ; **RU/CN bloqués** (legal_review) ; US en étude |
| L5 Commissions | `1f9e517b` | `config/commissions.json` + `services/commissions.py` : frais par opération, répartition réseau (défaut agent 80 %/plateforme 20 %, somme ≤ frais total garantie), marge FX, overrides pays ; endpoints `/api/commissions/quote` + `transfer-fee-suggestion` ; auction + withdraw migrés sur le moteur (valeurs inchangées) |
| L3 Contrat QR | `f7e2948c` | `services/interface_contract.py` + endpoints : sessions versionnées (`contract_version=1`), états `qr_scanned → client_confirmed → agent_finalized`, TTL 15 min, transitions gardées, idempotent ; scan agent crée la session ; **consentement client requis avant finalisation** ; ancien flux conservé (compat) |
| L6 Panels | `5d340825` | Console interne : **Conformité** (files KYC/KYB, registre pays, audit), **Finance** (volumes, payouts, commissions lecture), **SAV** (files client/agent), **Manager** (réseau, escalades), **Guichetier** (poste caisse) ; design tokens distincts ; URLs propres `/compliance` `/finance` `/sav` `/manager` `/guichetier` ; 4 comptes démo seedés |
| L7 Installation | `bf000dc2` | `GET /api/updates/manifest` signé (anti-retour `min_version`, sha256 artefact) ; download.html : empreinte affichée, consignes sûres, iOS PWA honnête ; **faux avis et liens store bidons supprimés** ; PWA : manifest + service worker (assets only) + `+html.tsx` |
| L9 Réclamations | `5d340825` | `queue` client/agent sur tickets support ; escalades des tickets agents notifient aussi le Manager |

### Vérification de fin de phase

- Compilation Python : OK sur tous les modules touchés
- Validation fonctionnelle : moteur de commissions (répartition, somme),
  registre pays (RU/CN blocked), manifeste de maj signé (200 OK)
- Test E2E local : login panel Conformité (CSRF → session → dashboard rendu
  avec données réelles Mongo)
- Build web : `npx expo export -p web` — 132 routes, 0 erreur ; PWA exportée
  (`manifest.webmanifest`, `sw.js`, balises apple-*)

## 3. Traçabilité des écarts et hypothèses

Voir `TRACABILITE.md` et `HYPOTHESES.md`. Hypothèses retenues (à confirmer) :
console interne unique (pas de front séparé), entité juridique unique, domaine
`paybid.app` non tranché (panels servis sur le domaine existant), palier 0 à
150 €, PWA iOS hors UE acceptée.

## 4. Points soumis à validation juridique

1. **Russie / Chine** : bloqués dans `config/countries.json` — activation
   interdite sans avis écrit d'un cabinet sanctions (champ `legal_review`).
2. Licences par pays (`license` du registre) : indicatives, à faire valider
   par un juriste local avant l'ouverture effective.
3. Distribution iOS UE (alternative marketplace) : suspendue à autorisation
   Apple — hors implémentation.
4. Taxe US 1 % (`special_taxes`, statut `to_verify`) : non appliquée en calcul.
5. Politique de rétention (`retention_years`) : déclarée, pas de purge auto.

## 5. Dette restante

- `SECURITE_CONFORMITE.md` (Phase 5 documentaire) non rédigé.
- Filtrage sanctions **nominatif** (personnes/entités listées) : point
  d'extension prévu (`sanctions_lists`), moteur absent — indispensable avant prod.
- `country_overrides` commissions : exemple documenté, pas de valeurs réelles.
- Contrat QR : adopté côté backend ; les apps mobiles doivent consommer
  `session_id` + `/confirm` + `/finalize` (ancien flux toléré en attendant).
- Édition admin des commissions depuis le panel (actuellement lecture seule).
- Comptes internes prod : créer de vrais comptes `compliance/finance/sav/
  manager` via l'admin (les seeds sont des comptes démo).
- Allègement mobile (P7) : parcours conservés tel quel — pas de régression.
- Seed : échec pré-existant sur doublon téléphone `+33699887766` (non lié
  à la refonte — compte démo client).

## 6. Améliorations proposées

1. **Ne pas distribuer l'APK hors store pour SENDBID grand public** — réserver
   le sideload aux agents PayBid (population restreinte, formable à la
   vérification d'empreinte) ; le phishing par faux APK est le vecteur n°1 sur
   ce marché. Décision business à trancher.
2. Signature du manifeste de maj par clé asymétrique (Ed25519) dès que le
   volume le justifie — HMAC partagé suffit en v1.
3. Brancher la suggestion de frais (`/commissions/transfer-fee-suggestion`)
   sur l'écran d'envoi pour afficher le coût réel avant devis.
4. Page statut public des pays (registre en lecture seule) — transparence
   réglementaire appréciée des auditeurs.
