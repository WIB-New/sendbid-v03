# Procédure de publication d'une nouvelle version APK

## 1. Incrémenter les versions — 3 endroits en synchro

| Fichier | Quoi changer |
|---|---|
| `frontend/src/appUpdate.ts` | `APP_VERSIONS` — version installée par variante |
| `frontend/android/app/build.gradle` | `versionName` — même valeur par variante |
| `version.json` (racine repo) | `latest_version` + `update_url` vers la nouvelle APK |

## 2. Builder (depuis frontend/android)

```
# PayBid
rm -rf app/build/generated/assets/createBundleReleaseJsAndAssets app/build/outputs/apk/release
rm -rf %TEMP%/metro-file-map*    # cache metro — sinon bundle périmé !
APP_VARIANT=paybid ./gradlew assembleRelease

# SendBid — idem avec APP_VARIANT=sendbid
```

⚠️ TOUJOURS purger le bundle ET le cache metro entre deux variantes — sinon
le bundle de la première est réutilisé dans la seconde (confusion des apps).

## 3. Vérifier avant upload

```
aapt dump badging app-release.apk | grep package
# paybid → com.paybid.app / versionName correct / label PAYBID
# sendbid → com.sendbid.app / versionName correct / label SENDBID
```

## 4. Uploader sur GitHub Release apk-v1.0.0 avec le nom exact

`sendbid-vX.Y.Z.apk` / `paybid-vX.Y.Z.apk` — le nom doit matcher update_url
dans version.json.

## 5. Pousser version.json sur main

Les apps installées le détectent en quelques minutes et affichent la carte
de mise à jour + notification système.
