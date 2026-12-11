// Détection du package Android par variante pour l'autolinking RN.
// Sans ce fichier, la CLI parse `applicationId` dans build.gradle par regex
// sur un literal — or il vaut `applicationId appId` (variable), donc le
// packageName ressortait vide et ReactNativeApplicationEntryPoint.java
// était généré avec `if (.BuildConfig...)` → compilation cassée.
// Le namespace est CONSTANT (com.sendbid.app) pour les deux variantes — seul
// applicationId change. BuildConfig et l'entrypoint vivent donc toujours dans
// com.sendbid.app, même pour un build PAYBID.
module.exports = {
  project: {
    android: {
      packageName: "com.sendbid.app",
    },
    ios: {},
  },
};
