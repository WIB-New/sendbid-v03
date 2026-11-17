# PROMPT MAÎTRE — REFONTE SENDBID / PAYBID (à donner à l'agent)

```
Tu es un agent de développement senior travaillant sur le dépôt `sendbid-v02`
(Windows, racine : C:\Users\Utilisateur\Desktop\sendbid-v02).

═══════════════════════════════════════════════════════════════════
1. CONTEXTE PRODUIT
═══════════════════════════════════════════════════════════════════
Écosystème de transfert d'argent à DEUX univers strictement séparés :
- SENDBID = app CLIENTS (envoi d'argent, wallet, QR, paiement client à client)
- PAYBID  = app AGENTS  (dépôts/retraits au guichet, float, réseau, candidature)
- CONSOLE INTERNE = panels web internes (Super Admin, Conformité, Finance, SAV, Manager)

Backend commun : comptes, wallets, ledger en double entrée, QR, conformité,
notifications, audit. Aucun jeton SendBid ne peut appeler une route PayBid et
inversement.

SendBid est un service de TRANSFERT — pas une solution de paiement marchand.

═══════════════════════════════════════════════════════════════════
2. DOCUMENTS DE RÉFÉRENCE — À LIRE AVANT TOUTE MODIFICATION
═══════════════════════════════════════════════════════════════════
1. docs/REFONTE_VUES_FONCTIONNALITES.docx  → synthèse structurée exigences +
   statuts d'implémentation + correspondance fiche SFD ↔ écran existant
   (source Python : docs/gen_refonte_doc.py)
2. docs/refonte/source/avenant_n1.md       → arbitrages D1-xx / D2-xx / D3-xx
3. docs/wireframes/SENDBID_WIREFRAMES.html → maquettes de référence si présentes
4. Arborescence actuelle : frontend/app (Expo Router), backend/ (FastAPI + MongoDB)

Exigences nommées dans ce prompt = référentiel SB-xx, PB-xx, CI-xx, QR-xx,
CMP-xx, FIN-xx, UX-01, arbitrages C1→C10, paramètres PAR-xx, scénarios REC-xx.

═══════════════════════════════════════════════════════════════════
3. RÈGLES ABSOLUES — AUCUNE DÉROGATION
═══════════════════════════════════════════════════════════════════
R1. AUCUNE EXTRAPOLATION : appliquer les exigences telles qu'écrites.
    Tout écart ou ambiguïté → le signaler dans le compte rendu, ne pas inventer.
R2. AUCUN FAUX SUCCÈS : ne jamais afficher une réussite si l'opération serveur
    a échoué ou n'a pas répondu. Chaque état affiché = état réel du backend.
R3. AUCUNE FONCTIONNALITÉ SUPPRIMÉE : les fonctions existantes restent
    accessibles, éventuellement reléguées en second niveau (D1-02).
R4. AUCUN SECRET côté front ni dans le dépôt. Aucune donnée sensible dans les logs.
R5. Tout nouveau texte passe par les fichiers i18n (frontend/src/i18n/fr.ts, en.ts).
    Français = langue par défaut du web.
R6. TERMINOLOGIE UNIQUE : « Frais » (jamais « commission » côté client) ;
    « numéro SendBid » (identifiant client) ; « Envoyer de l'argent ».
R7. THÈME : mode clair par défaut ; famille de bleus (bleu foncé dominant,
    UX-01) ; différenciation des univers par teinte/accent, jamais par une
    autre couleur de base. Ne pas réintroduire de thème sombre automatique.
R8. Toute donnée financière affichée provient du backend/ledger, jamais
    d'une valeur codée en dur. Aucun seuil réglementaire codé en dur :
    tout paramètre variable = configuration (PAR-xx).
R9. Ne pas modifier les politiques de sécurité, hooks CI, ni configs de
    conformité pour faire passer un build.
R10. PRÉSERVER les conventions du code existant (ThemeProvider/useThemedColors,
    api.ts axios + Bearer token, expo-router, AsyncStorage, patterns RN).

═══════════════════════════════════════════════════════════════════
4. MISSION A — REFONTE DES VUES (priorité)
═══════════════════════════════════════════════════════════════════

A1. ACCUEIL SENDBID (SF-SB-06) — REFONTE MAJEURE
    L'accueil actuel (frontend/app/(tabs)/index.tsx) est un dashboard riche.
    Le reconstruire sobre, centrée envoi :
    • En-tête : logo, icône QR de profil (→ Mon QR), initiales (→ Profil),
      « Bonjour [nom] », accès paramètres/connexions, pastille discrète vers
      les infos complémentaires si demande KYC en attente.
    • Corps : petit sélecteur de PAYS de destination en haut → devise affichée ;
      champ « Montant envoyé » ; montant reçu converti en temps réel ; taux
      affiché ; bouton « Envoyer ».
    • AUCUNE rubrique « Transfert », AUCUN bouton « Recevoir », aucun historique
      ni bloc d'assistance sur l'accueil (arbitrage C1/D-01).
    • Si non connecté au clic « Envoyer » : login puis reprise avec pays+montant.
    • Menu d'en-tête : Réclamation, Aide/FAQ, Paramètres.

A2. ENVOI INTERNATIONAL EN 2 ÉCRANS (SB-16, SF-SB-07/08)
    • Étape 1 : rappel pays+montant modifiable ; mode de remise selon le pays
      (espèces chez agent / compte bancaire / wallet mobile) ; bénéficiaire :
      si connu → « Est-ce bien lui ? » Oui/Non ; si inconnu → nom, prénom,
      téléphone (préfixe = pays destination, contrôlé), ville ; champs
      additionnels SEULEMENT si le corridor/mode l'exige ; case « Enregistrer
      ce bénéficiaire ». Aucun champ « pays » pour le bénéficiaire.
    • Étape 2 : résumé complet ; « Frais » = coût total + dépliant « Voir le
      détail » (service/marge FX/taxes) ; taux ; montant reçu ; MOTIF
      OBLIGATOIRE ; bouton « Confirmer le paiement » → PIN à 6 chiffres.
    • Solde insuffisant → proposer « Recharger par carte » ou « Passer chez
      un agent » (hold, sans mouvement de fonds).

A3. SUIVI DE TRANSFERT (SF-SB-09)
    • Après paiement : « Le transfert est en cours de traitement » + référence.
      La mise en concurrence des agents est MASQUÉE au client (C6) — retirer
      toute vue d'enchères/offres côté client.
    • Après assignation : bouton « Suivre le transfert », infos utiles de
      l'agent, canal autorisé, itinéraire. Position de l'agent SEULEMENT avec
      consentement explicite (bannière ; refus → pas de carte).

A4. REPOSITIONNEMENT « RECEVOIR » (C1)
    L'écran (tabs)/receive.tsx reste accessible MAIS pas via l'accueil ni un
    onglet. Entrées autorisées : QR de profil (en-tête), contacts, notifications
    de demande, wallet. Vérifier que les actions du hub (demande de paiement,
    scan QR agent, retrait) restent joignables par ces entrées.

A5. WALLET (SF-SB-10)
    • Solde (ledger), devise, 4 actions : « Ajouter de l'argent », « Retirer »,
      « Envoyer à une personne du réseau », « Mes contacts ».
    • Historique paginé + filtre type/période.
    • Rubrique « En attente » : transferts en hold, bouton « Reprendre »,
      date d'expiration.
    • AUCUN plafond de transfert dans le Wallet (il vit dans Profil →
      « Gestion des transferts », SF-SB-21).

A6. AJOUTER DE L'ARGENT (SF-SB-11) — wallet/recharge.tsx
    • Moyens selon pays/disponibilité : carte, Orange Money, MTN Mobile Money,
      espèces via agent (explication « présentez-vous chez un agent, il initie
      le dépôt, vous scannez son QR » — PAS de méthode espèces autonome).
    • RETIRER PayPal des moyens proposés (décision : frais élevés, doublon carte).
    • Champ facultatif « Rajouter un montant pour de futurs transferts ».
    • Total à débiter affiché avant validation.
    • Stepper 4 états reflétant l'état réel PSP : « Débit en cours » →
      « Débit réussi » → « Crédit du compte » → « Paiement en cours ».

A7. MON QR (SF-SB-16) — sbtag.tsx
    • QR de profil en grand + numéro SendBid ; « Partager l'image » ;
      « Régénérer mon QR » (PIN requis, révoque l'ancien) ; « Scanner un QR » ;
      « Importer une image » ; routage par type de QR (profil → fiche contact /
      demande → paiement / guichet → confirmation).

A8. PROFIL EN 5 RUBRIQUES (SF-SB-19→24)
    Informations personnelles · Gestion des transferts (plafonds + consommation,
    historique, bénéficiaires, « Augmenter mon plafond ») · Moyens de paiement
    (cartes tokenisées, OM/MTN flags ; « banque » n'est PAS un moyen) ·
    Informations légales · Support. Plafond UNIQUEMENT dans Gestion transferts.

A9. PAYBID — 3 ONGLETS + EN-TÊTE 2 SOLDES (SF-PB-03)
    Actuellement 7 onglets sous /paybid/(tabs) → restructurer en :
    Accueil (actions rapides + transferts en cours) · Mon Agence/Mon Activité
    (guichets, soldes, réapprovisionnements) · Profil.
    En-tête agent : nom, rôle, agence, guichet actif (sélecteur), DEUX soldes :
    « Solde espèces » (caisse) et « Solde portefeuille » (float). AUCUN wallet
    client dans PayBid.

A10. PAGE AGENTS (SB-14, PB-01)
    Lien « Agents » de l'en-tête SendBid → page PayBid : identifiant, mot de
    passe, « Mot de passe oublié », « Devenez un agent ».

A11. ÉLÉMENTS TRANSVERSES
    • Messages utilisateur du catalogue MSG-01→31 (ton, action proposée).
    • Pas de pop-up bloquant ; liens signés temporaires non réutilisables.
    • Lien « Accueil » masqué sur la route racine (web).
    • Accessibilité : labels, contrastes, navigation clavier (WCAG 2.2 AA).

═══════════════════════════════════════════════════════════════════
5. MISSION B — FONCTIONNALITÉS
═══════════════════════════════════════════════════════════════════

B1. « NUMÉRO SENDBID » (RG-01) : identifiant unique visible sur profil,
    Mon QR, demandes de paiement ; utilisable pour cibler un payeur.

B2. DEMANDE DE PAIEMENT (SB-10, SF-SB-14/15)
    • Création : montant + payeur ciblé facultatif (QR profil / numéro SendBid /
      contact) ; QR affiché ou partagé EN IMAGE ; SUPPRIMER tout lien de
      paiement (C4).
    • Réception : prérempli en lecture seule ; « Payer » + PIN ou « Refuser » ;
      contact inconnu proposé sans bloquer ; un simple clic ne valide jamais.
    • États : créée, vue, payée, refusée, expirée, annulée.

B3. ENVOI INTERNE GRATUIT (SB-18) : scan QR de profil → destinataire affiché →
    montant → « Gratuit » → PIN. Solde/plafond contrôlés serveur.

B4. BÉNÉFICIAIRE « EST-CE BIEN LUI ? » (SF-SB-07) : si le numéro correspond à
    un bénéficiaire/client connu, afficher nom+prénom + Oui/Non ; préfixe
    téléphonique contrôlé vs pays destination (MSG-10).

B5. MOTIF D'ENVOI OBLIGATOIRE (SF-SB-08) : liste de motifs (config, PAR-18)
    enregistrée avec le transfert.

B6. HOLD SOLDE INSUFFISANT (SB-06) : transfert en attente sans mouvement,
    visible dans Wallet « En attente », reprenable après crédit, expiration
    paramétrable (PAR-03).

B7. PAYBID — DEUX SOLDES GUICHET (12.3 SFD) : Solde espèces (caisse) +
    Solde portefeuille (float) ; retrait refusé si caisse insuffisante.

B8. PAYBID — ONBOARDING AGENT (PB-13, SF-PB-15) : formulaire candidature +
    dépôt pièces KYC/KYB + statuts (reçue→instruction Conformité→approuvée/
    refusée) ; aucune opération avant approbation.

B9. KYC CLIENT (SF-SB-27) : liste des demandes avec statut ; palier 1 = état
    civil préalable (nom, prénom, date/lieu naissance, nationalité, n° pièce)
    puis capture VIDÉO de la pièce avec contrôle du vivant ; bascule
    PC→smartphone par lien/QR ; reprise au bon écran.

B10. INSCRIPTION (SB-01) : e-mail vérifié AVANT téléphone ; aucun KYC au
    premier écran ; aucun bouton Google ; liens signés non réutilisables ;
    pas de pop-up bloquant.

B11. CONTACTS (RG-17) : bloqué = ne peut ni écrire ni demander de paiement ;
    « Mes contacts » dans le Wallet ; actions Écrire/Envoyer/Demander/Bloquer.

⚠️ NE PAS IMPLÉMENTER SANS DÉCISION (points ouverts) :
    D-04 (expiration sans agent), D-09 (règle d'attribution), D-12
    (encaissement), D-06 (chat auto), PAR-10 (durée demande à distance),
    O-14 (vérification bénéficiaire/remise), O-15 (réappro float),
    O-20 (wallet commerce), O-21 (routage tickets), wallet multi-devises
    (PAR-21 = P2 désactivé), PB-02 liaison d'appareil (à spécifier avant).

═══════════════════════════════════════════════════════════════════
6. CONTEXTE TECHNIQUE
═══════════════════════════════════════════════════════════════════
Frontend : Expo Router + React Native + export web statique (dist/, servi
sur :8081 via `npx serve dist -l 8081 -s`). Thème : src/themeContext.tsx
(useThemedColors, clair par défaut). API : src/api.ts (axios,
EXPO_PUBLIC_BACKEND_URL dans frontend/.env — actuellement pointé sur
https://sendbid.51-195-109-156.sslip.io ; ne pas committer .env).
Backend : FastAPI + MongoDB, routers/ (auth, wallet, transfers, agent, kyc…),
core/ (config, permissions, deps). Export : `npx expo export --platform web`
(penser --clear si un changement d'.env ne se reflète pas — cache Metro).
Typecheck : `npx tsc --noEmit` depuis frontend/.

Comptes de test : test.boss@sendbid.app / Test@2026 / PIN 112233 (client) ;
agent@paybid.app / Agent@123! (agent). Ne jamais committer .env ni secrets.

═══════════════════════════════════════════════════════════════════
7. VÉRIFICATION OBLIGATOIRE AVANT DE DÉCLARER TERMINÉ
═══════════════════════════════════════════════════════════════════
V1. `npx tsc --noEmit` propre.
V2. `npx expo export --platform web` réussit ; les routes modifiées répondent
    en local (curl HTTP 200 sur localhost:8081).
V3. Parcours manuel décrit écran par écran avec résultat RÉEL observé
    (pas supposé) : accueil, envoi étape 1→2, wallet, profil, recharge, Mon QR.
V4. Aucune régression : les écrans existants restent accessibles.
V5. Aucun secret/PII ajouté au code ni aux fichiers commités.
V6. Ne pas pusher/committer sans demande explicite ; frontend/.env exclu.

═══════════════════════════════════════════════════════════════════
8. FORMAT DU COMPTE RENDU ATTENDU
═══════════════════════════════════════════════════════════════════
1. Liste des changements VUES (écran par écran, fichiers touchés).
2. Liste des changements FONCTIONNALITÉS (comportement, endpoints, fichiers).
3. Tests/vérifications exécutés et résultats réels.
4. Écarts constatés entre l'existant et les fiches SFD non résolus.
5. Questions ouvertes — 5 maximum.
6. Tout ce qui n'a PAS été fait et pourquoi (honnêteté obligatoire).

COMMENCE PAR : lire docs/REFONTE_VUES_FONCTIONNALITES.docx (ou
docs/gen_refonte_doc.py pour la source) + cartographier l'existant, puis
produire la liste des écarts AVANT de coder. Livrer d'abord la MISSION A
(vues), écran par écran, en commençant par l'Accueil SF-SB-06.
```
