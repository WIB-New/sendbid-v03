import React from "react";
import { View, StyleSheet, TouchableOpacity, ScrollView, Platform, Linking } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../src/components/TText";
import { SendBidLogo } from "../src/components/Logo";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";
/**
 * SENDBID Landing page — Site promotionnel public.
 * Accessible sans authentification via /landing.
 * Design fintech sombre avec sections héro / features / how-it-works / stats /
 * social proof / CTA final / footer.
 */
const FEATURES = [
  { icon: "flash", titleKey: "ld.f1t", descKey: "ld.f1d", color: "#F59E0B" },
  { icon: "shield-checkmark", titleKey: "ld.f2t", descKey: "ld.f2d", color: "#10B981" },
  { icon: "globe-outline", titleKey: "ld.f3t", descKey: "ld.f3d", color: "#3B82F6" },
  { icon: "rocket-outline", titleKey: "ld.f4t", descKey: "ld.f4d", color: "#8B5CF6" },
  { icon: "cash-outline", titleKey: "ld.f5t", descKey: "ld.f5d", color: "#EC4899" },
  { icon: "people-outline", titleKey: "ld.f6t", descKey: "ld.f6d", color: "#0EA5E9" },
];

const STEPS = [
  { n: 1, titleKey: "ld.st1t", descKey: "ld.st1d" },
  { n: 2, titleKey: "ld.st2t", descKey: "ld.st2d" },
  { n: 3, titleKey: "ld.st3t", descKey: "ld.st3d" },
  { n: 4, titleKey: "ld.st4t", descKey: "ld.st4d" },
];

const STATS = [
  { labelKey: "ld.sTransfers", value: "1M+" },
  { labelKey: "ld.sVolume", value: "500M€" },
  { labelKey: "ld.sAgents", value: "500+" },
  { labelKey: "ld.sRating", value: "4.8/5" },
];

export default function Landing() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  return (
    <LinearGradient colors={["#070C24", "#0A1338", "#022a6b"]} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
          {/* Nav */}
          <View style={styles.nav}>
            <SendBidLogo size={36} showText variant="light" />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity onPress={() => router.push("/(auth)/login")} style={styles.navBtn}>
                <TText variant="caption" weight="bold" color="white">{t("ld.navLogin")}</TText>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push("/(auth)/signup")} style={[styles.navBtn, styles.navBtnPrimary]}>
                <TText variant="caption" weight="extraBold" color="white">{t("ld.navSignup")}</TText>
              </TouchableOpacity>
            </View>
          </View>

          {/* Audience switcher : Clients / Agents */}
          <View style={styles.audienceSwitch}>
            <View style={[styles.audienceTab, styles.audienceTabActive]}>
              <Ionicons name="person" size={14} color="#0A1338" />
              <TText variant="caption" weight="extraBold" color="#0A1338" style={{ marginLeft: 6 }}>{t("ld.audClients")}</TText>
            </View>
            <TouchableOpacity onPress={() => router.push("/landing/paybid" as any)} style={styles.audienceTab}>
              <Ionicons name="briefcase" size={14} color="white" />
              <TText variant="caption" weight="bold" color="white" style={{ marginLeft: 6 }}>{t("ld.audAgents")}</TText>
            </TouchableOpacity>
          </View>

          {/* Hero */}
          <View style={styles.hero}>
            <View style={styles.heroChip}><Ionicons name="flash" size={12} color="#F59E0B" /><TText variant="label" weight="bold" color="#F59E0B" style={{ marginLeft: 4 }}>{t("ld.heroChip")}</TText></View>
            <TText variant="display" weight="extraBold" color="white" align="center" style={{ fontSize: 36, lineHeight: 42 }}>
              {t("ld.heroA")}<TText weight="extraBold" color="#5CE1A6" style={{ fontSize: 36 }}>{t("ld.heroB")}</TText>
            </TText>
            <TText variant="body" color="rgba(255,255,255,0.75)" align="center" style={{ marginTop: spacing.md, lineHeight: 22 }}>
              {t("ld.heroSub")}
            </TText>
            <View style={{ gap: 10, marginTop: spacing.lg }}>
              <TouchableOpacity onPress={() => router.push("/(auth)/signup")} style={styles.ctaPrimary}>
                <TText variant="body" weight="extraBold" color="white">{t("ld.ctaPrimary")}</TText>
                <Ionicons name="arrow-forward" size={20} color="white" style={{ marginLeft: 8 }} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push("/landing/paybid" as any)} style={styles.ctaSecondary}>
                <Ionicons name="people" size={20} color="white" style={{ marginRight: 8 }} />
                <TText variant="body" weight="bold" color="white">{t("ld.ctaSecondary")}</TText>
              </TouchableOpacity>
            </View>
          </View>

          {/* Stats */}
          <View style={styles.statsRow}>
            {STATS.map((s) => (
              <View key={s.labelKey} style={styles.stat}>
                <TText variant="title" weight="extraBold" color="#5CE1A6">{s.value}</TText>
                <TText variant="label" color="rgba(255,255,255,0.65)">{t(s.labelKey)}</TText>
              </View>
            ))}
          </View>

          {/* Features */}
          <TText variant="subtitle" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.xxl }}>
            {t("ld.featTitle")}
          </TText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: spacing.lg, paddingHorizontal: spacing.lg }}>
            {FEATURES.map((f) => (
              <View key={f.titleKey} style={styles.feat}>
                <View style={[styles.featIcon, { backgroundColor: f.color + "22" }]}>
                  <Ionicons name={f.icon as any} size={22} color={f.color} />
                </View>
                <TText variant="body" weight="extraBold" color="white" style={{ marginTop: 8 }}>{t(f.titleKey)}</TText>
                <TText variant="caption" color="rgba(255,255,255,0.7)" style={{ marginTop: 4, lineHeight: 18 }}>{t(f.descKey)}</TText>
              </View>
            ))}
          </View>

          {/* How it works */}
          <TText variant="subtitle" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.xxl }}>
            {t("ld.howTitle")}
          </TText>
          <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.lg, gap: 10 }}>
            {STEPS.map((s) => (
              <View key={s.n} style={styles.step}>
                <View style={styles.stepNum}><TText weight="extraBold" color="white">{s.n}</TText></View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="extraBold" color="white">{t(s.titleKey)}</TText>
                  <TText variant="caption" color="rgba(255,255,255,0.7)">{t(s.descKey)}</TText>
                </View>
              </View>
            ))}
          </View>

          {/* CTA final */}
          <LinearGradient colors={["#2D7DFF", "#22C4E8", "#2FDFB0"]} style={styles.ctaCard}>
            <TText variant="title" weight="extraBold" color="white" align="center">{t("ld.ctaTitle")}</TText>
            <TText variant="caption" color="rgba(255,255,255,0.9)" align="center" style={{ marginTop: 4 }}>{t("ld.ctaSub")}</TText>
            <TouchableOpacity onPress={() => router.push("/(auth)/signup")} style={styles.ctaFinalBtn}>
              <TText variant="body" weight="extraBold" color="#022a6b">{t("ld.ctaBtn")}</TText>
            </TouchableOpacity>
          </LinearGradient>

          {/* Footer */}
          <View style={styles.footer}>
            <TText variant="caption" color="rgba(255,255,255,0.5)" align="center">{t("ld.footer")}</TText>
            <View style={{ flexDirection: "row", justifyContent: "center", gap: 16, marginTop: 8 }}>
              <TouchableOpacity onPress={() => router.push("/legal" as any)}><TText variant="label" color="rgba(255,255,255,0.6)">{t("ld.footCgu")}</TText></TouchableOpacity>
              <TouchableOpacity onPress={() => router.push("/legal" as any)}><TText variant="label" color="rgba(255,255,255,0.6)">{t("ld.footPrivacy")}</TText></TouchableOpacity>
              <TouchableOpacity onPress={() => Linking.openURL("mailto:contact@sendbid.app")}><TText variant="label" color="rgba(255,255,255,0.6)">{t("ld.footContact")}</TText></TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  nav: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  navBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.1)" },
  navBtnPrimary: { backgroundColor: colors.primary.base },
  audienceSwitch: { flexDirection: "row", marginHorizontal: spacing.lg, marginTop: spacing.md, padding: 4, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  audienceTab: { flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 9, borderRadius: radii.full },
  audienceTabActive: { backgroundColor: "white" },
  hero: { paddingHorizontal: spacing.lg, alignItems: "center", paddingTop: spacing.xxxl },
  heroChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full, backgroundColor: "rgba(245,158,11,0.15)", marginBottom: spacing.md },
  ctaPrimary: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: colors.primary.base, paddingVertical: 14, paddingHorizontal: 24, borderRadius: radii.full },
  ctaSecondary: { flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", paddingVertical: 14, paddingHorizontal: 24, borderRadius: radii.full },
  statsRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-around", marginTop: spacing.xxl, paddingHorizontal: spacing.md, rowGap: 16 },
  stat: { alignItems: "center", minWidth: "22%" },
  feat: { width: Platform.OS === "web" && typeof window !== "undefined" && window.innerWidth > 600 ? "31%" : "47%", backgroundColor: "rgba(255,255,255,0.06)", padding: 14, borderRadius: radii.xl, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  featIcon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  step: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: "rgba(255,255,255,0.05)", borderRadius: radii.xl, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  stepNum: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  ctaCard: { marginHorizontal: spacing.lg, marginTop: spacing.xxl, padding: spacing.xl, borderRadius: radii.xxl, alignItems: "center" },
  ctaFinalBtn: { backgroundColor: "white", paddingHorizontal: 28, paddingVertical: 14, borderRadius: radii.full, marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.lg, marginTop: spacing.xxl, paddingVertical: spacing.lg, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
})));
