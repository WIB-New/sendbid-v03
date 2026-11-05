import { Alert } from "react-native";

/**
 * Crash handler global — capture les erreurs JS non gérées (Promise rejetée,
 * render error). En release, affiche l'erreur au lieu de laisser l'app se
 * fermer sans explication — indispensable pour déboguer les vrais crashs.
 */
export function installCrashHandler() {
  const handler = (error: any, isFatal?: boolean) => {
    try {
      const msg = String(error?.message || error || "Unknown");
      const stack = String(error?.stack || "").slice(0, 400);
      console.error("[CRASH]", isFatal ? "FATAL" : "non-fatal", msg, stack);
      Alert.alert(
        isFatal ? "Erreur fatale" : "Erreur",
        `${msg}\n\n${stack}`,
        [{ text: "OK" }]
      );
    } catch {
      // Last resort — ignore
    }
  };
  if ((global as any).ErrorUtils?.setGlobalHandler) {
    (global as any).ErrorUtils.setGlobalHandler(handler);
  }
}
