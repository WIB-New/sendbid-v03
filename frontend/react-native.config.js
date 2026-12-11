// Détection du package Android par variante pour l'autolinking RN.
// Sans ce fichier, la CLI parse `applicationId` dans build.gradle par regex
// sur un literal — or il vaut `applicationId appId` (variable), donc le
// packageName ressortait vide et ReactNativeApplicationEntryPoint.java
// était généré avec `if (.BuildConfig...)` → compilation cassée.
const variant = process.env.APP_VARIANT === "paybid" ? "paybid" : "sendbid";

module.exports = {
  project: {
    android: {
      packageName: variant === "paybid" ? "com.paybid.app" : "com.sendbid.app",
    },
    ios: {},
  },
};
