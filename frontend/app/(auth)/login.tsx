import React, { useEffect, useRef, useState } from "react";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, Platform, ScrollView } from "react-native";
import { confirmAction } from "../../src/confirm";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import * as LocalAuth from "expo-local-authentication";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { Image } from "expo-image";
import { PinGate } from "../../src/components/PinGate";
import { markFreshLogin } from "../../src/components/AppLockGate";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { useKeyboardVisible } from "../../src/useKeyboardVisible";
import { useKeyboardPadding } from "../../src/useKeyboardPadding";
import { t, useLocale } from "../../src/i18n";
/**
 * Login v4.0 — Dark navy gradient header with logo + "Bon retour parmi nous",
 * white card with rounded corners holding form, teal "Se connecter",
 * separator "OU", biometric option, forgot password link, signup link.
 */
export default function Login() {
  const kbVisible = useKeyboardVisible();
  const kbPadding = useKeyboardPadding();
  useLocale((state) => state.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const getBio = useAuth((s) => s.getBiometricToken);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioToken, setBioToken] = useState<string | null>(null);
  // PIN gate post-login (obligatoire à chaque connexion par mot de passe)
  const [pinGateOpen, setPinGateOpen] = useState(false);
  const [postLoginUser, setPostLoginUser] = useState<any>(null);
  const scrollRef = useRef<ScrollView>(null);

  // Clavier ouvert → la page « monte » : le formulaire vient se coller juste
  // au-dessus du clavier au lieu de laisser un vide blanc sous les champs.
  useEffect(() => {
    if (!kbVisible) return;
    const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 180);
    return () => clearTimeout(id);
  }, [kbVisible]);

  useEffect(() => {
    (async () => {
      try {
        const compat = await LocalAuth.hasHardwareAsync();
        const enrolled = await LocalAuth.isEnrolledAsync();
        setBioAvailable(compat && enrolled && Platform.OS !== "web");
      } catch { setBioAvailable(false); }
      const t = await getBio();
      setBioToken(t || null);
    })();
  }, [getBio]);

  // Redirection selon le rôle : admin/super_admin → /admin, partner_admin → /partner,
  // agent_admin (super-agent) → /agent, agent → /paybid, sinon (user) → /(tabs).
  // Spec v7 : pour les utilisateurs CLIENT sans PIN, on force /create-pin
  const routeForRole = (u: any): any => {
    const r = u?.role;
    if (r === "admin" || r === "super_admin") return "/admin";
    if (r === "partner_admin") return "/partner";
    // Toute la famille PAYBID (agent, superviseur HQ, agence, guichetier…)
    // atterrit dans l'app agents — avant, agent_admin allait vers "/agent"
    // (écran scan SENDBID) et super_agent/holding tombaient dans le flux client.
    const PAYBID_ROLES = ["agent", "agent_admin", "super_agent", "mobile_agent", "cashier",
      "guichet", "responsible", "controller", "agent_controller", "holding",
      "agent_commerce", "guichetier"];
    if (PAYBID_ROLES.includes(r) || u?.agent_type) return "/paybid/(tabs)";
    // Client : PIN obligatoire — si pas encore créé, redirection forcée
    if (!u?.has_pin && !u?.pin_hash) return { pathname: "/(auth)/create-pin", params: { user_id: u?.id, skip_otp: "1" } };
    return "/(tabs)";
  };

  const submit = async () => {
    setErr(null); setLoading(true);
    try {
      const { data } = await api.post("/auth/login", { identifier, password }, { __silent: true } as any);
      const role = data.user?.role;
      const isPrivileged = role === "admin" || role === "super_admin" || role === "partner_admin" || role === "agent_admin" || role === "agent";
      const hasPin = !!(data.user?.has_pin || data.user?.pin_hash);
      // CAS 1 — Pas de PIN + client : flow standard (création de PIN obligatoire)
      if (!hasPin && !isPrivileged) {
        await setSession(data.access_token, data.user);
        router.replace({ pathname: "/(auth)/create-pin" as any, params: { user_id: data.user?.id, skip_otp: "1" } });
        return;
      }
      // CAS 2 — Pas de PIN + privilégié (agent/admin) : on autorise mais on l'invite à en créer un
      if (!hasPin && isPrivileged) {
        await setSession(data.access_token, data.user);
        const target = routeForRole(data.user);
        router.replace(target);
        return;
      }
      // CAS 3 — A un PIN : on stocke uniquement le token côté AsyncStorage (pour que
      // l'interceptor de /auth/verify-pin marche) MAIS on NE PUBLIE PAS l'utilisateur
      // dans le store Zustand tant que le PIN n'est pas validé.
      // Cela évite que _layout.tsx redirige l'utilisateur dans /(tabs) avant la PIN-gate.
      await AsyncStorage.setItem("sb_token", data.access_token);
      setPostLoginUser({ ...data.user, _access_token: data.access_token });
      setPinGateOpen(true);
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  // Une fois le PIN vérifié → on publie la session dans le store et on route
  const onPinGateSuccess = async () => {
    if (!postLoginUser) { setPinGateOpen(false); return; }
    // v12 — Spec utilisateur : ÉVITER le double PIN-gate (Confirmer puis App verrouillée).
    // On marque la connexion comme fraîche AVANT setSession, car le useEffect[user]
    // d'AppLockGate se déclenche dès que `user` devient défini dans le store.
    // Si on appelait markFreshLogin() APRÈS setSession, AppLockGate aurait déjà décidé
    // de re-verrouiller (setLocked(true)) → 2e écran "App verrouillée" qui apparaît tout
    // de suite. L'ordre correct est : flag → session → routing.
    markFreshLogin();
    try {
      await setSession(postLoginUser._access_token, postLoginUser);
    } catch {}
    setPinGateOpen(false);
    const target = routeForRole(postLoginUser);
    router.replace(target as any);

    // Onboarding biométrique : proposé UNE FOIS si le device supporte + user n'a pas encore activé
    try {
      if (bioAvailable && !bioToken && Platform.OS !== "web") {
        const seen = await AsyncStorage.getItem("bio_prompt_seen");
        if (!seen) {
          await AsyncStorage.setItem("bio_prompt_seen", "1");
          setTimeout(() => {
            confirmAction(
              t("tpl.quickUnlock"),
              "Activer Face ID / Empreinte digitale pour vous connecter d'un simple regard/toucher à chaque prochaine ouverture ?",
              () => router.push("/security" as any),
              "Activer",
              "Plus tard",
              undefined,
              false,
            );
          }, 800);
        }
      }
    } catch {}

    setPostLoginUser(null);
  };

  // Annulation du PIN-gate : on purge le token pour rester sécurisé
  const onPinGateCancel = async () => {
    setPinGateOpen(false);
    setPostLoginUser(null);
    try { await AsyncStorage.removeItem("sb_token"); } catch {}
    try { await AsyncStorage.removeItem("sb_user"); } catch {}
  };

  const biometricLogin = async () => {
    if (!bioToken) {
      showToast(t("auth3.biometryNotSetup"), "info");
      return;
    }
    try {
      if (Platform.OS !== "web") {
        const r = await LocalAuth.authenticateAsync({ promptMessage: "Authentification SENDBID", fallbackLabel: "Mot de passe" });
        if (!r.success) return;
      }
      const { data } = await api.post("/auth/biometric-login", { biometric_token: bioToken }, { __silent: true } as any);
      await setSession(data.access_token, data.user);
      const target = routeForRole(data.user);
      router.replace(target);
    } catch (e: any) { setErr(apiError(e)); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#022a6b" }}>
      {kbVisible ? (
      /* Clavier ouvert : le hero complet est remplacé par un bandeau compact
         — sans cela le haut de l'écran restait un vide blanc pendant la saisie. */
      <View style={{ backgroundColor: "#022a6b" }}>
        <SafeAreaView edges={["top"]}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
            <TouchableOpacity onPress={() => goBack(router, "/welcome")} hitSlop={8}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <Image
              source={require("../../assets/images/sendbid-logo.png")}
              style={{ width: 28, height: 28, borderRadius: 8, marginLeft: 8 }}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <TText weight="extraBold" color="white" style={{ marginLeft: 8 }}>{t("auth.loginTitle")}</TText>
          </View>
        </SafeAreaView>
      </View>
      ) : (
      <LinearGradient colors={["#022a6b", "#052080", "#022a6b"]} style={styles.header}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.headerTop}>
            <TouchableOpacity onPress={() => goBack(router, "/welcome")} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
          </View>
          <View style={styles.headerBody}>
            {/* Logo maquette : 80×80, coins 22px, ombre, sans cadre */}
            <Image
              source={require("../../assets/images/sendbid-logo.png")}
              style={styles.logo}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <TText variant="title" weight="extraBold" color="white" style={{ marginTop: spacing.md }}>
              {t("auth.loginTitle")}
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.8)" style={{ marginTop: 4 }}>
              {t("auth.loginSubtitle")}
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>
      )}

      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          style={styles.card}
          contentContainerStyle={[styles.cardInner, { flexGrow: 1, paddingBottom: kbPadding + spacing.xxxl, justifyContent: kbVisible ? "flex-end" : "flex-start" }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Input
            testID="login-identifier"
            label={t("auth.identifier")}
            labelColor="#000000"
            value={identifier}
            onChangeText={setIdentifier}
            icon="person-outline"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder={t("finalBits.emailPh")}
            boxStyle={{ backgroundColor: "#FFFFFF", borderColor: "#D1D5DB" }}
            style={{ color: "#0F172A" }}
            placeholderTextColor="#6B7280"
          />
          <Input
            testID="login-password"
            label={t("auth.password")}
            labelColor="#000000"
            value={password}
            onChangeText={setPassword}
            icon="lock-closed-outline"
            passwordToggle
            secureTextEntry
            placeholder="••••••••"
            boxStyle={{ backgroundColor: "#FFFFFF", borderColor: "#D1D5DB" }}
            style={{ color: "#0F172A" }}
            placeholderTextColor="#6B7280"
          />

          <TouchableOpacity
            testID="login-forgot"
            onPress={() => router.push("/(auth)/forgot-password")}
            style={styles.forgotRow}
          >
            <TText variant="caption" weight="semiBold" color={colors.primary.base}>
              {t("auth.forgot")}
            </TText>
          </TouchableOpacity>

          {err ? <TText variant="caption" color={colors.status.error} style={{ marginBottom: spacing.sm }}>{err}</TText> : null}

          <Button
            testID="login-submit"
            title={t("welcome.logIn")}
            onPress={submit}
            loading={loading}
            icon="arrow-forward"
            fullWidth={false}
            style={{ backgroundColor: "#10B981", alignSelf: "center", minWidth: "58%" }}
          />

          {/* Connexion biométrique — affichée si l'utilisateur a activé Face ID / empreinte */}
          {bioAvailable && bioToken ? (
            <TouchableOpacity
              testID="login-biometric"
              onPress={biometricLogin}
              style={styles.bioBtn}
              activeOpacity={0.85}
            >
              <Ionicons name="finger-print" size={22} color={colors.primary.base} />
              <TText variant="body" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 10 }}>
                {t("auth.biometric")}
              </TText>
            </TouchableOpacity>
          ) : null}

          <View style={styles.signupRow}>
            <TText variant="caption" color={colors.neutrals.textSecondary}>
              {t("auth.noAccount")}{" "}
            </TText>
            <TouchableOpacity testID="login-go-signup" onPress={() => router.replace("/(auth)/signup")}>
              <TText variant="caption" weight="bold" color={colors.primary.base}>
                {t("auth.signUp")}
              </TText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>

      {/* PIN-gate obligatoire post mot-de-passe (à chaque connexion) */}
      <PinGate
        visible={pinGateOpen}
        title={t("auth3.confirmIdentity")}
        subtitle={t("auth3.pinSubtitle")}
        onSuccess={onPinGateSuccess}
        onCancel={onPinGateCancel}
        allowBiometric
      />
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  headerTop: { flexDirection: "row", alignItems: "center", paddingTop: spacing.sm },
  backBtn: {
    width: 36, height: 36, borderRadius: radii.full,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center", justifyContent: "center",
  },
  headerBody: { alignItems: "center", marginTop: spacing.lg },
  logo: {
    width: 80, height: 80, borderRadius: 22,
    // Ombre exacte de la maquette : 0 8px 20px rgba(0,0,0,0.28)
    shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 20, shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  card: {
    flex: 1,
    backgroundColor: colors.neutrals.background,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    marginTop: -spacing.lg,
  },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  forgotRow: { alignSelf: "flex-end", marginBottom: spacing.md },
  orRow: { flexDirection: "row", alignItems: "center", marginVertical: spacing.lg },
  orLine: { flex: 1, height: 1, backgroundColor: colors.neutrals.border },
  signupRow: { flexDirection: "row", justifyContent: "center", marginTop: spacing.xl },
  bioBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    marginTop: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.primary.base,
    backgroundColor: colors.overlays.primarySoft,
  },
})));
