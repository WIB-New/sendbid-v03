# TRACABILITE — exigences Avenant → nature → existant → lot

Nature : **A** refonte architecture/UX · **B** modification ciblée · **C** nouveau module.
Statut : ✅ existe · 🟡 partiel · ❌ absent.

## Document 1 — réforme fonctionnelle

| Exigence | Nature | État | Lot |
|---|---|---|---|
| D1-01 2 univers / 1 backend | A | 🟡 `paybid/` + `appVariant` + backend commun ; pas de cloisonnement par jeton | L1 |
| D1-02 Alléger les 2 apps | A | 🟡 Apps existantes riches (≈125 routes) — tri des fonctions rares à faire | L8/P7-mobile |
| D1-03 Effet miroir SendBid↔PayBid | C | 🟡 Interactions agent↔client existent (enchères, dépôt) ; pas de contrat formel | L3 |
| D1-04 Tout paiement par QR | B | 🟡 QR pay-request + scan agent existent | L3 |
| D1-05→08 Réception QR, formulaire minimal, PIN 6 | B | ✅ PIN 6 + parcours QR existants | L3 |
| D1-09 Retirer recharge espèces client ; « Créditer compte client » côté PayBid | B | 🟡 `paybid/agency/cashin` existe côté agent ; vérifier retrait côté SendBid | L3/L7-mobile |
| D1-10→13 Parcours dépôt PayBid→SendBid→PayBid, float serveur | C | 🟡 cashin/cashout + float guichet existent ; orchestration contrat à formaliser | L3 |
| D1-14→17 Agence, guichets, accès, liaison d'appareil | C | 🟡 guichets (`parent_agent_id`) + panels agence ; pas de Key Attestation/WebAuthn/IP-VPN agence | L2/L7 |
| D1-19 Contrat d'interface versionné + jetons usage unique | C | ❌ | L3 |

## Document 2 — site, réseau, rôles

| Exigence | Nature | État | Lot |
|---|---|---|---|
| D2-01 Changements sur sites+apps des 2 univers | A | 🟡 Site marketing existe (`templates/marketing`) | L8 |
| D2-03 sendbid.app lance l'app web ; présentation séparée | B | 🟡 app web existe ; séparation site/app à clarifier | L8 |
| D2-04 /download installe directement | C | ❌ (page existe, liens stores) | L7 |
| D2-05→09 Contenu public SendBid | B | 🟡 Pages marketing existantes | L8 |
| D2-08 Agréments entité unique (H1c) | — | — | doc |
| D2-10 Lien « Agent » → PayBid | B | 🟡 landing/paybid existe | L8 |
| D2-11→21 Glossaire/règles/hiérarchie = réseau PayBid | A | 🟡 réseau partiel (partner_zones, agence, guichets) ; niveau SuperAgent manquant | L2 |
| D2-22 Doc agence vs commerce dans aide PayBid | B | 🟡 `OPERATIONS_AGENCE_VS_AGENT.md` existe ; pas de type commerce | L2 |

## Document 3 — transfert, réclamations, inscription

| Exigence | Nature | État | Lot |
|---|---|---|---|
| D3-01→07 Wallet-first, 3 étapes, « Assigner un agent » SendBid→PayBid | B | 🟡 transferts + enchères + agent-assigned existent | L3 |
| D3-08 Web → app mobile installée directement | C | ❌ lié à P4b | L7 |
| D3-09 Aide unique SendBid ; centre d'aide PayBid | B | 🟡 support + FAQ existent | L8 |
| D3-10→14 Réclamations + file Agent + escalade manager | C | 🟡 disputes + support_chat existent ; file Agent absente | L9 |
| D3-16 Navigation Envoyer/Recevoir/Wallet | B | 🟡 | L7-mobile |
| D3-17/18 Inscription, PIN, KYC vidéo CNI | B | ✅ signup + PIN + KYC tiers + Didit | L4 |
| D3-19 Connexion PayBid + « Devenez un agent » | B | ✅ `/paybid/login`, `/paybid/signup` | — |
| D3-21 Onboarding agent KYB + validation Conformité | C | 🟡 signup agent + modération admin ; pas de KYB pièces ni workflow Conformité | L2/L6 |

## Exigences transverses (sections 5–9 Avenant)

| Exigence | Nature | État | Lot |
|---|---|---|---|
| §5 Installation directe (APK signé, empreintes, manifeste, PWA iOS, attestation) | C | ❌ | L7 |
| §6 Panels par univers (P1–P12) | C | 🟡 5/12 existent ; thèmes non différenciés | L6 |
| §7 Commissions 3–4 % + JSON paramétrable + special_taxes + benchmark | C | ❌ pas de moteur config-driven | L5 |
| §8 Paliers KYC 0/1/2 + plafonds pays | B | 🟡 tiers existent ; palier 0 + plafonds paramétrés pays absents | L4 |
| §9 Table pays + vagues + blocage RU/CN + filtrage sanctions | C | 🟡 corridors existent ; statuts/blocages/sanctions absents | L4 |
| P1 Socle : RBAC portée+univers, audit append-only, liaison appareil | C | 🟡 auth + rôles épars ; scope/univers/audit-WORM absents | L1/L2 |
| P5 Files réclamations | C | 🟡 | L9 |
| P9 Recette e2e contrat interface | C | ❌ | L10 |

## Synthèse

- **18 exigences ✅/partiellement couvertes par l'existant** — le dossier
  sous-estimait fortement l'existant (univers PayBid, panels, guichets, float,
  QR, KYC tiers déjà en place).
- **Gros chantiers réellement nouveaux** : niveau `super_agent` (holding),
  type `agent_commerce`, contrat d'interface versionné, moteur de commissions,
  table pays + sanctions, console interne (4 rôles), installation directe.
- **Point bloquant nomenclature** : `super_agent` actuel = agence ≠ SuperAgent
  de l'Avenant → décision requise avant L2 (renommage + migration).
