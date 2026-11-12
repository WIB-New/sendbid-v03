# HYPOTHESES — Refonte SENDBID / PAYBID

Hypothèses et corrections appliquées en l'absence d'information. À faire
valider par le promoteur.

## Documents sources

| Id | Hypothèse | Justification | À valider |
|---|---|---|---|
| H-SRC | Les 3 documents transcrits originaux du promoteur ne sont pas disponibles dans le dépôt. La **spec de référence = `source/avenant_n1.md`** (qui contient les versions corrigées D1-xx / D2-xx / D3-xx) + `source/prompt_master.md`. | Seuls l'Avenant n°1 et le Prompt Master ont été transmis. L'Avenant contient déjà les documents clarifiés — la Phase 1 du plan est donc couverte par la source elle-même ; la traçabilité est faite dessus. | Fournir les 3 sources brutes si elles existent |

## Stack (correction d'erreur du prompt)

| Id | Correction | Réalité du dépôt |
|---|---|---|
| H-STK | Le prompt master mentionne « Django REST + PostgreSQL ». | **FastAPI + MongoDB (Motor)** — `backend/server.py`, `core/db.py`, `requirements.txt`. Toutes les phases sont exécutées sur la stack réelle : RBAC en FastAPI dependencies, « migrations » = scripts Mongo réversibles, pas d'ORM SQL. |

## Décisions en attente du promoteur (reprises de l'Avenant §11)

| Id | Question | Hypothèse de travail retenue |
|---|---|---|
| H1b | Console interne séparée des deux univers ? | **Oui** — rôles internes (Super Admin, Conformité, Finance, SAV, Manager) dans une console distincte de SendBid/PayBid. |
| H1c | Une seule entité juridique agréée ? | **Oui** — l'entité opère les deux univers. |
| H1d | Domaine `paybid.app` ? | **Oui** — sendbid.app (client) / paybid.app (agent). |
| H-PWA | PWA acceptable pour iOS hors UE ? | **Oui** — seule voie possible sans App Store. |
| H-T0 | Palier KYC 0 = 150 € ? | **Oui** (prudent) — paramétrable par pays. |

## Hypothèses d'architecture (existant)

| Id | Hypothèse | À vérifier |
|---|---|---|
| H-ARC1 | Le variant `paybid` (appVariant + thème marron) peut devenir l'univers PayBid sans dupliquer le code ; la séparation client/agent passe par des gardes de rôle + univers dans le jeton. | Fait (Phase 0) — confirmé : `app/paybid/` + `appVariant` existent. |
| H-ARC2 | Le backend sert déjà des panels (`/api/web/*`) — la Console interne s'appuie dessus plutôt qu'un nouveau projet. | Fait (Phase 0) — confirmé : `routers/web_panels/` Jinja2. |
| H-ARC3 | La hiérarchie Partenaire > SuperAgent > Agence > Guichet > AgentMobile doit être alignée : `super_agent` actuel = agence. | **Bloquant** — renommage/migration à décider avant L2. |
