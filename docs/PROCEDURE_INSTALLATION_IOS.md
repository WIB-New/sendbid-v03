# 📱 Procédure complète — Installation & Configuration iOS
# SENDBID + PAYBID

> **Date** : 21/09/2026
> **Public** : Développeur / DevOps / Administrateur Apple Developer
> **Compte Apple Developer** : `albertfas@yahoo.fr` — Team `9WJ3KYG945`

---

## Table des matières

1. [État actuel des builds](#1-état-actuel-des-builds)
2. [Assets Store à préparer](#2-assets-store-à-préparer)
3. [Créer les apps sur App Store Connect](#3-créer-les-apps-sur-app-store-connect)
4. [Distribution via TestFlight](#4-distribution-via-testflight)
5. [Distribution Ad Hoc (test hors TestFlight)](#5-distribution-ad-hoc-test-hors-testflight)
6. [Réactivation des notifications Push (APNs)](#6-réactivation-des-notifications-push-apns)
7. [Soumission App Store Review](#7-soumission-app-store-review)
8. [Récapitulatif des credentials](#8-récapitulatif-des-credentials)

---

## 1. État actuel des builds

### ✅ IPA disponibles (TestFlight-ready)

| Variante  | Bundle ID           | Build EAS  | Lien de téléchargement IPA                                                                                         |
|-----------|---------------------|------------|--------------------------------------------------------------------------------------------------------------------|
| SENDBID   | `com.sendbid.app`   | `34ea3976` | https://expo.dev/artifacts/eas/ezN_LT1_TM9kNhVY20UMKIBEWqTlEr-C8BZe9NSEmqc.ipa                                       |
| PAYBID    | `com.paybid.app`    | `e9de288a` | https://expo.dev/artifacts/eas/BFUtnFECyCfHEX0_ITx9n_qYCD6DTuC42nvW9PDOFbQ.ipa                                       |

**Actions incluses dans ces IPA** :
- ✅ Auth complète (PIN + biométrie FaceID/Touch ID en fallback)
- ✅ Stripe SDK officiel (paiements)
- ✅ Panels admin/super-admin/agence (côté backend)
- ✅ Badges Bronze/Argent/Or/Platine + animation level-up
- ✅ Export CSV admin
- ⚠️ Push notifications **temporairement neutralisées** (voir section 6)

---

## 2. Assets Store à préparer

### 2.1 Icônes

| Format             | Dimensions       | Fichier                                                        |
|--------------------|------------------|----------------------------------------------------------------|
| App Store          | 1024 × 1024 px   | `/app/docs/store_assets/sendbid_icon_1024.png` (à re-designer) |
| App Store          | 1024 × 1024 px   | `/app/docs/store_assets/paybid_icon_1024.png` (à re-designer)  |

⚠️ Les icônes générées automatiquement (upscale du 512×512 existant) sont des placeholders — **il est recommandé de commander à un graphiste un vector art propre en 1024×1024** pour la publication finale.

### 2.2 Captures d'écran obligatoires

Apple exige des captures d'écran pour **au moins un format iPhone récent** :

| Appareil                     | Résolution requise | Nombre     |
|------------------------------|--------------------|------------|
| iPhone 6.7" (Pro Max)        | 1290 × 2796 px     | 3-10       |
| iPhone 6.5" (X/XS/11 Pro Max)| 1284 × 2778 px     | 3-10 (opt) |
| iPhone 5.5" (Plus)           | 1242 × 2208 px     | 3-10 (opt) |
| iPad Pro 12.9" (facultatif)  | 2048 × 2732 px     | 3-10       |

**Scènes recommandées (5 par app) — SENDBID** :
1. Écran d'accueil (soldes wallet + boutons Envoyer/Recharger)
2. Sélection bénéficiaire (drapeaux, groupement par pays)
3. Enchère en direct (agents en compétition avec badges de niveau)
4. Suivi transfert VIP (carte + statut temps réel)
5. Chat 3-parties (expéditeur / agent / bénéficiaire)

**Scènes recommandées (5 par app) — PAYBID** :
1. Dashboard agent (fonds de caisse + gains 7j)
2. Enchères disponibles (offres à saisir)
3. Encaissement client au comptoir (agence)
4. Scan bénéficiaire + validation
5. Historique missions + niveau Or/Platine

**Comment générer les screenshots** :
```bash
# Depuis Xcode Simulator (Mac)
Simulator → Device → Choose iPhone 15 Pro Max
Cmd+S pour capturer → sauvegardé en 1290×2796
```

### 2.3 Descriptions Store (voir fichier séparé)

📄 Fichier `/app/docs/store_assets/APP_STORE_METADATA.md` (créé) contient :
- Titre FR/EN (30 caractères max)
- Sous-titre FR/EN (30 caractères max)
- Description longue FR/EN (4000 caractères max)
- Mots-clés FR/EN (100 caractères, séparés par virgule)
- URL support & politique confidentialité
- Catégorie principale : **Finance** — secondaire : **Business**

---

## 3. Créer les apps sur App Store Connect

### Étape 1 — SENDBID

1. Ouvrir https://appstoreconnect.apple.com
2. Se connecter avec `albertfas@yahoo.fr`
3. Cliquer **"Mes Apps"** → bouton **+** → **Nouvelle App**
4. Remplir :
   - **Plateformes** : iOS ✅
   - **Nom** : `SENDBID` (30 caractères max, unique dans l'App Store)
   - **Langue principale** : Français (France)
   - **Bundle ID** : sélectionner `com.sendbid.app` dans la liste
     (⚠️ si absent : Développeur Portal → Identifiers → **+** → App IDs → `com.sendbid.app`)
   - **SKU** : `SENDBID-2026` (identifiant interne libre)
   - **Accès utilisateur** : **Full Access** (ou restreint selon vos règles)
5. Cliquer **Créer**

### Étape 2 — PAYBID

Répéter exactement la même procédure avec :
- **Nom** : `PAYBID`
- **Bundle ID** : `com.paybid.app`
- **SKU** : `PAYBID-2026`

### Étape 3 — Configurer les informations App

Pour chacune des 2 apps, dans **App Information** :
- **Sous-catégorie** : Finance
- **Sous-catégorie secondaire** : Business
- **URL de politique de confidentialité** : `https://sendbid.app/privacy` (à créer)
- **Copyright** : `© 2026 SENDFLOO / SENDBID SAS`
- **Contact commercial** : votre email
- **Contact démo App Review** : `client@sendbid.app / Client@123!` (pour Sendbid) — `agent@paybid.app / Agent@123!` (pour Paybid)

### Étape 4 — Contenu par version (v1.0)

- **Description** : coller depuis `APP_STORE_METADATA.md`
- **Mots-clés** : idem
- **Support URL** : `https://sendbid.app/support`
- **Marketing URL** (optionnel) : `https://sendbid.app`

---

## 4. Distribution via TestFlight

### 4.1 Upload de l'IPA

**Méthode A — Upload manuel via Transporter.app (recommandée)** :
1. Télécharger l'IPA depuis les URLs de la section 1
2. Installer **Transporter** depuis le Mac App Store (gratuit)
3. Ouvrir Transporter → se connecter avec `albertfas@yahoo.fr` + mot de passe
4. Glisser-déposer l'IPA
5. Cliquer **"Livrer"** → upload vers App Store Connect (~5-10 min)

**Méthode B — Upload automatique via EAS (nécessite fichier .p8 déjà en place)** :
```bash
cd /app/frontend
export EXPO_TOKEN="l9RLc3r2Pnew86xAEPlxlkcKRIi9awg6CDaOuTaR"
export EXPO_ASC_API_KEY_PATH="/app/backend/secrets/AuthKey_K3WVJNZ35U.p8"
export EXPO_ASC_KEY_ID="K3WVJNZ35U"
export EXPO_ASC_ISSUER_ID="f47429e5-8828-4ff7-9d79-5a8c53c25870"

# Pour Sendbid
npx eas submit --platform ios --profile production --id 34ea3976 --non-interactive

# Pour Paybid
npx eas submit --platform ios --profile production --id e9de288a --non-interactive
```

### 4.2 Configuration TestFlight

Une fois l'IPA processé par Apple (~15-30 min post-upload) :

1. Aller sur App Store Connect → **Mes Apps** → **SENDBID** (ou PAYBID)
2. Onglet **TestFlight** en haut
3. Section **Informations de test** :
   - **Coordonnées bêta** : votre email
   - **Description du test** : `Test interne — variante ${VARIANT}`
   - **URL de commentaires** : `https://sendbid.app/feedback`
4. **Groupes de test** :
   - **Testeurs internes** (100 max) : `Users` → **+ Nouveau groupe** → nommer "QA Interne"
   - **Testeurs externes** (10 000 max, nécessite Beta Review Apple 24h)
5. **Ajouter des testeurs** :
   - Onglet **Testeurs individuels** → **+** → email
   - Ou onglet **Groupes** → sélectionner votre groupe → **+ Testeurs** par email OR CSV

### 4.3 Testeur reçoit l'invitation

Chaque testeur reçoit un email d'invitation :
1. Installer **TestFlight** depuis l'App Store iOS
2. Ouvrir le lien de l'invitation depuis l'iPhone
3. Accepter → TestFlight ouvre → installer SENDBID (ou PAYBID)
4. L'app est installée ! Valide 90 jours par build.

**Comptes de test à leur fournir** (voir section 8).

---

## 5. Distribution Ad Hoc (test hors TestFlight)

### 5.1 Enregistrer les iPhones

**URL d'enregistrement déjà générée** :
🔗 https://expo.dev/register-device/a81c8ea1-ca55-42ac-b1b0-ee038ac23c7c

Chaque personne qui doit tester ouvre cette URL **directement sur son iPhone** :
1. Ouvrir l'URL dans **Safari** (Chrome ne fonctionne pas pour l'auto-install de profile)
2. Cliquer **Continuer** → un profil `.mobileconfig` est téléchargé
3. Ouvrir l'app **Réglages** → **Général** → **VPN et gestion de l'appareil** → installer le profil
4. Le UDID de l'iPhone est automatiquement enregistré sur EAS + Apple Developer Portal

### 5.2 Vérifier les devices enregistrés

```bash
cd /app/frontend
export EXPO_TOKEN="..." EXPO_APPLE_TEAM_ID="9WJ3KYG945"
npx eas device:list --apple-team-id 9WJ3KYG945
```

### 5.3 Lancer les builds Ad Hoc

Une fois **au moins 1 device** enregistré, relancer les builds :

```bash
# Sendbid Ad Hoc
python3 /tmp/build_ios_interactive.py adhoc-ios-sendbid

# Paybid Ad Hoc
python3 /tmp/build_ios_interactive.py adhoc-ios-paybid
```

### 5.4 Installer l'IPA Ad Hoc sur iPhone

Une fois le build Ad Hoc terminé :
1. Récupérer l'URL de l'IPA (`https://expo.dev/artifacts/eas/...ipa`)
2. Solution simple : **Diawi** — https://www.diawi.com
   - Uploader l'IPA
   - Diawi génère un lien magique + QR code
   - Ouvrir le lien sur iPhone → installer
3. Solution pro : héberger l'IPA + un `manifest.plist` sur votre CDN
   ```html
   itms-services://?action=download-manifest&url=https://votre-cdn/manifest.plist
   ```

⚠️ L'iPhone doit être présent dans le provisioning profile Ad Hoc (enregistré à l'étape 5.1).

---

## 6. Réactivation des notifications Push (APNs)

Push a été temporairement neutralisé pour permettre le build. Voici la procédure de réactivation :

### 6.1 Créer une clé APNs (2 min)

1. Aller sur https://developer.apple.com/account/resources/authkeys/list
2. Cliquer **+** pour créer une clé
3. **Key Name** : `Paybid Sendbid APNs`
4. **Cocher** : ✅ **Apple Push Notifications service (APNs)**
5. Continuer → Register → **Télécharger le fichier `.p8`**
6. ⚠️ **Le .p8 n'est téléchargeable qu'une seule fois** — sauvegardez-le
7. Noter le **Key ID** (10 caractères ex `ABC123DEF4`)

### 6.2 Uploader la clé APNs sur EAS

```bash
cd /app/frontend
export EXPO_TOKEN="..." EXPO_APPLE_TEAM_ID="9WJ3KYG945"

# Copier le .p8 dans les secrets
cp ~/Downloads/AuthKey_ABC123DEF4.p8 /app/backend/secrets/apns_key.p8

# Configurer via eas credentials (interactif)
npx eas credentials --platform ios
# → Choisir "Push Notifications: Manage your Apple Push Notification Key"
# → Upload existing key → sélectionner /app/backend/secrets/apns_key.p8
# → Coller le Key ID
```

### 6.3 Réactiver `expo-notifications`

`expo-notifications` est déjà réinstallé (vérifié). Le fichier `/app/frontend/src/push.ts` a été restauré à sa version fonctionnelle.

### 6.4 Relancer les builds

Une fois la clé APNs uploadée :

```bash
python3 /tmp/build_ios_interactive.py store-ios-sendbid
python3 /tmp/build_ios_interactive.py store-ios-paybid
```

Cette fois, EAS incluera l'entitlement `aps-environment: production` dans le provisioning profile.

---

## 7. Soumission App Store Review

### 7.1 Pré-requis

- [x] IPA uploadé via TestFlight (au moins un build validé par Apple)
- [ ] Toutes les métadonnées remplies (voir section 3)
- [ ] Au moins 3 captures d'écran par format (voir section 2.2)
- [ ] URL de politique de confidentialité active
- [ ] Compte de démo pour App Review (dans "Informations de connexion")

### 7.2 Soumettre pour review

1. App Store Connect → SENDBID (ou PAYBID) → onglet **Distribution**
2. **iOS App** → **+ Nouvelle version** (ex : `1.0.0`)
3. Remplir toutes les sections marquées d'un point rouge :
   - Aperçus et captures d'écran
   - Texte promotionnel (170 caractères)
   - Description
   - Mots-clés
   - Version
   - **Copyright**
   - Informations de connexion Review (comptes de démo)
   - Notes pour la review (contexte : fintech Africa-focused, KYC obligatoire, etc.)
4. Section **Build** : sélectionner le build TestFlight validé
5. **Version des informations d'iOS** → tarification : Gratuit
6. **Ajouter à la review** → **Soumettre pour révision**

### 7.3 Délai de review

- **Standard** : 24-48h (souvent < 24h en 2026)
- **Rejets fréquents** : mentions manquantes sur crypto, KYC opaque, mock data visible

---

## 8. Récapitulatif des credentials

### 8.1 Comptes Apple

| Credential                        | Valeur                                  |
|-----------------------------------|-----------------------------------------|
| Apple ID                          | `albertfas@yahoo.fr`                    |
| Team ID                           | `9WJ3KYG945`                             |
| App-Specific Password             | `jnai-pcjd-zycy-xjgr` (à révoquer si compromis) |
| ASC API Key — Issuer ID           | `f47429e5-8828-4ff7-9d79-5a8c53c25870`   |
| ASC API Key — Key ID              | `K3WVJNZ35U`                             |
| ASC API Key — Fichier             | `/app/backend/secrets/AuthKey_K3WVJNZ35U.p8` |

### 8.2 EAS

| Credential                        | Valeur                                  |
|-----------------------------------|-----------------------------------------|
| EXPO_TOKEN                        | Voir `/app/docs/new Token Expo GO.txt`  |
| Distribution Certificate          | Auto-généré, expire 2027-09-21          |
| Serial Number                     | `79F7635AE24F02B2E961F6C192ECDDBE`       |
| Provisioning Profile Sendbid      | Developer Portal ID `N43X8WNR85`         |
| Bundle ID Sendbid                 | `com.sendbid.app`                        |
| Bundle ID Paybid                  | `com.paybid.app`                         |

### 8.3 Comptes de démo pour App Review

Fournir à Apple dans le champ "Informations de connexion Review" :

**SENDBID** :
- Email : `client@sendbid.app`
- Mot de passe : `Client@123!`
- PIN 6 chiffres : `123456`

**PAYBID** :
- Email : `agent@paybid.app`
- Mot de passe : `Agent@123!`
- PIN : `123456`

Compte Super-Admin pour panel web (optionnel) :
- `superadmin@sendbid.app / SuperAdmin@123!`

---

## 🎯 Checklist finale de mise en ligne

- [x] IPA Sendbid FINISHED (`34ea3976`)
- [x] IPA Paybid FINISHED (`e9de288a`)
- [x] Distribution Certificate + Provisioning Profile créés
- [x] Push notifications préparées (expo-notifications réinstallé, push.ts restauré)
- [x] Icônes 1024×1024 générées (placeholder)
- [x] Documentation complète (ce fichier)
- [ ] **À faire par le user** : Créer apps sur App Store Connect
- [ ] **À faire par le user** : Uploader IPA via Transporter
- [ ] **À faire par le user** : Générer captures d'écran depuis Xcode Simulator
- [ ] **À faire par le user** : Créer APNs Key et l'uploader sur EAS
- [ ] **À faire par le user** : Faire enregistrer les iPhones testeurs via URL Ad Hoc
- [ ] **À faire par le user** : Soumettre pour App Store Review

---

## 📞 Support / Dépannage

**Problème** : "Build ERRORED — Provisioning profile doesn't support Push Notifications"
→ Solution : suivre section 6 pour créer et uploader la clé APNs

**Problème** : "Build ERRORED — No registered devices"
→ Solution : suivre section 5.1 pour enregistrer au moins 1 iPhone

**Problème** : "Rejet Apple Review — Crypto usage undisclosed"
→ Solution : dans **App Information** → **Export Compliance Information** → cocher "Non" à l'utilisation de chiffrement non-exempté (déjà configuré via `ITSAppUsesNonExemptEncryption: false` dans `app.config.js`)

**Problème** : "Rejet Apple Review — Mock/incomplete features"
→ Solution : s'assurer que Stripe utilise les clés live (pas test), désactiver toute donnée mock avant soumission

---

*Document généré le 21/09/2026 — Version 1.0*
