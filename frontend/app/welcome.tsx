import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { SendBidLogo } from "../src/components/Logo";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";

/**
 * SENDBID Welcome — Imperial Edition (v4.0 faithful).
 * Dedicated to the client app. NO cross-link to the PAYBID agent app
 * (agent access lives in its own APK).
 */
export default function Welcome() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();

  return (
    <LinearGradient colors={["#000A42", "#022a6b", "#000A42"]} style={styles.bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        <View style={styles.hero}>
          <View style={styles.logoBox}>
            <SendBidLogo size={80} />
          </View>
          <TText variant="display" weight="extraBold" color="white" align="center" style={{ letterSpacing: 2, marginTop: spacing.xl }}>
            SENDBID
          </TText>
          <TText variant="subtitle" color="rgba(255,255,255,0.92)" align="center" style={{ marginTop: 6, fontStyle: "italic" }} serif>
            {t("welcome.slogan")}
          </TText>
          <TText variant="body" color="rgba(255,255,255,0.78)" align="center" style={{ marginTop: spacing.lg, paddingHorizontal: spacing.xl }}>
            {t("welcome.tagline")}
          </TText>

          <View style={styles.statsRow}>
            <Stat label={t("welcome.countries")} value="250+" />
            <View style={styles.sep} />
            <Stat label={t("welcome.agents")} value="10k+" />
            <View style={styles.sep} />
            <Stat label={t("welcome.transfers")} value="2M+" />
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView edges={["bottom"]} style={styles.actions}>
        <View style={styles.ctaRow}>
          <TouchableOpacity
            testID="welcome-login"
            onPress={() => router.push("/(auth)/login")}
            style={styles.loginFrosted}
            activeOpacity={0.85}
          >
            <TText variant="body" weight="bold" color="white">{t("welcome.logIn")}</TText>
          </TouchableOpacity>
          <Button
            testID="welcome-create-account"
            title={t("welcome.signUp")}
            onPress={() => router.push("/(auth)/signup")}
            fullWidth={false}
            style={styles.signupBtn}
          />
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 12 }}>
      <TText variant="title" weight="extraBold" color="white" serif>{value}</TText>
      <TText variant="label" color="rgba(255,255,255,0.7)">{label}</TText>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1 },
  hero: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  logoBox: {
    width: 112, height: 112, borderRadius: 36,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.2)",
  },
  statsRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    marginTop: spacing.xxl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: radii.xl,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.08)",
  },
  sep: { width: 1, height: 28, backgroundColor: "rgba(255,255,255,0.15)" },
  actions: { padding: spacing.lg, paddingBottom: spacing.xl },
  ctaRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  loginFrosted: { flex: 1, height: 56, borderRadius: radii.xl, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)", borderWidth: 1, borderColor: "rgba(255,255,255,0.38)" },
  signupBtn: { flex: 1, backgroundColor: "#10B981" },
});
