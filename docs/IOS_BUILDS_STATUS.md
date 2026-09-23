# iOS Ad Hoc Builds — Status

## ⚠️ Blocage détecté (Iteration 32)

Les commandes `eas build --platform ios --non-interactive` échouent avec :

```
Distribution Certificate is not validated for non-interactive builds.
Failed to set up credentials.
Credentials are not set up. Run this command again in interactive mode.
```

**Cause** : EAS exige un premier passage **interactif** pour générer/importer :
1. Le **Distribution Certificate** (`.p12`)
2. Le **Ad Hoc Provisioning Profile** (`.mobileprovision`)
3. Les **UDIDs** des devices Apple cibles

Une fois créés sur les serveurs Expo, les builds suivants peuvent tourner en `--non-interactive`.

## ✅ Action utilisateur requise (une seule fois, ~10 min)

### Étape 1 — Lancer un terminal interactif sur votre machine locale

```bash
cd /app/frontend
export APPLE_ID="albertfas@yahoo.fr"
export APPLE_APP_SPECIFIC_PASSWORD="jnai-pcjd-zycy-xjgr"
export EXPO_APPLE_TEAM_ID="9WJ3KYG945"
export EXPO_ASC_API_KEY_PATH="/app/backend/secrets/AuthKey_K3WVJNZ35U.p8"
export EXPO_ASC_KEY_ID="K3WVJNZ35U"
export EXPO_ASC_ISSUER_ID="f47429e5-8828-4ff7-9d79-5a8c53c25870"
```

### Étape 2 — Enregistrer votre iPhone (UDID)

```bash
npx eas device:create --apple-team-id "$EXPO_APPLE_TEAM_ID"
```

- Ouvrez l'URL affichée sur Safari (iPhone)
- Téléchargez le profil, puis Réglages > Profils > Installer

### Étape 3 — Générer les certificats

```bash
npx eas credentials --platform ios
```

Répondez :
- **Which build profile?** → `adhoc-ios-sendbid`
- **Distribution Certificate** → Set up a new one
- **Provisioning Profile** → Set up a new one, distribution type **Ad Hoc**

Répétez pour `adhoc-ios-paybid`.

### Étape 4 — Lancer les 2 builds

```bash
APP_VARIANT=sendbid npx eas build --platform ios --profile adhoc-ios-sendbid --non-interactive --no-wait
APP_VARIANT=paybid  npx eas build --platform ios --profile adhoc-ios-paybid  --non-interactive --no-wait
```

### Étape 5 — Récupérer les liens IPA

Dashboard Expo : https://expo.dev/accounts/emergent-em-user-org_8b5be470-b5a0-4f1a-a349-d6ef49112869/projects/sendbid/builds

Copier les URLs `.ipa` finales et me les envoyer — je les ajouterai automatiquement dans `/app/backend/templates/marketing/download.html`.

## Alternative — Si vous avez déjà les certificats

Placez les fichiers dans `/app/frontend/credentials/` :
- `dist-cert.p12` (mot de passe requis)
- `adhoc-sendbid.mobileprovision`
- `adhoc-paybid.mobileprovision`

Puis créez `/app/frontend/credentials.json` :

```json
{
  "ios": {
    "provisioningProfilePath": "credentials/adhoc-sendbid.mobileprovision",
    "distributionCertificate": {
      "path": "credentials/dist-cert.p12",
      "password": "<MOT_DE_PASSE>"
    }
  }
}
```

Puis relancer `eas build`.

## Logs

- `/app/logs/ios_build_sendbid.log`
- `/app/logs/ios_build_paybid.log`
- `/app/logs/ios_build_master.log`
