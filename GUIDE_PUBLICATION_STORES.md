# GUIDE DE PUBLICATION — GOOGLE PLAY STORE + APPLE APP STORE
**SENDBID (com.sendbid.app) · PAYBID (com.paybid.app)**
Sources officielles citées à chaque étape pour vérification.

---

# PARTIE 1 — GOOGLE PLAY STORE (Android)

## Étape 0 — Coût et prérequis
- **25 USD, paiement unique** — création du compte Google Play Console
  Source : https://support.google.com/googleplay/android-developer/answer/6115435
- Un compte Google + validation d'identité (carte d'identité ou passeport pour les comptes personnels ; documents d'entreprise pour un compte organisation)
  Source : https://support.google.com/googleplay/android-developer/answer/13677265
- ⚠️ **Comptes personnels créés après nov. 2023** : obligation de faire tester l'app par **20 testeurs pendant 14 jours** avant d'accéder à la production. Contournement : créer un compte **organisation** (nécessite un numéro D-U-N-S pour l'entreprise — gratuit mais ~2-5 semaines de délai : https://www.dnb.com/duns-number/lookup.html)
  Source : https://support.google.com/googleplay/android-developer/answer/14151465

## Étape 1 — Build de production (AAB, pas APK)
Le Play Store exige un **Android App Bundle** (.aab), pas un APK. Déjà configuré dans `eas.json` :
```bash
APP_VARIANT=sendbid eas build --profile production-sendbid --platform android
APP_VARIANT=paybid  eas build --profile production-paybid  --platform android
```
Le keystore de signature est géré automatiquement par EAS (recommandé).
Source : https://docs.expo.dev/build-reference/app-signing/

## Étape 2 — Fiche Play Console (par app, ×2)
Pour chaque application dans https://play.google.com/console :
1. **Créer l'application** → nom (SENDBID / PAYBID), langue par défaut, type (application), gratuite
2. **Fiche du store** :
   - Description courte (80 car.) + longue (4000 car.)
   - Icône 512×512 PNG — déjà dans `assets/images/`
   - Bannière 1024×500 (feature graphic)
   - **2 captures d'écran minimum** par format (téléphone) — les prendre depuis l'APK de preview installé
   - Catégorie : Finance
3. **Classification du contenu** : questionnaire IARC — app financière, pas de contenu sensible
4. **Public cible** : 18+ (services financiers)
5. **Déclaration de sécurité des données** (Data safety) — formulaire détaillé : collecte email/téléphone/pièces d'identité (KYC), partage avec prestataires de paiement
6. **Politique de confidentialité** — URL OBLIGATOIRE pointant vers une page publique
   ⚠️ **BLOQUANT ACTUEL** : `/privacy` n'existe pas encore sur le serveur — voir actions P0
7. **Application financière** : Google exige une déclaration spéciale « Financial Services » + licence/justificatif selon pays ciblés
   Source : https://support.google.com/googleplay/android-developer/answer/13823041

## Étape 3 — Déploiement
1. Production → Créer une version → importer l'AAB
2. Remplir les notes de version (multilingue : fr/en au minimum)
3. Vérification → déploiement. Délai de review : **quelques heures à 7 jours**
   Source : https://support.google.com/googleplay/android-developer/answer/6334282

---

# PARTIE 2 — APPLE APP STORE (iOS)

## Étape 0 — Coût et prérequis
- **99 USD/an** — Apple Developer Program
  Source : https://developer.apple.com/programs/enroll/
- ⚠️ Validation d'identité : personne physique ou entreprise (D-U-N-S obligatoire pour entreprise)
- Votre compte existe déjà partiellement : `appleId: albertfas@yahoo.fr`, `appleTeamId: 9WJ3KYG945` (dans `eas.json` submit) — vérifier que l'abonnement est actif sur https://developer.apple.com/account
- Un **Mac n'est PAS nécessaire** : EAS Build compile en cloud + `eas submit` pousse sur App Store Connect
  Source : https://docs.expo.dev/submit/ios/

## Étape 1 — Build production iOS
```bash
APP_VARIANT=sendbid eas build --profile store-ios-sendbid --platform ios
APP_VARIANT=paybid  eas build --profile store-ios-paybid  --platform ios
```
EAS gère certificats/profils automatiquement (login Apple demandé la 1ère fois).

## Étape 2 — App Store Connect
Sur https://appstoreconnect.apple.com :
1. Créer l'app (par app, ×2) : nom, bundle ID (`com.sendbid.app` / `com.paybid.app` — automatiquement créés par EAS), SKU libre
2. **Captures d'écran obligatoires par taille** :
   - 6.7" (iPhone 15 Pro Max) : 1290×2796
   - 6.5" : 1284×2778
   - 5.5" : 1242×2208
   - iPad 12.9" si supportsTablet (c'est le cas !) : 2048×2732
   Astuce : générer via simulateur iOS (build `preview-ios-*` déjà configuré)
3. **Privacy nutrition labels** : déclarer email, téléphone, pièce d'identité, données financières — cohérent avec le formulaire Google
4. **Politique de confidentialité** : URL obligatoire — même blocage que Google
5. **Export compliance** : déjà déclaré dans `app.config.js` (`ITSAppUsesNonExemptEncryption: false`) ✅
6. Descriptions, mots-clés (100 car.), catégorie Finance

## Étape 3 — Points de vigilance spécifiques Apple (fintech)
- **Guideline 3.1.5** : les services financiers doivent être proposés par l'institution financière elle-même ou avec autorisation — Apple peut demander la preuve de licence/agrément (préparer les documents d'enregistrement de l'entreprise)
  Source : https://developer.apple.com/app-store/review/guidelines/#3.1.5
- **Sign in with Apple** : NON requis ici car pas de login social tiers (login email propre) ✅
- **Permissions justifiées** : déjà fait dans `app.config.js` — caméra, contacts, localisation, Face ID ont chacun leur description ✅
- Délai de review : **24-48h typiquement**, jusqu'à 7 jours
  Source : https://developer.apple.com/app-store/review/

## Étape 4 — Soumission automatisée
```bash
eas submit --platform ios --profile production
```
(le profil submit existe déjà dans `eas.json` — compléter `ascAppId` après création de l'app dans App Store Connect)

---

# PARTIE 3 — CALENDRIER RÉALISTE

| Semaine | Actions |
|---|---|
| S1 | Comptes créés (Google 25$ + Apple 99$) · pages `/privacy` + `/terms` en ligne · APK testés · captures d'écran |
| S2 | Builds production (AAB + iOS) · fiches stores remplies · soumission Google (test interne/fermé) |
| S3 | Review Apple + Google · corrections si rejets |
| S3-S4 | **Production live** sur les 2 stores |

**Goulots** : délai D-U-N-S (si compte org) et review Apple fintech (justificatifs licence) — anticiper.

---

# PARTIE 4 — CHECKLIST BLOQUANTE AVANT SOUMISSION

- [ ] 🔴 **Page politique de confidentialité publique** (`/privacy`) — absente actuellement, rejet garanti
- [ ] 🔴 **Page CGU publique** (`/terms`)
- [ ] 🔴 Mots de passe seeds changés en production
- [ ] Captures d'écran des 2 apps (par taille requise)
- [ ] Icônes 512×512 (Google) — vérifier rendu final
- [ ] Stripe/MoMo/Didit basculés en mode live
- [ ] Justificatifs d'enregistrement entreprise/licence financière scan prêts (Apple 3.1.5 + Google Financial Services)
- [ ] `ascAppId` renseigné dans eas.json après création App Store Connect
