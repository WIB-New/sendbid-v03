/**
 * Push notifications utility — TEMPORAIREMENT NEUTRALISÉ pour le build iOS App Store.
 *
 * `expo-notifications` requiert la capability Push Notifications (aps-environment)
 * sur le provisioning profile, ce qui échoue lors du build EAS non-interactif.
 * Réactivation : réinstaller expo-notifications comme plugin et régénérer le profile
 * via `eas credentials` avec APN key configurée.
 */
import { Platform } from "react-native";

let cachedToken: string | null = null;

export async function registerPushToken(): Promise<string | null> {
  // No-op sur toutes plateformes tant que push non configuré côté APNs.
  return null;
}

export async function getCachedPushToken(): Promise<string | null> {
  return cachedToken;
}

export function configurePushHandlers() {
  // No-op.
}

export const isPushSupported = false;
export const platform = Platform.OS;
