import { Stack, useRouter, useSegments, useGlobalSearchParams } from "expo-router";
import React, { useEffect } from "react";
import { View, ActivityIndicator, Platform, LogBox } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import { initLocale } from "../src/i18n";

// === Silencer les warnings web cosmétiques (shadow* deprecated, useNativeDriver, push tokens web) ===
// Ces avertissements sont émis par React Native Web mais n'impactent ni les builds natifs (iOS/Android)
// ni l'expérience utilisateur. On les filtre uniquement sur Expo Web et via LogBox sur mobile.
if (Platform.OS === "web" && typeof console !== "undefined") {
  const SILENCE_PATTERNS = [
    '"shadow*" style props are deprecated',
    "useNativeDriver",
    "[expo-notifications] Listening to push token changes is not yet fully supported",
  ];
  const _origWarn = console.warn;
  console.warn = (...args: any[]) => {
    const msg = typeof args[0] === "string" ? args[0] : "";
    if (SILENCE_PATTERNS.some((p) => msg.includes(p))) return;
    _origWarn(...args);
  };
}
try {
  LogBox.ignoreLogs([
    /"shadow\*" style props are deprecated/,
    /useNativeDriver/,
    /\[expo-notifications\] Listening to push token changes/,
  ]);
} catch {}

import {
  useFonts,
  Montserrat_400Regular,
  Montserrat_500Medium,
  Montserrat_600SemiBold,
  Montserrat_700Bold,
  Montserrat_800ExtraBold,
} from "@expo-google-fonts/montserrat";
import {
  PlayfairDisplay_400Regular,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
  PlayfairDisplay_800ExtraBold,
  PlayfairDisplay_900Black,
} from "@expo-google-fonts/playfair-display";
import { useAuth } from "../src/store";
import { useLocale } from "../src/i18n";
import { registerForPushAndSync, configurePushHandlers } from "../src/push";
import { primePermissionsAtLaunch } from "../src/permissionsPrimer";
import { installCrashHandler } from "../src/crashHandler";
import { useThemedColors, useThemeTokens } from "../src/themeContext";
import { ThemeProvider } from "../src/themeContext";
import VerificationReminder from "../src/components/VerificationReminder";
import { ToastProvider } from "../src/components/Toast";
import ConfirmHost from "../src/components/ConfirmHost";
import AppLockGate from "../src/components/AppLockGate";
import NotifWatcher from "../src/components/NotifWatcher";
import { showToast } from "../src/toastBus";

export default function RootLayout() {
  const colors = useThemedColors();
  const { isDark } = useThemeTokens();
  const [fontsLoaded, fontError] = useFonts({
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Montserrat_800ExtraBold,
    PlayfairDisplay_400Regular,
    PlayfairDisplay_600SemiBold,
    PlayfairDisplay_700Bold,
    PlayfairDisplay_800ExtraBold,
    PlayfairDisplay_900Black,
  });
  const hydrate = useAuth((s) => s.hydrate);
  const hydrated = useAuth((s) => s.hydrated);
  const user = useAuth((s) => s.user);
  const locale = useLocale((s) => s.locale);
  const segments = useSegments() as string[];
  const linkParams = useGlobalSearchParams<{ id?: string }>();
  const pendingPaymentRequest = React.useRef<string | null>(null);
  const router = useRouter();
  const [i18nReady, setI18nReady] = React.useState(false);

  // APP_VARIANT controls which app this APK is — "sendbid" (client) or "paybid" (agent).
  // Read from Constants.expoConfig.extra.appVariant (set by app.config.js) or EXPO_PUBLIC_APP_VARIANT.
  const appVariant: "sendbid" | "paybid" =
    ((Constants.expoConfig?.extra as any)?.appVariant ||
      (process.env.EXPO_PUBLIC_APP_VARIANT as any) ||
      "sendbid");

  useEffect(() => {
    installCrashHandler(); // capture les erreurs JS non gérées (montre l'erreur au lieu de fermer l'app)
    hydrate();
    // Sécurité : si initLocale() rejette, on force quand même `settled` —
    // sinon le splash attendrait i18nSettled indéfiniment (blocage démarrage).
    initLocale()
      .then(() => setI18nReady(true))
      .catch(() => {
        useLocale.setState({ settled: true, needsLangPick: false });
        setI18nReady(true);
      });
    // L7 — PWA : service worker (cache assets statiques uniquement, jamais l'API)
    if (Platform.OS === "web" && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    if (segments[0] === "payreq" || (segments[0] === "wallet" && segments[1] === "pay-request")) {
      const requestId = String(linkParams.id || "");
      if (/^[A-Za-z0-9-]{1,80}$/.test(requestId)) {
        pendingPaymentRequest.current = !user || (user as any).has_pin === false ? requestId : null;
      }
    }
    const inAuth = segments[0] === "(auth)";
    const inTabs = segments[0] === "(tabs)";
    const inPaybid = segments[0] === "paybid";
    // Agent = rôle "agent" explicite OU profil agent (guichet, agence,
    // super-agent, mobile-agent…). Sans agent_type/roles étendus, un agent
    // au rôle exotique rebouclait : login → tabs → !isAgent → login.
    const isAgent = (user as any)?.role === "agent" || !!(user as any)?.agent_type
      || ["agent_admin", "super_agent", "mobile_agent", "cashier", "guichet",
          "responsible", "controller", "agent_controller", "holding",
          "partner_admin", "agent_commerce", "guichetier"].includes((user as any)?.role);

    // === v10 — PIN-GATE STRICTE POST-INSCRIPTION ===
    // Spec utilisateur item 1 : "La création du code PIN ne peut se déclencher que si
    // et seulement si la création du compte est achevée entièrement et rien d'autre
    // ni aucune autre procédure ne peut être déclenchée."
    //
    // Conséquence : tant que `user && user.has_pin === false`, on force /(auth)/create-pin
    // ET on EMPÊCHE toute autre redirection (KYC, paybid, tabs, popup vérif, AppLock, etc).
    // Cette gate est active SEULEMENT pour les clients SendBid (pas les agents Paybid).
    if (user && (user as any).has_pin === false && !isAgent && appVariant !== "paybid") {
      // verify-otp fait partie du tunnel d'inscription (vérification email →
      // téléphone → PIN) : sans cette exemption, la gate expulsait l'utilisateur
      // de l'écran OTP directement vers create-pin.
      const onPinFlow = segments[0] === "(auth)" && (segments[1] === "create-pin" || segments[1] === "verify-otp");
      if (!onPinFlow) {
        router.replace("/(auth)/create-pin" as any);
      }
      return; // ← bloque toute autre logique de redirection ci-dessous
    }

    // === STRICT SPLIT BETWEEN SENDBID AND PAYBID ===
    if (appVariant === "paybid") {
      // PAYBID-only APK — every SENDBID route must redirect into /paybid/*
      if (!user) {
        // forgot/reset-password sont des écrans AUTH PARTAGÉS — sans eux,
        // "Mot de passe oublié ?" rebouclait en boucle vers /paybid/login.
        const onSharedAuth = inAuth && (segments[1] === "forgot-password" || segments[1] === "reset-password");
        // Écran de choix de langue (langue système non supportée) — accessible
        // aussi en variante PAYBID, sinon il rebouclait vers /paybid/login.
        const onLangPick = segments[0] === "language-select";
        // Pages légales (CGU, confidentialité…) — consultables sans compte,
        // sinon le lien "conditions générales" du signup rebouclait vers login.
        const onLegal = segments[0] === "legal";
        if (!onLegal && !onLangPick && !onSharedAuth && (!inPaybid || (segments[1] !== "login" && segments[1] !== "signup" && segments[1] !== "onboarding"))) {
          router.replace("/paybid/onboarding" as any);
        }
        return;
      }
      if (!isAgent) {
        // User logged in but not an agent → force re-auth into paybid.
        // Garde-fou : si l'on est DÉJÀ sur /paybid/login, re-remplacer crée une
        // nouvelle route key → nouveau nav state → segments changent → cet effet
        // se re-déclenche → boucle infinie "Maximum update depth exceeded" (web).
        if (segments[1] !== "login") {
          router.replace("/paybid/login" as any);
        }
        return;
      }
      // v11 — Whitelist des routes PARTAGÉES autorisées en mode Paybid.
      // Sans cela, ouvrir /profile-account, /chat/[id], /wallet/recharge, /personal-info,
      // /kyc, /notifications, /transfer/[id], /beneficiaries, /disputes etc. depuis Paybid
      // était systématiquement rerouté vers /paybid/(tabs) → "plante" perçu par l'utilisateur.
      const PAYBID_ALLOWED_SHARED_PREFIXES = [
        "profile-",
        "personal-info",
        "kyc",
        // "notification" (singulier) — couvre /notifications ET
        // /notification-detail ; avec "notifications" seul, le détail
        // rebouclait vers /paybid/(tabs) sans jamais s'afficher.
        "notification",
        "chat",
        "wallet",
        "transfer",
        "beneficiaries",
        "disputes",
        "loyalty",
        "sessions",
        "languages",
        "sbtag",
        "appearance",
        "billing",
        "security",
        "promo",
        "search",
        // v15 — Routes Profil > Aide & Récompenses (item Paybid 12/06/2026)
        "contact",
        "support",
        "legal",
        "referral",
        "ratings",
        // v16 — routes Profil supplémentaires (item Paybid 19/06/2026)
        "preferences",
        "notifications-settings",
        // v17 — menu Wallet agent (item retour testeur 07/2026) : plafonds,
        // reçus, contacts, documents, limites renvoyaient au Tableau faute
        // d'être dans la whitelist.
        "payment-",
        "receipts",
        "contacts",
        "documents",
        "limits",
        "operations",
        "change-",
        "scheduled-transfers",
        "settings",
        "qrscan",
        // Liés depuis /qrscan et les menus partagés — sans eux, le flux
        // « vérifier un transfert » rebouclait vers /paybid/(tabs).
        "verify-transfer",
        "language-select",
        // Page publique de retrait (QR bénéficiaire sans compte)
        "pickup",
        "_sitemap",
        "+not-found",
      ];
      const top = segments[0];
      const isAllowedShared = top && PAYBID_ALLOWED_SHARED_PREFIXES.some(
        (p) => top === p || top.startsWith(p)
      );
      // Agent PAYBID → "Créer mon PIN" (PinGate / cashin) : (auth)/create-pin
      // doit rester accessible — avant, il rebouclait vers /paybid/(tabs)
      // et l'app semblait se réinitialiser brutalement.
      const onCreatePinRoute = inAuth && segments[1] === "create-pin";
      if (!inPaybid && !isAllowedShared && !onCreatePinRoute) {
        router.replace("/paybid/(tabs)" as any);
      }
      return;
    }

    // === SENDBID (client) variant — default ===
    // PAYBID routes are blocked in this APK, SAUF sur le web (preview/admin)
    // où les agents peuvent tester l'app PAYBID sans changer de build.
    if (inPaybid && Platform.OS === "web") {
      // Sur le web, /paybid exige un compte agent : un visiteur non connecté
      // (ou un client SENDBID connecté) est renvoyé vers l'écran de login agent.
      // Le return final est indispensable : sinon /paybid/login retombe dans la
      // règle générique `!user && !isPublic` → /welcome et masque tout PAYBID.
      const onPaybidAuth = segments[1] === "login" || segments[1] === "signup" || segments[1] === "onboarding";
      if ((!user || !isAgent) && !onPaybidAuth) {
        router.replace("/paybid/onboarding" as any);
      }
      return;
    }
    if (inPaybid) {
      router.replace(user ? "/(tabs)" : "/welcome");
      return;
    }
    const isPublic =
      (segments as string[]).length === 0 ||
      (segments[0] as string) === "index" ||
      segments[0] === "onboarding" ||
      segments[0] === "welcome" ||
      segments[0] === "landing" ||
      // QR de retrait public — bénéficiaire sans compte (lien reçu par SMS/email)
      (segments[0] as string) === "pickup" ||
      // Choix de langue au premier lancement (langue système non supportée)
      (segments[0] as string) === "language-select" ||
      // Documents légaux — accessibles publiquement (CGU, RGPD, mentions…)
      (segments[0] as string) === "legal" ||
      inAuth;
    if (!user && !isPublic) {
      router.replace("/welcome");
    } else if (user && (inAuth || segments[0] === "welcome" || segments[0] === "onboarding")) {
      // "Mot de passe oublié" doit rester accessible même CONNECTÉ — sinon un
      // utilisateur avec une session active qui tape "oublié ?" rebouclait
      // vers l'accueil (boucle perçue).
      if (inAuth && (segments[1] === "forgot-password" || segments[1] === "reset-password")) {
        return;
      }
      // Un utilisateur SANS PIN (typiquement un agent fraîchement inscrit) doit
      // pouvoir rester sur create-pin — sinon le reroutage par rôle le reboucle
      // vers /paybid/(tabs) et il ne peut jamais créer son code.
      if (inAuth && (segments[1] === "create-pin" || segments[1] === "verify-otp")) {
        // On laisse toujours un utilisateur CONNECTÉ rejoindre create-pin et
        // verify-otp (tunnel de vérification post-inscription) :
        // le store peut avoir un has_pin périmé (ex. PIN réinitialisé par
        // l'admin → pin_hash supprimé côté serveur mais has_pin=true en
        // local) — vérifier has_pin ici rebouclait l'utilisateur vers
        // l'accueil au lieu de le laisser recréer son code.
        return;
      }
      if (!isAgent && pendingPaymentRequest.current) {
        const id = pendingPaymentRequest.current;
        pendingPaymentRequest.current = null;
        router.replace({ pathname: "/wallet/pay-request/[id]", params: { id } } as any);
        return;
      }
      // Post-login routing basé sur le rôle
      const role = (user as any).role;
      if (isAgent) {
        if (Platform.OS === "web") {
          router.replace("/paybid/(tabs)" as any);
        } else {
          // Build SENDBID natif : compte agent → il installe l'APK PAYBID.
          showToast("Ce compte est un compte agent — utilisez l'application PAYBID.", "info");
          void useAuth.getState().logout();
        }
      } else if (role === "admin" || role === "super_admin") {
        router.replace("/admin" as any);
      } else if (role === "partner_admin") {
        router.replace("/partner" as any);
      } else if (role === "agent_admin") {
        router.replace("/agent" as any);
      } else {
        router.replace("/(tabs)");
      }
    } else if (user && isAgent && inTabs) {
      if (Platform.OS === "web") {
        router.replace("/paybid/(tabs)" as any);
      } else {
        showToast("Ce compte est un compte agent — utilisez l'application PAYBID.", "info");
        void useAuth.getState().logout();
        return;
      }
    }
  }, [user, hydrated, segments, router, appVariant, linkParams.id]);

  // Register push token once user is authenticated
  useEffect(() => {
    if (!hydrated || !user) return;
    configurePushHandlers();
    registerForPushAndSync().catch(() => {});
    // Boss : toutes les autorisations (caméra, contacts, galerie) sont obtenues
    // au lancement de l'application — une seule fois, jamais bloquant.
    primePermissionsAtLaunch().catch(() => {});
  }, [hydrated, user]);

  if ((!fontsLoaded && !fontError) || !hydrated || !i18nReady) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.neutrals.background }}>
        <ActivityIndicator color={colors.primary.base} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <StatusBar style={isDark ? "light" : "dark"} />
        <ToastProvider>
          {/* key inclut isDark : remount complet → toutes les vues se re-rendent
              avec la nouvelle palette (styles figés inclus via colors réactif). */}
          <Stack key={`${locale}-${isDark ? "dark" : "light"}`} screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: colors.neutrals.background } }} />
          <ConfirmHost />
        </ToastProvider>
        {/* v10 — Pendant la création du PIN post-inscription, RIEN d'autre ne doit
            apparaître (pas de bouclier flottant, pas d'AppLockGate). Spec item 1. */}
        {user && (user as any).has_pin !== false ? <VerificationReminder /> : null}
        {user && (user as any).has_pin !== false ? <AppLockGate /> : null}
        {user ? <NotifWatcher /> : null}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
