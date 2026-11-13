# TRACABILITE — exigences Avenant → nature → existant → lot

Nature : **A** refonte archi/UX · **B** modification ciblée · **C** nouveau module.
Statut : ✅ existe · 🟡 partiel · ❌ absent.

## Document 1 — réforme fonctionnelle

| Exigence | Nature | État | Lot |
|---|---|---|---|
| D1-01 2 univers / 1 backend | A | 🟡 `paybid/` + `appVariant` + backend commun ; pas de cloisonnement par jeton | L1 |
| D1-02 Alléger les 2 apps | A | 🟡 apps riches (≈125 routes) — tri des fonctions rares à faire | P7-mobile |
| D1-03 Effet miroir SendBid↔PayBid | C | 🟡 interactions agent↔client existent ; pas de contrat formel | L3 |
| D1-04 Tout paiement par QR | B | 🟡 QR pay-request + scan agent existent | L3 |
| D1-05→08 Réception QR, formulaire minimal, PIN 6 | B | ✅ PIN 6 + parcours QR | L3 |
| D1-09 Recharge espèces retirée de SendBid ; « Créditer compte client » dans PayBid | B | 🟡 `paybid/agency/cashin` existe ; vérifier retrait côté SendBid | L3/P7 |
| D1-10→13 Dépôt PayBid→SendBid→PayBid, float serveur | C | 🟡 cashin/cashout + float guichet ; orchestration à formaliser | L3 |
| D1-14→17 Agence, guichets, accès, liaison d'appareil | C | 🟡 guichets + panels agence ; pas de Key Attestation/WebAuthn/IP-VPN | L2/L7 |
| D1-19 Contrat d'interface versionné + jetons usage unique | C | ❌ | L3 |

## Document 2 — site, réseau, rôles

| Exigence | Nature | État | Lot |
|---|---|---|---|
| D2-01 Changements sites+apps 2 univers | A | 🟡 site marketing existe | L8 |
| D2-03 sendbid.app = app web ; présentation séparée | B | 🟡 app web existe ; séparation à clarifier | L8 |
| D2-04 /download installe directement | C | ❌ liens stores actuels | L7 |
| D2-05→09 Contenu public SendBid | B | 🟡 pages marketing existantes | L8 |
| D2-08 Agréments entité unique (H1c) | — | — | doc |
| D2-10 Lien « Agent » → PayBid | B | 🟡 `landing/paybid` existe | L8 |
| D2-11→21 Glossaire/hiérarchie = réseau PayBid | A | 🟡 réseau partiel ; niveau SuperAgent manquant | L2 |
| D2-22 Doc agence vs commerce dans aide PayBid | B | 🟡 `OPERATIONS_AGENCE_VS_AGENT.md` existe ; pas de type commerce | L2 |

## Document 3 — transfert, réclamations, inscription

| Exigence | Nature | État | Lot |
|---|---|---|---|
| D3-01→07 Wallet-first, 3 étapes, « Assigner un agent » | B | 🟡 transferts + enchères + agent-assigned | L3 |
| D3-08 Web → app installée directement | C | ❌ lié à P4b | L7 |
| D3-09 Aide unique SendBid ; centre aide PayBid | B | 🟡 support + FAQ existent | L8 |
| D3-10→14 Réclamations + file Agent + escalade | C | 🟡 disputes + support_chat ; file Agent absente | L9 |
| D3-16 Navigation Envoyer/Recevoir/Wallet | B | 🟡 | P7-mobile |
| D3-17/18 Inscription, PIN, KYC vidéo CNI | B | ✅ signup + PIN + KYC tiers + Didit | L4 |
| D3-19 Connexion PayBid + « Devenez un agent » | B | ✅ `/paybid/login`, `/paybid/signup` | — |
| D3-21 Onboarding agent KYB + Conformité | C | 🟡 signup + modération ; pas de KYB pièces ni workflow | L2/L6 |

## Exigences transverses

| Exigence | Nature | État | Lot |
|---|---|---|---|
| §5 Installation directe (APK signé, empreintes, manifeste, PWA iOS, attestation) | C | ❌ | L7 |
| §6 Panels par univers (P1–P12) | C | 🟡 5/12 existent ; thèmes à différencier | L6 |
| §7 Commissions 3–4 % + JSON + special_taxes + benchmark | C | ❌ | L5 |
| §8 Paliers KYC 0/1/2 + plafonds pays | B | 🟡 tiers existent ; palier 0 + plafonds paramétrés absents | L4 |
| §9 Table pays + vagues + blocage RU/CN + sanctions | C | 🟡 corridors ; statuts/blocages/sanctions absents | L4 |
| P1 Socle RBAC portée+univers + audit append-only | C | 🟡 auth + rôles épars | L1/L2 |
| P5 Files réclamations | C | 🟡 | L9 |
| P9 Recette e2e contrat interface | C | ❌ | L10 |

## Synthèse

- **~18 exigences partiellement couvertes par l'existant** — le dossier
  sous-estimait fortement l'existant (univers PayBid, panels, guichets, float,
  QR, KYC tiers déjà en place).
- **Chantiers réellement nouveaux** : niveau `super_agent` (holding), type
  `agent_commerce`, contrat d'interface versionné, moteur de commissions, table
  pays + sanctions, console interne (4 rôles), installation directe.
- **Bloquant nomenclature** : `super_agent` actuel = agence ≠ SuperAgent de
  l'Avenant → décision requise avant L2.
