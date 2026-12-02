/**
 * PermissionsPrimer — retour boss : « toute autorisation de prise en main de
 * l'application — caméra, tout ça — on obtient toutes les autorisations au
 * lancement de l'application » (et les documents d'autorisation figurent
 * dans les CGU acceptées à l'installation).
 *
 * Demandé UNE SEULE FOIS au premier lancement authentifié (natif uniquement —
 * le web n'a pas ces permissions runtime). Les modules absents du build
 * (expo-location non installé) sont ignorés silencieusement.
 */
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const FLAG = "permissions_primed_v1";

export async function primePermissionsAtLaunch(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const done = await AsyncStorage.getItem(FLAG);
    if (done) return;

    // Caméra — scan QR / SBTag, KYC
    try {
      const { Camera } = await import("expo-camera");
      await (Camera as any).requestCameraPermissionsAsync?.();
    } catch {}

    // Contacts — envoi rapide vers un proche
    try {
      const Contacts = await import("expo-contacts");
      await (Contacts as any).requestPermissionsAsync?.();
    } catch {}

    // Galerie — pièces KYC, avatar
    try {
      const MediaLibrary = await import("expo-media-library");
      await (MediaLibrary as any).requestPermissionsAsync?.();
    } catch {}

    // Les notifications sont déjà demandées par registerForPushAndSync().

    await AsyncStorage.setItem(FLAG, "1");
  } catch {
    // jamais bloquant pour le démarrage
  }
}
