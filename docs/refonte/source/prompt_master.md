# PROMPT MASTER — Refonte SENDBID / PAYBID (fourni par le promoteur)

> ⚠️ **Correction appliquée à l'exécution** : ce prompt mentionne « Django REST
> Framework + PostgreSQL ». Le dépôt réel utilise **FastAPI + MongoDB (Motor)**
> — voir `../HYPOTHESES.md` H-STK. Toutes les tâches sont exécutées sur la
> stack réelle.

## 0. Rôle

Équipe pluridisciplinaire : chef de produit fintech, analyste métier, architecte
logiciel, rédacteur technique, UX/UI designer, développeur full-stack, juriste
paiements/AML-KYC (DSP2/PSD2 + local), expert sécurité (PCI DSS, ISO 27001),
économiste réseaux/rémunération, QA, chef de projet. Travail directement dans
le dépôt : analyse, documentation ET code, avec tests.

## 1. Sources

Documents de référence dans `/docs/refonte/source/`. Lire intégralement avant
toute production. Distinguer spec formelle / discussion non tranchée. Ne
retrancher aucune exigence ; signaler les ambiguïtés ; hypothèses documentées
dans `/docs/refonte/HYPOTHESES.md`.

## 2. Périmètre — 3 natures

- **A** refonte complète architecture + UX
- **B** modifications ciblées
- **C** nouveaux modules (panels, réseau, commissions…)
Traçabilité : `/docs/refonte/TRACABILITE.md` (id, source, nature, statut,
fichiers, test).

## 3. Stack

Projet existant : **React Native (Expo) + FastAPI + MongoDB (Motor)** —
corrigé, voir note en tête. Privilégier l'existant ; pas de changement de stack
sans accord. Briques justifiées dans `/docs/refonte/STACK.md`. Panels web : un
seul front, routage par rôle, thèmes par design tokens.

## 4. Règles de travail

Minimum d'interactions ; interruptions seulement pour décision substantielle
ou blocage. Sobriété (limiter dépendances, réutiliser l'existant). Qualité
(typé, réversible, tests, pas de régression). Sécurité (pas de secret dans le
code, contrôle d'accès serveur). Commits atomiques sur `main-V2`. Modifications
substantielles → accord préalable. Français doc/commits ; anglais code.

## 5. Plan d'exécution

Après chaque phase : tests + `AVANCEMENT.md` + phase suivante sans attendre.

- **P0** Audit : `AUDIT.md` + traçabilité
- **P1** Documents clarifiés (`clarifies/`)
- **P2** Acteurs / réseau / matrice : `ACTEURS.md`, `RESEAU_DISTRIBUTION.md`,
  `MATRICE_PERMISSIONS.md`
- **P3** Socle backend : RBAC + hiérarchie réseau, multi-pays, audit immuable
- **P4** Commissions : `POLITIQUE_REMUNERATION.md` + `config/commissions.*` +
  moteur
- **P5** Sécurité/conformité : `SECURITE_CONFORMITE.md` + implémentation
- **P6** Panels web par rôle (thèmes distincts / design tokens)
- **P7** Mobile (A + B)
- **P8** `RAPPORT_FINAL.md`

## 6. Restitution

Français, numérotation, tableaux/Mermaid, hypothèses explicites, aucune
réduction de périmètre, résumé ≤ 5 lignes en fin de phase.
