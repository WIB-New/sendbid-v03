/**
 * Theme Context — dark/light global switch SENDBID/PAYBID.
 *
 * Stratégie : **local-first**.
 * - L'utilisateur peut changer le thème sans être connecté (AsyncStorage clé `sb_theme_mode`).
 * - Si l'utilisateur est connecté, la pref est aussi synchronisée côté backend (`PUT /auth/me { theme }`).
 * - Mode `system` : suit `Appearance.getColorScheme()` en temps réel.
 *
 * Usage côté écran :
 *   const { tokens, isDark, mode, setMode } = useThemeTokens();
 *   <View style={{ backgroundColor: tokens.neutrals.surface }} />
 *
 * Sélecteur : /app/preferences.tsx
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Appearance } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { lightPaletteRef as lightColors, __setActivePalette } from "./theme";
import { darkColors } from "./darkTheme";
import { paybidColors } from "./paybidTheme";
import { paybidDarkColors } from "./paybidDarkTheme";
import { useAuth } from "./store";
import { api } from "./api";
import Constants from "expo-constants";
import { usePathname, useSegments } from "expo-router";

function agentPalette(isDark: boolean): typeof lightColors {
  const base = isDark ? darkColors : lightColors;
  const agent = isDark ? paybidDarkColors : paybidColors;
  return {
    ...base,
    primary: agent.primary,
    accent: { ...base.accent, ...agent.accent },
    status: agent.status,
    neutrals: { ...base.neutrals, ...agent.neutrals },
    gradients: {
      ...base.gradients,
      ...agent.gradients,
      primary: [agent.gradients.hero[0], agent.gradients.hero[1]],
      flooMoney: [agent.gradients.hero[0], agent.gradients.hero[1]],
      premiumDark: [agent.gradients.hero[0], agent.gradients.hero[1]],
      imperial: agent.gradients.hero,
    },
    overlays: { ...base.overlays, ...agent.overlays },
  };
}

// v17 — Spec utilisateur : sur l'APK Paybid, useThemeTokens() doit retourner
// les couleurs Paybid (marron) au lieu de SendBid (navy).
// On détecte le variant au build via expoConfig.extra.appVariant.
const IS_PAYBID = (() => {
  // Signal principal : EXPO_PUBLIC_APP_VARIANT est inliné au bundle par Metro —
  // fiable sur web dev, refresh, EAS et APK (le script preview-paybid-web et
  // les profils eas la positionnent). Fallback : extra.appVariant d'app.config.
  try {
    if (process.env.EXPO_PUBLIC_APP_VARIANT === "paybid") return true;
    const cfg: any = Constants.expoConfig || (Constants as any).manifest || {};
    return cfg?.extra?.appVariant === "paybid";
  } catch { return false; }
})();

export type ThemeMode = "light" | "dark" | "system";

type Ctx = {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => Promise<void>;
  tokens: typeof lightColors;
  isDark: boolean;
};

const STORAGE_KEY = "sb_theme_mode";
const ThemeCtx = createContext<Ctx>({ mode: "system", setMode: async () => {}, tokens: lightColors, isDark: false });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const user = useAuth((s) => s.user);
  const pathname = usePathname();
  const segments = useSegments();
  const root = segments[0] as string | undefined;
  const isSendbidRoute = root === "(tabs)" ||
    (root === "(auth)" && ["login", "signup", "welcome"].includes(segments[1] as string)) || pathname === "/";
  const isPaybidRoute = root === "paybid" || pathname === "/paybid" || pathname.startsWith("/paybid/");
  const [sharedPaybid, setSharedPaybid] = useState(IS_PAYBID);
  const isPaybid = isSendbidRoute ? false : isPaybidRoute ? true : sharedPaybid;
  useEffect(() => {
    if (isSendbidRoute) setSharedPaybid(false);
    else if (isPaybidRoute) setSharedPaybid(true);
  }, [isSendbidRoute, isPaybidRoute]);
  // Défaut "light" : la palette sombre est partielle (inputs blancs → texte
  // invisible sur téléphones en mode sombre). Le dark reste activable
  // manuellement dans Préférences.
  const [mode, setModeState] = useState<ThemeMode>("light");
  const [systemScheme, setSystemScheme] = useState<string>(Appearance.getColorScheme() || "light");
  const [hydrated, setHydrated] = useState(false);

  // Hydratation au démarrage : priorité AsyncStorage, fallback user.theme, fallback "system"
  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored && ["light", "dark", "system"].includes(stored)) {
          // "system" → forcer light : la palette sombre est partielle et rend
          // l'app illisible (inputs blancs → texte invisible) quand l'OS est
          // en mode sombre. Seul un choix explicite "dark" est honoré.
          setModeState(stored === "system" ? "light" : (stored as ThemeMode));
        } else if (user && (user as any)?.theme) {
          const t = (user as any).theme as ThemeMode;
          setModeState(t === "system" ? "light" : t);
        }
      } catch {}
      setHydrated(true);
    })();
  }, []);

  // Si l'utilisateur se connecte et a une préférence serveur ≠ stockée → re-sync local
  useEffect(() => {
    if (hydrated && user && (user as any)?.theme) {
      const srv = (user as any).theme as ThemeMode;
      AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
        // Ne pas ré-appliquer "system" depuis le serveur : le défaut local est "light"
        // (palette sombre partielle). Seul un choix explicite light/dark est repris.
        if (!stored && srv !== "system") setModeState(srv);
      }).catch(() => {});
    }
  }, [user, hydrated]);

  // Réagit aux changements OS
  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => setSystemScheme(colorScheme || "light"));
    return () => sub.remove();
  }, []);

  // Le mode "system" n'est pas suivi : palette sombre partielle (cf. commentaire
  // au-dessus) — seul un choix explicite "dark" dans Préférences active le sombre.
  const isDark = mode === "dark";
  // v17 — En APK Paybid on retourne les couleurs Paybid pour que tous les écrans
  // partagés (Profil, Sécurité, KYC, Wallet, etc.) basculent en marron sans modif locale.
  const tokens = useMemo(() => isPaybid
    ? agentPalette(isDark)
    : (isDark ? darkColors : lightColors), [isPaybid, isDark]);

  // Bascule la palette ACTIVE — tous les `import { colors }` existants
  // lisent alors les tokens du thème courant (clair/sombre) automatiquement.
  // Synchrone (pendant le render, pas en useEffect) : un module de route lazy
  // qui s'évalue avant le flush de l'effect capturerait encore l'ancienne
  // palette dans ses StyleSheet.create au niveau module. Idempotent.
  __setActivePalette(tokens);

  const setMode = async (m: ThemeMode) => {
    setModeState(m);
    try { await AsyncStorage.setItem(STORAGE_KEY, m); } catch {}
    // Sync backend (silent, best-effort)
    if (user) {
      try { await api.put("/auth/me", { theme: m }); } catch {}
    }
  };

  const value = useMemo<Ctx>(() => ({ mode, setMode, tokens, isDark }), [mode, tokens, isDark]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export function useThemeTokens() {
  return useContext(ThemeCtx);
}

/**
 * Drop-in replacement pour `import { colors } from "./theme"`.
 *
 * Migration ultra-rapide d'un écran vers le dark mode :
 *   AVANT :  import { colors } from "../../src/theme";
 *   APRÈS :  const colors = useThemedColors();   // dans le composant
 *
 * Retourne directement les tokens (mêmes clés que `theme.colors`).
 */
export function useThemedColors() {
  return useContext(ThemeCtx).tokens;
}

/**
 * PayBID equivalent: returns paybidColors (light) or paybidDarkColors (dark)
 * depending on the global theme mode.
 *
 * Usage in PayBID screens:
 *   const paybidColors = useThemedPaybidColors();
 */
export function useThemedPaybidColors() {
  const { isDark } = useContext(ThemeCtx);
  return (isDark ? paybidDarkColors : paybidColors) as typeof paybidColors;
}
