import React, { useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform, ScrollView } from "react-native";
import { showToast } from "../../src/toastBus";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuth from "expo-local-authentication";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { SendBidLogo } from "../../src/components/Logo";
import { PinGate } from "../../src/components/PinGate";
import { markFreshLogin } from "../../src/components/AppLockGate";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { useThemedPaybidColors } from "../../src/themeContext";
import { useKeyboardVisible } from "../../src/useKeyboardVisible";
import { useKeyboardPadding } from "../../src/useKeyboardPadding";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import WebShell from "../../src/components/WebShell";

export default function PaybidLogin() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const setSession = useAuth((s) => s.setSession);
  const getBio = useAuth((s) => s.getBiometricToken);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pinGateOpen, setPinGateOpen] = useState(false);
  const kbVisible = useKeyboardVisible();
  const kbPadding = useKeyboardPadding();
  const scrollRef = React.useRef<ScrollView>(null);
  const [postLoginUser, setPostLoginUser] = useState<any>(null);
  const [bioToken, setBioToken] = useState<string | null>(null);

  // Famille complète des rôles PAYBID — alignée sur AGENT_APP_ROLES
  // (core/permissions.py) : un superviseur HQ (holding, agent_admin) ne
  // doit pas être rejeté à la connexion.
  const isPaybidRole = (u: any) => !!u?.agent_type || [
    "agent", "agent_admin", "super_agent", "mobile_agent", "cashier",
    "guichet", "responsible", "controller", "agent_controller", "holding",
    "partner_admin", "agent_commerce", "guichetier",
  ].includes(u?.role);



  React.useEffect(() => {
    getBio().then(setBioToken).catch(() => {});
  }, []);

  const finalizeSession = async (u: any) => {
    markFreshLogin();
    await setSession(u._access_token || (await AsyncStorage.getItem("sb_token")) || "", { ...u, _access_token: undefined });
    router.replace("/paybid/(tabs)" as any);
  };

  const submit = async () => {
    setErr(null);
    if (!email.trim() || !password) {
      setErr(t("pbOps.emailPwdRequired"));
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post("/auth/login", { identifier: email.trim(), password }, { __silent: true } as any);
      if (!isPaybidRole(data.user)) {
        setErr("Ce compte n'est pas un compte agent PAYBID");
        return;
      }
      const hasPin = !!(data.user?.has_pin || data.user?.pin_hash);
      if (!hasPin) {
        // Agent sans PIN : création obligatoire avant d'entrer
        await setSession(data.access_token, data.user);
        router.replace({ pathname: "/(auth)/create-pin" as any, params: { user_id: data.user?.id, skip_otp: "1" } });
        return;
      }
      // A un PIN : token stocké pour l'interceptor /auth/verify-pin,
      // session publiée seulement après validation du PIN
      await AsyncStorage.setItem("sb_token", data.access_token);
      setPostLoginUser({ ...data.user, _access_token: data.access_token });
      setPinGateOpen(true);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const onPinGateSuccess = async () => {
    if (!postLoginUser) { setPinGateOpen(false); return; }
    setPinGateOpen(false);
    await finalizeSession(postLoginUser);
    setPostLoginUser(null);
  };

  const onPinGateCancel = async () => {
    setPinGateOpen(false);
    setPostLoginUser(null);
    try { await AsyncStorage.removeItem("sb_token"); } catch {}
    try { await AsyncStorage.removeItem("sb_user"); } catch {}
  };

  const biometricLogin = async () => {
    if (loading) return;
    if (!bioToken) {
      showToast(t("pbOps.bioSetupMsg"), "info");
      return;
    }
    setErr(null);
    try {
      if (Platform.OS !== "web") {
        const r = await LocalAuth.authenticateAsync({ promptMessage: "Authentification PAYBID", fallbackLabel: "Mot de passe" });
        if (!r.success) return;
      }
      const { data } = await api.post("/auth/biometric-login", { biometric_token: bioToken }, { __silent: true } as any);
      if (!isPaybidRole(data.user)) {
        setErr("Ce compte n'est pas un compte agent PAYBID");
        return;
      }
      markFreshLogin();
      await setSession(data.access_token, data.user);
      router.replace("/paybid/(tabs)" as any);
    } catch (e: any) { setErr(apiError(e)); }
  };

  return (
    <View style={{ flex: 1 }}>
      <WebShell background={paybidColors.primary.dark} maxWidth={480}>
      {kbVisible ? null : (
      <LinearGradient colors={paybidColors.gradients.splash} style={styles.hero}>
        <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
          <View style={styles.heroContent}>
            <View style={styles.logoBox}>
              <SendBidLogo size={64} brand="paybid" />
            </View>
            <TText variant="display" weight="extraBold" color="white" align="center" style={{ letterSpacing: 1 }}>PAYBID</TText>
            <TText variant="subtitle" color="rgba(255,255,255,0.92)" align="center">Accept. Deliver. Earn.</TText>
            <TText variant="caption" color="rgba(255,255,255,0.85)" align="center" style={{ marginTop: spacing.md }}>
              L&apos;app agent du réseau SENDBID
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>
      )}
      <View style={styles.formWrap}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: kbPadding + 24, justifyContent: kbVisible ? "flex-end" : "flex-start" }}
        >
        <SafeAreaView edges={["bottom"]} style={styles.form}>
          <TText variant="subtitle" weight="extraBold" color={paybidColors.primary.base} style={{ marginBottom: 4 }}>Connexion agent</TText>
          <TText variant="caption" color={paybidColors.accent.base} weight="semiBold" style={{ marginBottom: spacing.lg }}>{t("pbOps.supervisorCreds")}</TText>
          <Input
            testID="paybid-email"
            label="Email agent"
            value={email}
            onChangeText={setEmail}
            icon="person-outline"
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="vous@exemple.com"
            labelColor={paybidColors.accent.base}
            boxStyle={{ backgroundColor: paybidColors.neutrals.surface, borderColor: paybidColors.neutrals.border }}
            style={{ color: paybidColors.neutrals.textPrimary }}
            placeholderTextColor={paybidColors.neutrals.textTertiary}
          />
          <Input
            testID="paybid-password"
            label={t("finalBits.password")}
            value={password}
            onChangeText={setPassword}
            icon="lock-closed-outline"
            secureTextEntry
            passwordToggle
            placeholder={t("finalBits.yourPassword")}
            labelColor={paybidColors.accent.base}
            boxStyle={{ backgroundColor: paybidColors.neutrals.surface, borderColor: paybidColors.neutrals.border }}
            style={{ color: paybidColors.neutrals.textPrimary }}
            placeholderTextColor={paybidColors.neutrals.textTertiary}
          />
          {err ? <TText variant="caption" color={paybidColors.status.error}>{err}</TText> : null}
          <TouchableOpacity testID="paybid-forgot" onPress={() => router.push("/(auth)/forgot-password" as any)} style={{ alignSelf: "flex-end", marginBottom: 8 }}>
            <TText variant="caption" weight="semiBold" color={paybidColors.primary.base}>{t("pbOps.forgotPwd")}</TText>
          </TouchableOpacity>
          <View style={{ height: 8 }} />
          <Button testID="paybid-submit" title="Se connecter" loading={loading} onPress={submit} icon="arrow-forward" style={{ backgroundColor: paybidColors.primary.base }} />
          {bioToken ? (
            <TouchableOpacity testID="paybid-bio-login" onPress={biometricLogin} style={styles.bioRow}>
              <Ionicons name="finger-print" size={22} color={paybidColors.primary.base} />
              <TText variant="caption" weight="extraBold" color={paybidColors.primary.base} style={{ marginLeft: 8 }}>
                Connexion biométrique
              </TText>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity testID="paybid-go-signup" onPress={() => router.push("/paybid/signup" as any)} style={{ alignSelf: "center", marginTop: spacing.md }}>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
              Pas encore agent ? <TText variant="caption" weight="extraBold" color={paybidColors.primary.base}>{" "}Créer un compte</TText>
            </TText>
          </TouchableOpacity>
        </SafeAreaView>
        </ScrollView>
      </View>

      <PinGate
        visible={pinGateOpen}
        onSuccess={onPinGateSuccess}
        onCancel={onPinGateCancel}
      />
      </WebShell>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  hero: { flex: 0.7 },
  heroContent: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  logoBox: { width: 88, height: 88, borderRadius: radii.xxl, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center", marginBottom: spacing.sm },
  formWrap: { flex: 1, backgroundColor: c.neutrals.background },
  form: { padding: spacing.xl },
  bioRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: spacing.md, paddingVertical: 10 },
});
