/**
 * Push notifications utility — registers an Expo push token with the SENDBID
 * backend and configures handlers. Safe to call on web (no-ops). Designed for
 * Expo Go preview (Expo tokens) and EAS native builds (FCM/APNs auto-routed).
 *
 * ⚠️  IMPORTANT — APNs Key Setup (iOS Store Build)
 *  Avant tout `eas build --platform ios --profile production`, il faut
 *  enregistrer la clé APNs (fichier .p8) sur le dashboard Expo pour éviter
 *  que la CLI EAS ne bloque sur un prompt interactif :
 *      https://expo.dev/accounts/<owner>/projects/sendbid/credentials
 *  Voir /app/docs/PUSH_NOTIFICATIONS_APNS.md pour la procédure complète.
 */
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";

let cachedToken: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function resolveProjectId(): string | undefined {
  // Priority: expoConfig.extra.eas.projectId (Expo SDK 49+) → easConfig.projectId
  const easProjectId =
    (Constants.expoConfig as any)?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId;
  return easProjectId;
}

export async function registerPushToken(): Promise<string | null> {
  if (Platform.OS === "web") return null;
  if (!Device.isDevice) return null;
  try {
    // Android — canal par défaut avec priorité haute
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Notifications",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#00147E",
        sound: "default",
        enableVibrate: true,
        showBadge: true,
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") return null;

    const projectId = resolveProjectId();
    if (!projectId) {
      console.warn("[push] projectId manquant dans app.config.js → skip register");
      return null;
    }
    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    cachedToken = tokenData.data;
    // Enregistre côté backend (non-bloquant) + mémorise localement pour
    // pouvoir désenregistrer au logout même après un redémarrage de l'app.
    try {
      await api.post("/notifications/register-token", { token: cachedToken, platform: Platform.OS }, { __silent: true } as any);
      await AsyncStorage.setItem("sb_push_token", cachedToken);
    } catch {}
    return cachedToken;
  } catch (e) {
    console.warn("[push] registerPushToken error", e);
    return null;
  }
}

// Alias rétrocompatible utilisé par app/_layout.tsx
export const registerForPushAndSync = registerPushToken;

export async function getCachedPushToken(): Promise<string | null> {
  return cachedToken;
}

/** Désenregistre le token push de l'appareil courant (appelé au logout).
 *  Sans ça, l'appareil continue à recevoir les notifications du compte
 *  précédent — fuite de confidentialité sur appareil partagé. */
export async function unregisterPushToken(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const token = cachedToken ?? (await AsyncStorage.getItem("sb_push_token"));
    if (!token) return;
    await api.post("/notifications/unregister-token", { token, platform: Platform.OS }, { __silent: true } as any);
  } catch {} finally {
    cachedToken = null;
    await AsyncStorage.removeItem("sb_push_token").catch(() => {});
  }
}

let _handlersConfigured = false;
let _lastHandledNotifId: string | null = null;

function _routeFromNotification(data: Record<string, any>) {
  const isPaybid = (Constants.expoConfig?.extra as any)?.appVariant === "paybid";
  // Notification « mise à jour disponible » → ouverture directe du lien APK
  if (data?.type === "app_update" && data?.url) {
    Linking.openURL(String(data.url)).catch(() => {});
    return;
  }
  const tid = data?.transfer_id || data?.transaction_id;
  if (tid) router.push(`/transfer/${tid}` as any);
  else if (String(data?.type || "").includes("auction") && isPaybid)
    router.push("/paybid/(tabs)/auctions" as any);
  else router.push("/notifications" as any);
}

function _handleResponse(response: Notifications.NotificationResponse | null) {
  if (!response) return;
  const id = response.notification.request.identifier;
  if (id === _lastHandledNotifId) return;
  _lastHandledNotifId = id;
  const data = (response.notification.request.content.data || {}) as Record<string, any>;
  // Petit délai : laisser expo-router monter si la notif a lancé l'app à froid.
  setTimeout(() => _routeFromNotification(data), 500);
}

/** Tap sur une notification push → deep-link vers l'écran pertinent. */
export function configurePushHandlers() {
  if (Platform.OS === "web" || _handlersConfigured) return;
  _handlersConfigured = true;
  Notifications.addNotificationResponseReceivedListener(_handleResponse);
  // Cold start : l'app a été lancée PAR un tap sur une notification.
  Notifications.getLastNotificationResponseAsync().then(_handleResponse).catch(() => {});
}

export const isPushSupported = Platform.OS !== "web";
export const platform = Platform.OS;
