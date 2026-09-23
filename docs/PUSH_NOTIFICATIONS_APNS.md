# 🔔 Configuration APNs (Apple Push Notifications) — Sendbid / Paybid

> **Objectif** : éviter que la CLI EAS bloque sur un prompt interactif "Do you want to generate a new Apple Push Notifications service key?" lors des builds iOS Store/TestFlight.

---

## 1. Générer la clé APNs sur Apple Developer

1. Se connecter à https://developer.apple.com/account/resources/authkeys/list
2. Cliquer sur **"+"** (Create a Key)
3. **Key Name** : `Sendbid APNs 2026`
4. Cocher **Apple Push Notifications service (APNs)**
5. Cliquer **Continue** → **Register**
6. Télécharger le fichier `.p8` (⚠️ **une seule fois** — impossible à re-télécharger)
7. Noter le **Key ID** (10 caractères) et le **Team ID** (10 caractères, visible en haut à droite)

---

## 2. Uploader la clé sur le Dashboard Expo (⭐ méthode recommandée)

Cette étape **doit être faite avant** le premier `eas build` iOS Store, sinon EAS demande la clé interactivement et bloque le CI.

1. Aller sur https://expo.dev/accounts/albertfas/projects/sendbid/credentials
2. Cliquer **"iOS"** → sélectionner **`com.sendbid.app`** (puis répéter pour `com.paybid.app`)
3. Section **"Push Notifications: Push Key"** → **"Add a new push key"**
4. Uploader :
   - Fichier `.p8` généré à l'étape 1
   - **Key ID**
   - **Team ID**
5. Valider → la clé est réutilisable pour les deux bundle IDs `com.sendbid.app` et `com.paybid.app`

---

## 3. Alternative : via EAS CLI (non-interactif)

```bash
cd /app/frontend

# Sendbid
APP_VARIANT=sendbid eas credentials --platform ios
# Menu → Push Notifications: Push Key → Set up a new push key
# Fournir : path vers .p8 + Key ID + Team ID

# Paybid
APP_VARIANT=paybid eas credentials --platform ios
```

---

## 4. Vérifier la configuration

```bash
cd /app/frontend
APP_VARIANT=sendbid eas credentials --platform ios
# Le menu affiche "Push Key: XXXXXXXXXX (uploaded YYYY-MM-DD)"
```

---

## 5. Configuration Android (FCM)

Le fichier `google-services.json` est déjà présent dans `/app/frontend/` et référencé dans `app.config.js`. Aucune action supplémentaire n'est requise pour Android.

Pour renouveler la clé FCM :
1. Firebase Console → Project Settings → Cloud Messaging
2. Télécharger `google-services.json` mis à jour
3. Remplacer `/app/frontend/google-services.json`

---

## 6. Test end-to-end

### 6.1 Récupérer le token du device

Après login sur le device, le hook `registerPushToken()` (dans `/app/frontend/src/push.ts`) envoie automatiquement le token au backend via `POST /api/notifications/register`.

### 6.2 Envoyer une notification test depuis Expo

```bash
curl -X POST https://exp.host/--/api/v2/push/send \
  -H "Content-Type: application/json" \
  -d '{
    "to": "ExponentPushToken[XXXXXXXXXXXXXXXXXXXX]",
    "title": "Sendbid",
    "body": "Nouveau transfert reçu",
    "sound": "default"
  }'
```

### 6.3 Envoyer depuis le backend

```python
# /app/backend/routers/notifications.py
import httpx

async def send_push(token: str, title: str, body: str, data: dict = None):
    async with httpx.AsyncClient() as client:
        await client.post(
            "https://exp.host/--/api/v2/push/send",
            json={
                "to": token,
                "title": title,
                "body": body,
                "sound": "default",
                "data": data or {},
            },
            headers={"Content-Type": "application/json"},
        )
```

---

## 7. Résolution des erreurs courantes

| Erreur | Solution |
|---|---|
| `Missing credentials for iOS` | Uploader la clé APNs sur le dashboard Expo (étape 2) |
| `Invalid Push Token` | Le device n'est plus autorisé — refaire `registerPushToken()` |
| `DeviceNotRegistered` | User a désinstallé l'app — supprimer le token en DB |
| EAS CLI bloque en CI | Utiliser `EXPO_NO_PROMPT=1` + credentials déjà uploadées |

---

## 8. Checklist finale avant `eas build --profile production`

- [ ] Clé APNs `.p8` uploadée sur Expo dashboard pour `com.sendbid.app`
- [ ] Clé APNs `.p8` uploadée sur Expo dashboard pour `com.paybid.app`
- [ ] `google-services.json` présent dans `/app/frontend/`
- [ ] `expo-notifications` présent dans `package.json` (v 0.32.17)
- [ ] Plugin `expo-notifications` déclaré dans `app.config.js`
- [ ] `projectId` correct dans `Constants.expoConfig.extra.eas.projectId`
- [ ] Backend endpoint `POST /api/notifications/register` opérationnel

---

*Dernière mise à jour : Juin 2026*
