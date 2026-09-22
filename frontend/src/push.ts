/**
 * Push notifications utility — registers an Expo push token with the SENDBID
 * backend and configures handlers. Safe to call on web (no-ops). Designed for
 * Expo Go preview (Expo tokens) and EAS native builds (FCM/APNs auto-routed).
 */
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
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

export async function registerPushToken(): Promise<string | null> {
  if (Platform.OS === "web") return null;
  if (!Device.isDevice) return null;
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") return null;
    const projectId = "8f2f4109-491e-97fb-d55ab47b8bda";
    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    cachedToken = tokenData.data;
    // Enregistre côté backend (non-bloquant)
    try {
      await api.post("/notifications/register", { push_token: cachedToken, platform: Platform.OS });
    } catch {}
    return cachedToken;
  } catch (e) {
    return null;
  }
}

export async function getCachedPushToken(): Promise<string | null> {
  return cachedToken;
}

export function configurePushHandlers() {
  // Placeholder pour futurs listeners
}

export const isPushSupported = Platform.OS !== "web";
export const platform = Platform.OS;
