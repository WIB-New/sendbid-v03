# SENDBID – PAYBID — Dossier de refonte (Avenant n°1)

> Source : document transmis par le promoteur (extraction du DOCX).
> Nature : décisions, livrables, prompts, points ouverts.
> Points d'actualité vérifiés : installation directe Android/iOS, tarifs
> concurrents, calendrier réglementaire PSD3/PSR.

## 1. Décisions enregistrées et arbitrages

| Sujet | Décision | Effet | Statut |
|---|---|---|---|
| H1 | SendBid = univers clients. PayBid = univers agents (pas un alias). | Backend commun partagé. | Appliqué |
| B1 | « Télécharger l'app » installe directement, sans Play Store ni App Store. | Page /download reconçue. Impossible sur iOS dans la plupart des pays. | Appliqué avec limites |
| M1 à M8 | Validés. M7 modifié par B1 (plus de renvoi stores par défaut). | Intégrés. | Appliqué |
| Pays | UE, Russie, UK, Émirats, Chine, USA, Canada, Afrique francophone, Nigeria, Ghana, Afrique du Sud… | Vagues + zones UK/Émirats ajoutées. | Appliqué avec 2 réserves |
| Valeurs cibles | Alignées sur les concurrents. | Barème + paliers KYC recalés sur données publiques. | Appliqué |

### Contradictions tranchées

1. M4 (Russie off) vs Russie prioritaire → Russie et Chine **préparées en config
   mais bloquées** jusqu'à avis écrit d'un cabinet spécialisé en sanctions.
   Aucun contournement des sanctions UE/UK/US.
2. M7 (stores) vs B1 (installation directe) → **B1 l'emporte**.

### Nouvelles hypothèses (modifiables)

- **H1b** — rôles internes (Super Admin, Conformité, Finance, SAV, Manager) →
  Console interne distincte des deux univers.
- **H1c** — une seule entité juridique agréée opère SendBid et PayBid.
- **H1d** — domaines : sendbid.app (client) / paybid.app (agent). À confirmer.

## 2. Document 1/3 corrigé : réforme fonctionnelle

| Réf. | Nouveau libellé |
|---|---|
| D1-01 | Un écosystème, deux univers : SendBid (clients), PayBid (agents). Backend, ledger, comptes communs. Chaque univers a app mobile + app web. L'« interface web agent » = PayBid Web. |
| D1-02 | Alléger SendBid et PayBid ; fonctions rares retirées ; cœur métier priorisé. |
| D1-03 | Effet miroir SendBid ↔ PayBid : toute action client déclenche une interaction côté PayBid, sauf paiement client-à-client. |
| D1-04 | Tout paiement par QR. QR de demande de paiement généré/scanné dans SendBid ; QR de dépôt affiché dans PayBid, scanné dans SendBid. |
| D1-05→08 | Réception QR, formulaire minimal, PIN 6 chiffres — SendBid. |
| D1-09 | Retirer la recharge espèces côté SendBid ; « Créditer compte client » vit dans PayBid. |
| D1-10→13 | Dépôt : PayBid (agent) → SendBid (client) → PayBid (finalisation). Float guichet contrôlé côté serveur. |
| D1-14→17 | Agence, guichets, accès, authentification d'appareil — PayBid. Liaison d'appareil (M1) : clé crypto, attestation, IP/VPN d'agence. |
| D1-19 (nouveau) | Contrat d'interface SendBid ↔ PayBid : `qr_scanned`, `client_confirmed`, `agent_finalized`, jetons usage unique, versionné, testé des deux côtés. |

## 3. Document 2/3 corrigé : site, réseau, rôles

| Réf. | Nouveau libellé |
|---|---|
| D2-01 | Changements sur sites + apps des deux univers. |
| D2-03 | sendbid.app lance l'app web SendBid ; présentation séparée ; PayBid a sa porte d'entrée. |
| D2-04 | « Télécharger l'app » → /download installe directement (§5). |
| D2-05→09 | Contenu public SendBid : moyens d'envoi/réception, bloc concurrence, Envoyer/Recevoir. |
| D2-08 | Agréments obtenus par l'entité réglementée unique (H1c). |
| D2-10 | Lien « Agent » (en-tête SendBid) → plateforme PayBid : présentation, parcours agent, connexion, « Devenez un agent ». |
| D2-11→21 | Glossaire/règles/hiérarchie inchangés — décrivent le réseau PayBid. |
| D2-22 | Doc « agence » vs « commerce » publiée dans l'aide/onboarding PayBid. |

## 4. Document 3/3 corrigé : transfert, réclamations, inscription

| Réf. | Nouveau libellé |
|---|---|
| D3-01→07 | Wallet-first, solde insuffisant, carte, 3 étapes — SendBid. Étape 3 « Assigner un agent » = flux SendBid→PayBid (agent choisi côté PayBid, position partagée avec consentement). |
| D3-08 | L'app web SendBid conduit vers l'app mobile installée directement. |
| D3-09 | Page « Aide » unique SendBid ; centre d'aide propre à PayBid. |
| D3-10→14 | Réclamation client dans SendBid + ticket agent dans PayBid (même module, file « Agent » séparée). Escalade manager aussi sur procédures PayBid (litige float, création agence, incident crédit). |
| D3-16 | Navigation Envoyer/Recevoir/Wallet — SendBid. |
| D3-17/18 | Inscription, PIN, KYC différé vidéo CNI — SendBid. |
| D3-19 | « Agents » → connexion PayBid (identifiant, mdp, mdp oublié, « Devenez un agent »). |
| D3-21 (nouveau) | Onboarding agent PayBid : formulaire + pièces identité/activité (KYC/KYB) + validation Conformité + activation. À confirmer. |

## 5. Installation directe (résolution de B1)

### Faits

- **Android** : installation directe possible ; enregistrement développeur
  exigé dans certains pays depuis le 30/09/2026, extension 2027. Vérifier
  l'identité de l'organisation chez Google + enregistrer le package.
- **iOS** : hors App Store uniquement UE (marchés alternatifs / distribution
  web sur autorisation Apple), Japon, Brésil. Ailleurs App Store obligatoire.
  Commission 5 % sur biens/services numériques — application aux transferts
  à vérifier.

### Conception

| Plateforme | Solution |
|---|---|
| Android | APK signé hébergé sur notre domaine HTTPS ; page affiche empreinte SHA-256 + empreinte certificat ; mises à jour contrôlées par l'app (manifeste signé, anti-retour) ; enregistrement Google. |
| iOS UE | Distribution web sur autorisation Apple (à demander, non garantie). |
| iOS hors UE | PWA installable + passkeys WebAuthn (pas d'attestation matérielle, notifs moins fiables). |
| PC | PWA. |

### Risques

1. Phishing par faux APK → domaine unique, HSTS, empreinte affichée, QR officiel.
2. Play Integrity indisponible hors Play → Key Attestation + intégrité appareil.
3. Certains régulateurs/banques peuvent exiger les stores.
4. Repli : publication stores (non activée sans accord).

## 6. Panels et acteurs par univers

| Univers | Panels |
|---|---|
| SendBid | P12 Client (web) + app mobile |
| PayBid | P6 Partenaire, P7 Super agent, P8 Resp. agence, P9 Guichetier, P10 Agent commerce, P11 Agent mobile |
| Console interne (H1b) | P1 Super Admin, P2 Conformité, P3 Finance, P4 SAV, P5 Manager |

SendBid : bleu roi + vert. PayBid : thème unique par panel, logo/nom communs.
Inventaire acteurs : colonne Univers ajoutée.

### Réseau (Mermaid)

```mermaid
flowchart TD
  EXT[Régulateurs · Banques · Mobile money · PSP] --- CORE
  subgraph INT[Console interne]
    CORE[Entreprise agréée · SAV · Conformité · Finance]
  end
  subgraph PB[Univers PayBid : agents]
    P[Partenaires de zone] --> SA[Super agents ≥1 agence]
    P --> CO[Agents commerce]
    SA --> AG[Agences → Guichets → Guichetiers]
    P --> AG
    AG --> AM[Agents mobiles]
    CO --> AM
  end
  subgraph SB[Univers SendBid : clients]
    CL[Clients · Wallet · Bénéficiaires]
  end
  CORE --> P
  CORE --> CL
  AG -- QR dépôt / retrait --> CL
  CO -- QR --> CL
  AM -- QR --> CL
```

## 7. Commissions (recalées concurrents)

### Repères (Banque mondiale RPW T3 2025 — à revérifier)

Coût moyen 200 $ : 6,36 % · numériques/opérateurs/banques : 4,59/4,72/14,99 % ·
départ UK/DE/US : 4,61/4,49/5,04 % · Afrique subsaharienne : 8,46 % · marge FX :
Remitly 1–3,7 %, WU 2–4 % · cash vs carte US : 5,95 vs 3,67 % · cible ONU 3 %.

### Barème (coût total 3–4 %, cible 3 %)

| Opération | Frais | Marge FX plafond |
|---|---|---|
| Wallet→Wallet, dépôt par agent | 0 | n/a |
| Transfert → Wallet mobile (carte) | 1,0–1,5 % | 1,0 % |
| Transfert → compte bancaire | 1,5–2,0 % | 1,0 % |
| Retrait cash chez agent | 2,0–2,5 % | 1,0–1,5 % |
| Retrait espèces de son Wallet | 1,0 % | n/a |

Répartition 40/15/25/12/8 conservée. JSON : ajout `special_taxes` (taxe US 1 %
cash `to_verify`), `benchmark`, affichage séparé frais/marge.

## 8. Paliers KYC (références concurrentes)

WU : 3 000 $ non vérifié / 50 000 $ vérifié · Taptap CA : 3 500/9 500/30 000 CAD ·
Remitly : 75 k£/85 k€/100 k$/110 kAED. Principe : min(plafond concurrent, loi locale).

| Palier | Condition | Plafonds (≈ €) |
|---|---|---|
| 0 | Email + tél vérif., carte 3DS | 150 € cumulés (à relever par pays) |
| 1 | CNI filmée + vivacité | 2 200/tx · 6 000/j · 19 000/14 j |
| 2 | Domicile + origine fonds | ≈ 43 000/tx, revue manuelle |

Délais inchangés : hold 48 h, clôture 7 j, attente manager 3 min.

## 9. Pays : vagues

| Vague | Pays | Logique |
|---|---|---|
| 1 | UE/EEE (passeport), UK, UEMOA, CEMAC | Corridors Europe→Afrique ; agrément unique UE |
| 2 | Nigeria, Ghana, Afrique du Sud, Canada, Émirats | Licences locales / partenaires |
| 3 | USA (mode partenaire) | Licences État par État |
| Étude | Russie, Chine | Bloqués sans avis juridique écrit |

UK : PSR 2017, EMR 2011 (FCA), MLR 2017, UK GDPR, OFSI — safeguarding, SCA,
rétention 5 ans. Émirats : CBUAE, DL 20/2018, DL 45/2021, Emirates ID.
PSD3/PSR : Conseil 29/10/2026, plénière 14/12/2026, application +21 mois.

## 10. Prompts Devin (P0–P9 + P4b)

P0 maître (2 univers/1 backend, contrat versionné, sobriété, flags, secrets env,
paramétrage, pays sanctionnés off, cartographie d'abord) · P1 socle (modèle
réseau, RBAC portée+univers, guichets+float, liaison appareil, audit append-only)
· P3 QR signé usage unique TTL 2–5 min, paiement C-à-C, « Créditer compte
client », double écriture, idempotence · P4 site public + porte PayBid · P4b
installation directe · P5 files réclamations Client/Agent + escalade · P6
panels par univers · P7 commissions · P8 table pays + sanctions + travel rule +
WORM + RGPD · P9 recette e2e.

## 11. Décisions restantes

1. H1b / H1c / H1d à confirmer. 2. Vagues pays validées ? 3. PWA iOS hors UE
   acceptée ? 4. Palier 0 : 150 € (prudent) ou aligné concurrent par pays ?
