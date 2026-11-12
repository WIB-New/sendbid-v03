# SENDBID – PAYBID — Dossier de refonte (Avenant n°1)

> Source : document transmis par le promoteur (extraction du DOCX).
> Nature : décisions, livrables, prompts, points ouverts.
> Points d'actualité vérifiés : installation directe Android/iOS, tarifs
> concurrents, calendrier réglementaire PSD3/PSR.

## 1. Décisions enregistrées et arbitrages

| Sujet | Décision | Effet | Statut |
|---|---|---|---|
| H1 | SendBid est l'univers des clients. PayBid est l'univers de tous les agents. PayBid n'est pas un alias. | Les deux univers partagent un backend commun. Documents, panels, prompts et inventaire des acteurs réaffectés. | Appliqué |
| B1 | « Télécharger l'app » installe l'application directement, sans Play Store ni App Store. | La page /download est reconçue. Sur iOS, c'est impossible dans la plupart des pays. | Appliqué avec limites |
| M1 à M8 | Validés. | Intégrés. M7 modifié par B1 : la page de téléchargement ne renvoie plus vers les stores par défaut. | Appliqué |
| Pays | UE, Russie, Royaume-Uni, Émirats, Chine, États-Unis, Canada, Afrique francophone, Nigeria, Ghana, Afrique du Sud… | Découpage en vagues et ajout des zones Royaume-Uni et Émirats. | Appliqué avec 2 réserves |
| Valeurs cibles | Alignées sur les concurrents. | Barème et paliers KYC recalés sur des données publiques. | Appliqué |

### Contradictions tranchées

1. M4 (Russie désactivée par défaut) vs Russie citée comme pays prioritaire
   → la Russie et la Chine sont **préparées dans la configuration mais restent
   bloquées** jusqu'à un avis écrit d'un cabinet spécialisé en sanctions.
   Aucun contournement des sanctions UE/UK/US.
2. M7 (stores par défaut) vs B1 (installation directe) → **B1 l'emporte**.

### Nouvelles hypothèses (modifiables)

- **H1b.** Les rôles internes (Super Admin, Conformité, Finance, SAV, Manager)
  relèvent d'une Console interne distincte des deux univers.
- **H1c.** Une seule entité juridique agréée opère SendBid et PayBid.
- **H1d.** Domaines : sendbid.app (client) et paybid.app (agent). À confirmer.

## 2. Document 1/3 corrigé : réforme fonctionnelle

| Réf. | Nouveau libellé |
|---|---|
| D1-01 | Un écosystème, deux univers : SendBid (clients) et PayBid (agents). Back-end, ledger et comptes communs. Chaque univers a son app mobile et son app web. L'« interface web de l'agent » est PayBid Web. |
| D1-02 | Alléger SendBid et PayBid. Les fonctions rarement utilisées sont retirées. Le cœur métier est priorisé dans chacune. |
| D1-03 | Effet miroir SendBid ↔ PayBid. Toute action client dans SendBid déclenche une interaction côté PayBid, sauf le paiement direct entre deux clients. |
| D1-04 | Tout paiement par QR code. Le QR de demande de paiement est généré et scanné dans SendBid. Le QR de dépôt est affiché dans PayBid et scanné dans SendBid. |
| D1-05 à D1-08 | Réception de QR, formulaire minimal, PIN à 6 chiffres — relève de SendBid. |
| D1-09 | Retirer la recharge espèces du client dans SendBid. La fonction « Créditer compte client » vit dans PayBid. |
| D1-10 à D1-13 | Parcours de dépôt : PayBid (agent) → SendBid (client) → PayBid (finalisation). Contrôle du float côté serveur pour le guichet. |
| D1-14 à D1-17 | Agence, guichets, accès, authentification d'appareil — relève de PayBid. Liaison d'appareil (M1) : clé cryptographique, attestation, restriction IP/VPN d'agence. |
| D1-19 (nouveau) | Contrat d'interface SendBid ↔ PayBid : événements `qr_scanned`, `client_confirmed`, `agent_finalized`, jetons à usage unique, versionné et testé des deux côtés. |

## 3. Document 2/3 corrigé : site, réseau, rôles

| Réf. | Nouveau libellé |
|---|---|
| D2-01 | Les changements s'appliquent aux sites et applications des deux univers. |
| D2-03 | sendbid.app lance directement l'app web SendBid. Le site de présentation est séparé. PayBid a sa propre porte d'entrée. |
| D2-04 | Le bouton « Télécharger l'app » mène à /download qui installe directement l'app, sans store (section 5). |
| D2-05 à D2-09 | Contenu public SendBid : moyens d'envoi, moyens de réception, bloc concurrence, Envoyer/Recevoir. |
| D2-08 | Les agréments sont obtenus par l'entité réglementée qui opère les deux univers (H1c). |
| D2-10 | Le lien « Agent » de l'en-tête SendBid mène à la plateforme PayBid : présentation, parcours agent, connexion, « Devenez un agent ». |
| D2-11 à D2-21 | Glossaire, règles et hiérarchie inchangés — décrivent le réseau PayBid. |
| D2-22 | Documentation « agence » vs « commerce » publiée dans l'aide et l'onboarding PayBid. |

## 4. Document 3/3 corrigé : transfert, réclamations, inscription

| Réf. | Nouveau libellé |
|---|---|
| D3-01 à D3-07 | Wallet-first, solde insuffisant, carte, trois étapes — SendBid. L'étape 3 « Assigner un agent » est un flux SendBid → PayBid : l'agent est choisi dans PayBid, position partagée avec le client qu'avec consentement. |
| D3-08 | L'app web SendBid conduit vers l'app mobile SendBid, installée directement. |
| D3-09 | Page « Aide » unique dans SendBid. PayBid a son propre centre d'aide. |
| D3-10 à D3-14 | Réclamation client dans SendBid. Nouveau canal : ticket agent dans PayBid, même module, file « Agent » séparée de la file « Client ». Escalade manager aussi sur procédures PayBid (litige de float, création d'agence, incident de crédit). |
| D3-16 | Navigation Envoyer / Recevoir / Wallet : SendBid. |
| D3-17, D3-18 | Inscription, PIN, KYC différé par vidéo de la CNI : SendBid. |
| D3-19 | « Agents » mène à la connexion PayBid (identifiant, mot de passe, mot de passe oublié, « Devenez un agent »). |
| D3-21 (nouveau) | Onboarding agent PayBid (« Devenez un agent ») : formulaire, pièces d'identité et d'activité (KYC/KYB), validation Conformité, activation. À confirmer — sources ne le décrivent pas. |

## 5. Installation directe de l'app (résolution de B1)

### Ce que montrent les sources

- **Android** : l'installation directe reste possible. Depuis le 30 septembre
  2026, l'enregistrement du développeur est exigé dans certains pays ; extension
  à tous les appareils certifiés annoncée pour 2027. Il faut vérifier l'identité
  de l'organisation chez Google et enregistrer le package.
- **iOS** : hors App Store uniquement dans l'UE (marchés alternatifs et
  distribution web sur autorisation Apple), au Japon et au Brésil. Ailleurs,
  l'App Store reste la seule voie. Commission de 5 % sur biens/services
  numériques — application aux transferts d'argent à vérifier.

### Conception retenue

| Plateforme | Solution |
|---|---|
| Android | APK signé hébergé sur notre domaine en HTTPS. Page avec empreinte SHA-256 et empreinte du certificat de signature. Mises à jour contrôlées par l'app (manifeste signé, anti-retour). Enregistrement développeur + package chez Google. |
| iOS dans l'UE | Distribution web sur autorisation d'Apple (non garantie — à demander). |
| iOS hors UE | PWA installable (« Ajouter à l'écran d'accueil »). Compensé par clés WebAuthn/passkeys liées à l'appareil. |
| PC | App web installable en PWA. |

### Risques

1. Phishing par faux APK — mesures : domaine unique, HSTS, empreinte affichée,
   QR officiel, veille sur les contrefaçons.
2. Play Integrity ne reconnaît pas l'app hors Play → Key Attestation +
   verdict d'intégrité de l'appareil.
3. Certains régulateurs/banques peuvent exiger les stores.
4. Repli possible : publication sur les stores (désactivée sans accord).

## 6. Panels et acteurs : affectation par univers

| Univers | Panels |
|---|---|
| SendBid (clients) | P12 Client (web) + app mobile |
| PayBid (agents) | P6 Partenaire, P7 Super agent, P8 Resp. d'agence, P9 Guichetier, P10 Agent commerce, P11 Agent mobile |
| Console interne (H1b) | P1 Super Admin, P2 Conformité, P3 Finance, P4 SAV, P5 Manager |

- SendBid : thème bleu roi et vert.
- PayBid : chaque panel conserve son thème unique, partage logo et nom PayBid.
- Inventaire des acteurs : colonne Univers ajoutée.

### Réseau de distribution (Mermaid)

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

## 7. Politique de commissions recalée sur les concurrents

### Repères publics (Banque mondiale RPW T3 2025 — à revérifier)

| Repère | Valeur |
|---|---|
| Coût moyen mondial pour envoyer 200 $ | 6,36 % |
| Services numériques / opérateurs / banques | 4,59 % / 4,72 % / 14,99 % |
| Départ UK / Allemagne / USA | 4,61 % / 4,49 % / 5,04 % |
| Réception Afrique subsaharienne | 8,46 % |
| Marge de change | Remitly 1–3,7 % · Western Union 2–4 % |
| Cash vs carte (envoi USA) | 5,95 % vs 3,67 % |
| Objectif ONU 2030 | 3 % |

### Barème proposé (coût total 3–4 %, cible long terme 3 %)

| Opération | Frais | Marge de change (plafond paramétrable) |
|---|---|---|
| Wallet → Wallet, dépôt par agent | 0 | n/a |
| Transfert vers Wallet mobile (carte) | 1,0 à 1,5 % | 1,0 % |
| Transfert vers compte bancaire | 1,5 à 2,0 % | 1,0 % |
| Retrait cash chez un agent (réception) | 2,0 à 2,5 % | 1,0 à 1,5 % |
| Retrait espèces de son Wallet | 1,0 % | n/a |

- Répartition 40/15/25/12/8 conservée.
- Ajouts au JSON : `special_taxes` (dont taxe fédérale US 1 % cash — `to_verify`),
  `benchmark` (source Banque mondiale, cible 4,0 %), affichage séparé frais /
  marge de change.

## 8. Paliers KYC et plafonds (références concurrentes)

| Concurrent | Plafonds publiés |
|---|---|
| Western Union | Non vérifié : 3 000 $/tx · Vérifié : 50 000 $ |
| Taptap Send (Canada) | 3 500 CAD/tx · 9 500 CAD/jour · 30 000 CAD/14 j |
| Remitly | 75 000 £ UK · 85 000 € UE · 100 000 $ US · 110 000 AED Émirats |

Principe : le plus bas entre plafond concurrent et limite légale du pays.

| Palier | Condition | Plafonds indicatifs (≈ €) |
|---|---|---|
| 0 | E-mail + téléphone vérifiés, carte 3-D Secure | 150 € cumulés (limite basse monnaie électronique UE, à relever par pays) |
| 1 | CNI filmée + détection du vivant | ≈ 2 200 €/tx · 6 000 €/jour · 19 000 €/14 j |
| 2 | Justificatif de domicile + origine des fonds | ≈ 43 000 €/tx (50 000 $ WU), revue manuelle |

Délais inchangés : hold 48 h, clôture auto 7 jours, attente manager 3 min
(pas de repère concurrent).

## 9. Pays : vagues proposées

| Vague | Pays | Logique |
|---|---|---|
| 1 | UE/EEE (passeport), Royaume-Uni, Afrique francophone (UEMOA, CEMAC) | Corridors Europe → Afrique. Agrément unique UE. |
| 2 | Nigeria, Ghana, Afrique du Sud, Canada, Émirats | Licences locales ou partenaires licenciés. |
| 3 | États-Unis (mode partenaire) | Licences État par État. Coût/délai élevés. |
| Étude seule | Russie, Chine | Aucune activation avant avis juridique écrit. |

- **Royaume-Uni** : PSR 2017, EMR 2011 (FCA), MLR 2017, UK GDPR/DPA 2018,
  sanctions OFSI. Safeguarding, SCA, rétention 5 ans.
- **Émirats** : CBUAE, Decree-Law 20/2018 (LCB-FT), Decree-Law 45/2021 (données),
  ADGM/DIFC possible. Emirates ID, déclarations cellule de renseignement.
- **Russie/Chine** : cadres locaux + sanctions décrits ; bloqués sans avis écrit.

### Calendrier PSD3/PSR

Conseil : position 1re lecture le 29 oct. 2026. Plénière Parlement attendue
14 déc. 2026. Entrée en vigueur début 2027, application générale +21 mois
(vérification du bénéficiaire +27 mois). À confirmer au JO.

## 10. Prompts Devin (P0–P9 + P4b)

- **P0** maître : 2 univers / 1 backend, contrat d'interface versionné,
  sobriété, feature flags, secrets en env, paramétrage (durées, plafonds, pays),
  pays sanctionnés désactivés par défaut, cartographie d'abord.
- **P1** socle : modèle réseau (Partenaire/SuperAgent/Agence/Guichet/
  Guichetier/AgentCommerce/AgentMobile avec parent obligatoire), RBAC avec
  portée (own/agence/zone/réseau/global) + attribut univers, guichets + float,
  liaison d'appareil (Key Attestation / WebAuthn, IP/VPN agence), audit
  append-only.
- **P3** QR universel (signé, usage unique, TTL 2–5 min), paiement
  client-à-client, « Créditer compte client » PayBid → SendBid → PayBid,
  double écriture, idempotence.
- **P4** site public SendBid : présentation séparée de l'app web, Envoyer/
  Recevoir, bloc concurrence éditable avec sources, Aide unique, lien Agents →
  PayBid.
- **P4b** installation directe (section 5) : APK signé + empreintes, manifeste
  signé + anti-retour, iOS UE flag, PWA hors UE, Key Attestation / WebAuthn,
  repli WebSocket/SSE notifications, anti-hameçonnage.
- **P5** réclamations : file « Agent » séparée de « Client », escalade manager
  sur ≥ 2 procédures PayBid.
- **P6** panels par univers (6a interne, 6b PayBid, 6c SendBid web), test visuel
  de distinction.
- **P7** commissions : barème section 7, `special_taxes`, `benchmark`,
  affichage séparé frais/marge.
- **P8** sécurité/conformité par pays : table pays (actif/en étude/bloqué),
  filtrage sanctions/PEP, surveillance (seuils, vélocité, fractionnement),
  travel rule, registre des agents, chiffrement/KMS/journal WORM/RGPD/rétention,
  blocage Russie/Chine avec double validation.
- **P9** recette : parcours dépôt traversant les 2 apps via le contrat
  d'interface + vérification P4b.

## 11. Décisions restantes (questions au promoteur)

1. Confirmer H1b (Console interne), H1c (entité unique), H1d (paybid.app) ?
2. Valider les vagues de pays (section 9), Russie/Chine en étude seule ?
3. Accepter la PWA comme solution iOS hors UE ?
4. Palier 0 à 150 € (prudent) ou rapproché des concurrents, pays par pays ?
