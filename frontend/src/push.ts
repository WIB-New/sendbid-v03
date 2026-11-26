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
import { Platform } from "react-native";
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
    // Enregistre côté backend (non-bloquant)
    try {
      await api.post("/notifications/register-token", { token: cachedToken, platform: Platform.OS }, { __silent: true } as any);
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

export function configurePushHandlers() {
  // Placeholder pour futurs listeners
}

export const isPushSupported = Platform.OS !== "web";
export const platform = Platform.OS;
