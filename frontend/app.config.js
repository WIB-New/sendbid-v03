/**
 * Dynamic Expo config — switches between SENDBID (client) and PAYBID (agent)
 * at build/start time depending on `APP_VARIANT` env var.
 *
 * Build SENDBID : APP_VARIANT=sendbid eas build --profile preview-sendbid
 * Build PAYBID  : APP_VARIANT=paybid  eas build --profile preview-paybid
 */
const variant = process.env.APP_VARIANT || "sendbid";
const isPaybid = variant === "paybid";
const appLinkUrl = process.env.SENDBID_APP_URL || "";
let appLinkHost;
if (appLinkUrl) {
  const url = new URL(appLinkUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || url.port) {
    throw new Error("SENDBID_APP_URL must be an HTTPS origin without a path or port");
  }
  appLinkHost = url.hostname;
}

module.exports = ({ config }) => ({
  ...config,
  name: isPaybid ? "PAYBID" : "SENDBID",
  slug: "sendbid",
  // owner: will be set automatically by EAS
  // Version interne par variante — comparée à version.json (repo GitHub) pour
  // la détection de mise à jour. À incrémenter à chaque nouvelle APK publiée.
  version: isPaybid ? "1.0.1" : "1.0.5",
  orientation: "portrait",
  icon: `./assets/images/${variant}-icon.png`,
  scheme: isPaybid ? "paybid" : "sendbid",
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  ios: {
    ...(config.ios || {}),
    supportsTablet: true,
    // ⚠️ Doit MATCHER les package_name enregistrés dans google-services.json (sinon le task
    //     ':app:processReleaseGoogleServices' du build Android échoue avec
    //     "No matching client found for package name 'XXX'").
    //     Firebase Console enregistre com.sendbid.app et com.paybid.app — on s'aligne.
    bundleIdentifier: isPaybid ? "com.paybid.app" : "com.sendbid.app",
    associatedDomains: !isPaybid && appLinkHost
      ? [...new Set([...(config.ios?.associatedDomains || []), `applinks:${appLinkHost}`])]
      : (config.ios?.associatedDomains || []),
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSCameraUsageDescription: isPaybid
        ? "Scanner le QR / code client à la remise des fonds"
        : "Scanner les QR codes de transfert",
      NSPhotoLibraryUsageDescription: "Importer un avatar de profil",
      NSLocationWhenInUseUsageDescription: isPaybid
        ? "Vous localiser pour recevoir des enchères proches de vous"
        : "Suivre votre transfert VIP en temps réel",
      NSContactsUsageDescription: "Sélectionner un bénéficiaire dans vos contacts",
      NSFaceIDUsageDescription: "Connexion biométrique sécurisée",
    },
    entitlements: {
    },
    config: {
      googleMapsApiKey: process.env.GOOGLE_MAPS_IOS_API_KEY || "",
    },
  },
  android: {
    ...(config.android || {}),
    adaptiveIcon: {
      foregroundImage: `./assets/images/${variant}-adaptive.png`,
      backgroundColor: isPaybid ? "#54280f" : "#022a6b",
    },
    package: isPaybid ? "com.paybid.app" : "com.sendbid.app",
    intentFilters: [
      ...(config.android?.intentFilters || []),
      ...(!isPaybid && appLinkHost ? [{
        action: "VIEW",
        autoVerify: true,
        data: [{ scheme: "https", host: appLinkHost, pathPrefix: "/payreq/" }],
        category: ["BROWSABLE", "DEFAULT"],
      }] : []),
    ],
    softwareKeyboardLayoutMode: "resize",
    // ⚠️ DOIT MATCHER les package_name déclarés dans google-services.json (sinon le
    //     task ':app:processReleaseGoogleServices' du build Android échoue avec
    //     "No matching client found for package name 'XXX'").
    // Firebase config file pour les notifications push (FCM)
    // Le fichier google-services.json doit être présent à la racine /app/frontend/
    googleServicesFile: "./google-services.json",
    permissions: [
      "android.permission.CAMERA",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.READ_CONTACTS",
      "android.permission.USE_BIOMETRIC",
      "android.permission.USE_FINGERPRINT",
      "android.permission.RECEIVE_BOOT_COMPLETED",
      "android.permission.VIBRATE",
      "android.permission.WAKE_LOCK",
    ],
    edgeToEdgeEnabled: true,
    // Barre de navigation système homogène sur tous les écrans (fond blanc
    // + icônes sombres, alignée sur la tab bar) — sans réglage explicite,
    // edge-to-edge laisse Android varier le style/taille selon l'écran.
    androidNavigationBar: {
      barStyle: "dark-content",
      backgroundColor: "#FFFFFF",
      enforceContrast: false,
    },
    config: {
      googleMaps: {
        apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY || "",
      },
    },
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: `./assets/images/${variant}-favicon.png`,
  },
  plugins: [
    "expo-router",
    "expo-font",
    "expo-secure-store",
    "expo-local-authentication",
    "expo-localization",
    [
      "expo-notifications",
      {
        icon: `./assets/images/${variant}-notification.png`,
        color: isPaybid ? "#54280f" : "#022a6b",
        defaultChannel: "default",
      },
    ],
    [
      "expo-splash-screen",
      {
        image: `./assets/images/${variant}-splash.png`,
        imageWidth: 240,
        resizeMode: "contain",
        backgroundColor: isPaybid ? "#54280f" : "#022a6b",
      },
    ],
    "expo-web-browser",
  ],
  experiments: { typedRoutes: true },
  extra: {
    appVariant: variant,
    eas: {
      projectId: "fd5c4286-585f-4433-a068-44fe5519f6ec",
    },
  },
});
