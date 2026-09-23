# 📱 Builds mobiles Sendbid + Paybid — juin 2026

## ✅ Android APK — direct install (prêts maintenant)

Téléchargez et installez sur n'importe quel smartphone Android **sans passer par le Play Store**.

| App | Bundle ID | Version | Lien APK |
|---|---|---|---|
| 💸 **SENDBID** | `com.sendbid.app` | 1.0.0 | [`sendbid.apk`](https://expo.dev/artifacts/eas/mANQ2eIhG6SMRWeEAaQG0FUmrWP5bYSV3CFN4nMlid4.apk) |
| 🏪 **PAYBID** | `com.paybid.app` | 1.0.0 | [`paybid.apk`](https://expo.dev/artifacts/eas/GTzlVYjU9FZDljloxK-PJFt0jzxfWaXJ3t-JjbiS2CY.apk) |

### Installation sur Android

1. Sur votre smartphone, ouvrez le lien APK dans Chrome
2. Autorisez « Sources inconnues » (Réglages → Sécurité → Installer apps inconnues → Chrome)
3. Ouvrez le fichier téléchargé → **Installer**
4. Lancez l'app depuis le tiroir d'applications
5. Pointez vers `https://api.sendbid.app` (déjà configuré dans le build)

**Comptes de test** :
- Sendbid client : `demo@sendbid.app` / `Demo@2026` (PIN 246810)
- Paybid agent : `runner@paybid.app` / `Runner@2026` (PIN 654321)

---

## 🍎 iOS Ad Hoc IPA — à lancer manuellement

⚠️ Contrairement à Android, iOS **exige un compte Apple Developer + l'enregistrement des UDIDs de vos iPhones**. La procédure automatique n'est pas possible depuis un serveur (Apple bloque les prompts non-interactifs).

### Procédure automatisée (à exécuter par vous, une seule fois)

```bash
# En SSH sur ce serveur :
cd /app/frontend
sudo bash /app/scripts/generate_ios_adhoc_builds.sh
```

Le script vous guide en 3 étapes :
1. **Enregistrer vos iPhones** (UDIDs) — 1 URL Safari à ouvrir sur chaque device
2. **Configurer les credentials iOS** — cert distribution + provisioning profile Ad Hoc (auto via ASC API key)
3. **Lancer les 2 builds Sendbid + Paybid**

Les credentials Apple sont pré-remplis dans le script :
- Apple ID : `albertfas@yahoo.fr`
- Team ID : `9WJ3KYG945`
- App-Specific Password : `jnai-pcjd-zycy-xjgr`
- ASC API Key : `/app/backend/secrets/AuthKey_K3WVJNZ35U.p8`

### Installation sur iPhone (après build terminé)

EAS génère une **URL avec QR code** pour installation directe :
1. Ouvrez le lien fourni par EAS sur votre iPhone
2. Cliquez sur « Installer »
3. Réglages → Général → VPN et gestion de profil → Faire confiance au développeur
4. Lancez l'app depuis le springboard

### Alternatives iOS sans compte Apple Developer

Si vous n'avez pas accès au compte Apple Developer :
- **Simulator IPA** (macOS uniquement) : `eas build --platform ios --profile preview-ios-sendbid`
  → produit un `.app` qui ne fonctionne QUE dans le simulateur iOS sur Mac
- **Sideload via AltStore / Sideloadly** : nécessite un compte Apple standard + un Mac/PC pour re-signer

---

## 🌐 Backend pointé par les builds

Les 4 builds pointent vers **`https://api.sendbid.app`** (production LIVE avec SSL Let's Encrypt).

Vous n'avez rien à configurer côté serveur — l'app fonctionne dès l'installation.

---

## 🔄 Regénérer les builds après modification du code

```bash
cd /app/frontend

# APK Android
APP_VARIANT=sendbid npx eas build --platform android --profile preview-sendbid --non-interactive --no-wait
APP_VARIANT=paybid  npx eas build --platform android --profile preview-paybid  --non-interactive --no-wait

# IPA iOS Ad Hoc (nécessite d'avoir déjà tourné generate_ios_adhoc_builds.sh une fois)
APP_VARIANT=sendbid npx eas build --platform ios --profile adhoc-ios-sendbid --non-interactive --no-wait
APP_VARIANT=paybid  npx eas build --platform ios --profile adhoc-ios-paybid  --non-interactive --no-wait
```

Suivi des builds : <https://expo.dev/accounts/emergent-em-user-org_8b5be470-b5a0-4f1a-a349-d6ef49112869/projects/sendbid/builds>

---

*Dernière mise à jour : juin 2026*
