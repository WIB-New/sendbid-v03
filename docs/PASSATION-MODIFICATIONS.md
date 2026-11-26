# SendBid / PayBid — Document de passation

> Document de reprise en main : état du projet, modifications récentes
> appliquées, et modifications restant à appliquer — **page par page**,
> du lancement de l'application jusqu'aux écrans profonds.

---

## 1. Accès au projet

| Élément | Valeur |
|---|---|
| **Dépôt GitHub** | `https://github.com/WIB-New/sendbid-v03.git` |
| **Branche de travail** | `main` |
| **Structure** | Monorepo : `backend/` (FastAPI + MongoDB) · `frontend/` (Expo SDK 54, Expo Router — web + mobile) |
| **API production** | `https://sendbid.51-195-109-156.sslip.io` (utilisée aussi par le serveur de dev) |
| **Microservice FX** | `api-forexplatform.sendbid.app` (taux de change temps réel, clé `FXP_API_KEY`) |

## 2. Lancer l'environnement de test

```bash
# 1. Exporter le bundle web (OBLIGATOIRE après chaque modif frontend)
cd frontend
EXPO_PUBLIC_BACKEND_URL="" npx expo export -p web

# 2. Servir le bundle + proxifier /api vers la production
cd ..
node scripts/dev-lan.js
# → http://<IP-LAN>:8081   (ex. http://192.168.1.167:8081)
```

- Le service worker **ne met plus rien en cache** (version auto-destructrice) : un simple **F5** suffit pour voir les modifications.
- `EXPO_PUBLIC_BACKEND_URL=""` force l'app à appeler `/api` en same-origin → le proxy `dev-lan.js` relaie vers la prod (contourne la CORS).
- Backend testé : `GET http://<IP-LAN>:8081/api/health` → `{"status":"ok","mongo":"up"}`.

---

## 3. Légende

| Marque | Signification |
|---|---|
| ✅ | Modification **déjà appliquée** et poussée sur `main` |
| 🔲 | Modification **à appliquer** (validée ou suggérée) |
| ⚠️ | **Décision requise** du chef de projet |

---

## 4. Parcours d'entrée — du lancement à l'authentification

| Page (route) | Rôle | État / modifications |
|---|---|---|
| `/` → `app/index.tsx` | Splash / routage initial | ✅ Redirige selon session : `welcome` / `language-select` / `(tabs)` |
| `/language-select` | Choix de langue (7 langues : FR EN ES DE IT PT AR) | ✅ Écran dédié créé — affiché quand la langue détectée n'est pas supportée (`needsLangPick`) |
| `/welcome` `app/welcome.tsx` | Page d'accueil publique | Inchangé |
| `/landing` `/landing/paybid` | Landing pages marketing | Inchangé |
| `/onboarding` | Carrousel de présentation | Inchangé |
| `/signup` | Inscription | Inchangé (conserve `CountryFlag`, OTP par email) |
| `/login` | Connexion | Inchangé |
| `/verify-otp` | Vérification code email | Inchangé |
| `/create-pin` | Création du PIN transaction | Inchangé |
| `/forgot-password` `/reset-password` | Récupération mot de passe | Inchangé |

**À appliquer :**
- 🔲 Harmoniser visuellement `welcome`/`onboarding` avec la nouvelle charte (headers navy + CTA pilule verte) validée sur les écrans connectés.

---

## 5. Onglets principaux — `(tabs)`

### 5.1 `/` Accueil — `app/(tabs)/index.tsx`

**Modifications appliquées (maquette validée) :**
- ✅ Header navy : avatar initiales, « Bonjour, » + prénom sur 2 lignes, icônes QR + cloche (badge non-lus) dans des ronds blancs bordés, logo SendBid carré teal à droite
- ✅ Chip **« Choisir bénéficiaire »** → modale de recherche + « + Ajouter un bénéficiaire »
- ✅ **Règle métier appliquée : 1 bénéficiaire = 1 pays** — la sélection d'un bénéficiaire remplit automatiquement le pays destination (lecture seule, drapeau + ✕ pour désélectionner) ; le sélecteur de pays a été **entièrement retiré** de la carte
- ✅ CTA **« Envoyer de l'argent »** : pilule verte `#0E9F6E`, flèche → à droite
- ✅ « Mes transferts » : cartes séparées, avatar initiales, nom, date+heure, montant signé ±, `StatusChip` (incl. statut « Reçu » vert pour `/transfers/for-me`)
- ✅ « Voir tout » → `/(tabs)/transfers` (les transferts uniquement — plus les opérations wallet mélangées)
- ✅ Clic sur un reçu → `/transfer/received?expand=<id>` (carte dépliée directement)

**À appliquer / décisions :**
- ⚠️ La carte envoie toujours `wallet.currency` (portefeuille principal) — cohérent avec le backend actuel
- 🔲 Aligner la typographie/espacements restants au pixel près si la maquette évolue

### 5.2 `/wallet` Portefeuille — `app/(tabs)/wallet.tsx`

**Modifications appliquées :**
- ✅ Header : avatar initiales (→ profil) + icônes **contacts** (`/contacts`) et **QR scan** (`/qrscan`)
- ✅ Cartes devises **translucides sur fond navy** : drapeau + symbole blanc, solde blanc, œil circulaire (masque le solde) sur la carte active, carte active légèrement plus claire
- ✅ « + Ajouter » pointillé → modale d'ouverture de portefeuille (avec drapeaux)
- ✅ Actions : **Recharger / Retirer / Envoyer / Virer** (→ `/wallet/recharge`, `/wallet/withdraw`, `/wallet/p2p`, `/wallet/bank-transfer`)
- ✅ **Chaque action passe `?currency=<carte sélectionnée>`** — backend accepte `currency` sur `/wallet/p2p`, `/withdraw`, `/withdraw-qr`, `/recharge-qr` (nouveau helper `wallet_for`, fallback principal = rétrocompatible)
- ✅ « Mes opérations » : groupées par jour (« Mercredi 18 novembre »), avatar initiales, contrepartie + date, montant +vert / −sombre, `StatusChip` seulement si ≠ COMPLETED, filtre « Toutes ▾ »
- ✅ **Les opérations sont filtrées par la devise de la carte sélectionnée**
- ✅ Convertisseur **refait** : 2 cartes empilées (Vous convertissez ⇅ Vous recevez), calcul automatique (debounce 500 ms), destination limitée aux portefeuilles existants, présélection si 2 wallets, guide si 1 seul wallet
- ✅ Fond blanc dur retiré — surfaces en blanc translucide 55 %
- ✅ Onglet renommé « Portefeuille » dans les dictionnaires

**À appliquer :**
- 🔲 Solde affiché dans `recharge`/`withdraw` = celui du portefeuille sélectionné (fait pour p2p/bank-transfer ; à généraliser si souhaité)

### 5.3 `/transfers` Mes transferts — `app/(tabs)/transfers.tsx`

**Modifications appliquées :**
- ✅ Lignes alignées sur l'accueil : initiales, nom, date, montant ±, chip statut
- ✅ **Fusion envoyés + reçus** (`/transfers` + `/transfers/for-me`), reçus : nom de l'expéditeur (`sender_name`), +vert, chip « Reçu » seulement si terminé
- ✅ Filtre période par défaut « mois » → **« trimestre »** (un reçu ancien ne disparaît plus)

**À appliquer :**
- ⚠️ `/transfers/for-me` ne renvoie **que les reçus cash** — les reçus MoMo/banque sont invisibles. Extension backend à décider (`core.py:396`)
- 🔲 Les compteurs en en-tête (total/en cours/terminés) incluent reçus+envoyés — à confirmer métier

### 5.4 `/receive` Recevoir — `app/(tabs)/receive.tsx`

- Inchangé (QR de réception + tag @SB)

### 5.5 `/profile` Profil — `app/(tabs)/profile.tsx`

**Modifications appliquées :**
- ✅ Header avatar + QR/notif, photo centrée + badge ✓, nom + `@SB<profile_id>`
- ✅ 6 lignes menu blanches + chevrons, badge rouge « Gérer les transferts » (compteur réel), chip « 24/7 » sur Support, « Se déconnecter » rose, footer « SendBid v{ver} · Agréé ACPR »

---

## 6. Flux Transfert — `app/transfer/*`

| Page | Rôle | État / modifications |
|---|---|---|
| `new.tsx` | Étape 1 : pays/mode/bénéficiaire/montant | ✅ Pré-sélection `beneficiary_id` depuis l'accueil (pays hérité du bénéficiaire) |
| `details.tsx` | Étape 2 : motif + source des fonds | 🔲 **Renommer en `step2.tsx`** — le nom trompe (ce n'est pas un détail de transfert) |
| `recap.tsx` | Étape 3 : récap + PIN + draft/confirm | 🔲 Factoriser le payload `/draft` dupliqué 2× (`buildDraftPayload()`) ; 🔲 envoyer `vip_delivery`/`vip_express`/`vip_fee_amount` (feature VIP morte côté client — voir §8) |
| `success.tsx` | Animation succès | Inchangé |
| `[id].tsx` | Détail/suivi du transfert | Inchangé (annulation, relance, enchères, PDF) |
| `received.tsx` | Transferts reçus à retirer | ✅ Param `?expand=<id>` pour déplier une carte précise |
| `map.tsx` | Carte agent assigné | Inchangé |
| `auction.tsx` `live-offers.tsx` | Enchères agents | Inchangé |
| `chat.tsx` `call.tsx` | Communication expéditeur/agent | Inchangé |
| `receipt.tsx` | Reçu d'un transfert | Inchangé |
| `agent-assigned.tsx` | Notification agent assigné | Inchangé |

## 7. Flux Wallet — `app/wallet/*`

| Page | État / modifications |
|---|---|
| `recharge.tsx` | ✅ Lit `?currency` + envoie `currency` à `/recharge-qr` |
| `withdraw.tsx` | ✅ Idem pour `/withdraw` + `/withdraw-qr` |
| `p2p.tsx` | ✅ Idem + solde affiché = portefeuille sélectionné |
| `bank-transfer.tsx` | ✅ Idem (envoie `currency` à `/wallet/withdraw`) |
| `request.tsx` `pay-request/[id].tsx` `op/[id].tsx` `cashin-agent.tsx` | Inchangés |

## 8. Points ouverts & décisions requises

| # | Sujet | Détail | Décision |
|---|---|---|---|
| 1 | **Cap des frais** | Création : max **10 %** (`TransferDraftIn le=10`) — Relance enchère : jusqu'à **15 %** (`auction.py`) | ⚠️ Aligner ? |
| 2 | **Livraison VIP** | Backend complet (`vip_delivery`, `vip_express`, `vip_fee_amount`) mais le client n'envoie jamais les champs → feature morte | ⚠️ Finir ou supprimer ? |
| 3 | **Reçus non-cash** | `/transfers/for-me` = cash uniquement | ⚠️ Étendre à MoMo/banque ? |
| 4 | **Statuts morts** | `PROCESSING_BANK`/`PROCESSING_MOMO` listés mais jamais émis (backend n'émet que `PROCESSING`) | 🔲 Nettoyer ou émettre |
| 5 | **`operations.tsx`** | Écran orphelin **supprimé** cette session | ✅ fait |
| 6 | **Backend non redéployé** | Les params `currency` des actions wallet attendent le prochain déploiement prod | ⚠️ Déployer |

## 9. PayBid (app agent) — `app/paybid/*`

Aucune modification cette session — **restylage non commencé**.

| Zone | Écrans | À appliquer |
|---|---|---|
| Auth | `login`, `signup` | 🔲 Aligner sur la charte SendBid |
| Tabs | `index` (accueil agent), `auctions`, `transfers`, `wallet`, `earnings`, `account`, `profile` | 🔲 Restylage maquette à fournir |
| Ops agent | `scan`, `cash`, `cashbox/[id]`, `cash-recharge`, `float`, `movements`, `agency/*`, `loan-request`, `transfer/[id]` | 🔲 Restylage maquette à fournir |

## 10. Admin & Partner — `app/admin/*`, `app/partner/*`, `app/agent/*`

Inchangés (panneaux internes : users, agents, transferts, réconciliation, scan agent).

## 11. Écrans secondaires (profil & réglages)

`personal-info`, `settings`, `preferences` (✅ devises centralisées `SUPPORTED_CURRENCIES`), `security`, `sessions`, `documents`, `kyc/*`, `payment-methods*`, `limits`/`payment-caps`, `sbtag`, `qrscan`, `contact-scan`, `loyalty`, `referral`, `ratings`, `support`, `support-chat`, `disputes*`, `notifications*`, `profile-*`, `scheduled-transfers`, `verify-transfer`, `receipts`, `legal`, `profile-rgpd`, `beneficiaries*`, `contacts`, `contact`, `pickup`, `payreq/[id]`, `change-pin`, `change-password`, `chat/[transferId]`, `transfer-statuses` (🔲 nettoyer statuts morts §8.4).

→ 🔲 Restylage global non commencé : reprendre la charte (navy `#0B2545`, teal `#14B8A6`, vert CTA `#0E9F6E`, fond `#F4F7FD`).

---

## 12. Sécurité — ACTIONS REQUISES

- ⚠️ **`doployapikey`** (racine repo) contient une clé API Dokploy + un mot de passe applicatif Gmail **déjà exposés dans git** → régénérer les deux, purger le fichier de l'historique, l'ajouter à `.gitignore`.
- ✅ `tsc --noEmit` : **0 erreur** sur tout le frontend.
- Auth transaction : PIN + `transaction_token` + biométrie (`PinGate`) sur toutes les opérations financières — inchangé.

## 13. Correspondance des maquettes reçues (annexe)

> Chaque maquette identifiée, son écran actuel, ce qui correspond déjà,
> et ce qui reste à appliquer.

### 13.1 Maquette « Détail de l'opération » (planche 1 — 7 écrans)

**Contenu maquette :** carte navy avec icône (œil / téléchargement / ✓ vert),
gros montant signé (`−150,00 €`, `+400,00 €`, `+150,00 €`, `−200,00 €`),
checklist « Étapes du transfert » (✓ Virement effectué, ✓ Validation du
destinataire, …), bouton pilule verte, panneau « Aidez X à suivre son virement ».

**Écran actuel correspondant :** `app/wallet/op/[id].tsx` (déjà style Wise).

| Élément maquette | État actuel | À appliquer |
|---|---|---|
| Hero navy + gros montant | ✅ fait | — |
| Checklist étapes | ✅ « Mises à jour » = timeline identique | 🔲 Renommer l'onglet « Étapes du transfert » si fidélité maquette |
| Onglet Informations (RIB, détails) | ✅ fait | — |
| Partager avec le bénéficiaire | ✅ lien « Partager » | 🔲 Panneau « Aidez X à suivre son virement » (bottom-sheet dédiée) |
| **CTA « Échanger la devise »** | ❌ absent | 🔲 Nouveau bouton → ouvre le convertisseur pré-rempli sur la devise de l'opération |
| Télécharger la confirmation PDF | ✅ fait | — |

### 13.2 Maquette « Récapitulatif » (planche 2 — 3 écrans du haut)

**Contenu :** détails du transfert en lignes (bénéficiaire, mode, montant,
frais, taux), total en vert `65 556 F CFA`, bouton « Confirmer ».

**Écran actuel :** `app/transfer/recap.tsx` — ✅ structure identique
(lignes de détail + total + Confirmer paiement). 🔲 Vérifier au pixel
l'ordre des lignes et la mise en avant du total (fond vert clair).

*Note : les vignettes « Virement… ▶ PLAY » sont des vidéos de la maquette,
pas des écrans.*

### 13.3 Maquettes Auth (planche 3 — 4 écrans du haut)

| Maquette | Écran actuel | État |
|---|---|---|
| « Vérification de votre adresse email » | `app/(auth)/verify-otp.tsx` (`isEmail`) | ✅ existe — vérifier le restyle |
| « Vérification de votre numéro de téléphone » | **même fichier** (bascule phone) | ✅ existe — même remarque |
| « Créer un code PIN à 4 chiffres » | `app/(auth)/create-pin.tsx` | ✅ existe — pavé numérique + ronds présents |
| « Confirmer votre PIN » | **même fichier** (2ᵉ étape) | ✅ existe |

🔲 À appliquer : icône dans un cercle navy en haut, texte explicatif en
2 lignes, style du pavé (comme sur la maquette).

### 13.4 Maquettes « Détail opération / choix du mode » (planche 3 — 4 écrans du bas)

**Contenu :** chips de mode de remise (Espèces / Virement bancaire /
Portefeuille mobile), champs destinataire, et un état d'erreur (bandeau
rouge « Transfert bloqué »).

**Écran actuel :** `app/transfer/new.tsx` — ✅ les 3 modes existent
avec les mêmes libellés/icônes. 🔲 Ajouter l'état d'erreur en bandeau
rouge (actuellement erreur texte simple).

### 13.5 Maquette « Nouveau bénéficiaire » (planche 4)

**Contenu :** Nom, Prénom, Email, Téléphone (+221 + drapeau), Adresse,
Pays (Sénégal + drapeau), Code postal, Ville, Relation, Mode de remise
enregistré (3 chips), Opérateur, bouton « Enregistrer » vert.

**Écran actuel :** `app/beneficiaries/add.tsx` — ✅ **quasi identique** :
tous les champs existent (PhoneFieldSplit avec indicatif+drapeau,
autocomplete pays/ville, chips Relation, chips mode de remise cash/bank/momo,
opérateur MoMo, IBAN pour bank). 🔲 Restyle léger (ordre des champs,
bouton « Enregistrer » en pilule verte centrée).

---

## 14. Synthèse des chantiers à lancer (ordre suggéré)

| Priorité | Chantier | Écrans |
|---|---|---|
| 1 | CTA « Échanger la devise » sur le détail opération | `wallet/op/[id].tsx` |
| 2 | Bottom-sheet « Aidez X à suivre son virement » | `wallet/op/[id].tsx` |
| 3 | Étendre `/transfers/for-me` aux reçus MoMo/banque | backend `core.py` |
| 4 | Restyle auth (OTP email/téléphone, PIN) | `verify-otp`, `create-pin` |
| 5 | Bandeau erreur bloquée style maquette | `transfer/new.tsx` |
| 6 | Renommer `details.tsx` → `step2.tsx` + factoriser draft payload | `transfer/*` |
| 7 | Aligner cap frais relance (10 vs 15 %) | `auction.py` |
| 8 | Restyle PayBid (aucune modif encore) | `paybid/*` |
| 9 | Décision VIP (finir ou retirer) | `details.tsx` + backend |
| 10 | Redéployer le backend (params `currency` en attente) | infra |

---

## 15. Système transverse

| Sujet | État |
|---|---|
| `SUPPORTED_CURRENCIES` centralisé (`src/utils/money.ts`) | ✅ fait |
| `StatusChip` : statut `RECEIVED` → « Reçu » traduit en 7 langues | ✅ fait |
| Service worker : vide les caches + s'auto-désinstalle (dev) | ✅ fait |
| `dev-lan.js` : `sw.js`/manifest servis `no-cache` | ✅ fait |
| Conversion `convert-quote`/`convert` + `wallet_for(currency)` | ✅ fait |
| TypeScript : 0 erreur | ✅ |
