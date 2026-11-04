import React from "react";
import { View, StyleSheet, TouchableOpacity, ScrollView, Linking } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../../src/components/TText";
import { spacing, radii } from "../../src/theme";
import { t, useLocale } from "../../src/i18n";

const BENEFITS = [
  { icon: "cash", titleKey: "pbl.b1t", descKey: "pbl.b1d", color: "#F59E0B" },
  { icon: "time-outline", titleKey: "pbl.b2t", descKey: "pbl.b2d", color: "#10B981" },
  { icon: "people-outline", titleKey: "pbl.b3t", descKey: "pbl.b3d", color: "#3B82F6" },
  { icon: "shield-checkmark", titleKey: "pbl.b4t", descKey: "pbl.b4d", color: "#8B5CF6" },
];

const TYPES = [
  { icon: "business", titleKey: "pbl.ty1t", descKey: "pbl.ty1d", color: "#54280f" },
  { icon: "briefcase", titleKey: "pbl.ty2t", descKey: "pbl.ty2d", color: "#54280f" },
  { icon: "people", titleKey: "pbl.ty3t", descKey: "pbl.ty3d", color: "#54280f" },
];

export default function LandingPaybid() {
  useLocale((st) => st.locale);
  const router = useRouter();
  return (
    <LinearGradient colors={["#54280f", "#54280f", "#54280f"]} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={["top"]}>
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
          {/* Nav */}
          <View style={styles.nav}>
            <TouchableOpacity onPress={() => router.push("/landing" as any)} style={styles.back}><Ionicons name="chevron-back" size={20} color="white" /></TouchableOpacity>
            <TText variant="title" weight="extraBold" color="white">PAYBID</TText>
            <View style={{ width: 40 }} />
          </View>

          {/* Audience switcher : Clients / Agents */}
          <View style={styles.audienceSwitch}>
            <TouchableOpacity onPress={() => router.push("/landing" as any)} style={styles.audienceTab}>
              <Ionicons name="person" size={14} color="white" />
              <TText variant="caption" weight="bold" color="white" style={{ marginLeft: 6 }}>{t("ld.audClients")}</TText>
            </TouchableOpacity>
            <View style={[styles.audienceTab, styles.audienceTabActive]}>
              <Ionicons name="briefcase" size={14} color="#54280f" />
              <TText variant="caption" weight="extraBold" color="#54280f" style={{ marginLeft: 6 }}>{t("ld.audAgents")}</TText>
            </View>
          </View>

          {/* Hero */}
          <View style={styles.hero}>
            <View style={styles.heroChip}>
              <Ionicons name="trending-up" size={12} color="#FBBF24" />
              <TText variant="label" weight="bold" color="#FBBF24" style={{ marginLeft: 4 }}>{t("pbl.heroChip")}</TText>
            </View>
            <TText variant="display" weight="extraBold" color="white" align="center" style={{ fontSize: 34, lineHeight: 40 }}>
              {t("pbl.heroA")}<TText weight="extraBold" color="#FBBF24" style={{ fontSize: 34 }}>{t("pbl.heroB")}</TText>
            </TText>
            <TText variant="body" color="rgba(255,255,255,0.75)" align="center" style={{ marginTop: spacing.md, lineHeight: 22 }}>
              {t("pbl.heroSub")}
            </TText>
            <TouchableOpacity onPress={() => router.push("/paybid/signup" as any)} style={styles.cta}>
              <TText variant="body" weight="extraBold" color="white">{t("pbl.cta")}</TText>
              <Ionicons name="arrow-forward" size={20} color="white" style={{ marginLeft: 8 }} />
            </TouchableOpacity>
          </View>

          {/* Types */}
          <TText variant="subtitle" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.xxl }}>
            {t("pbl.typesTitle")}
          </TText>
          <View style={{ paddingHorizontal: spacing.lg, marginTop: spacing.lg, gap: 10 }}>
            {TYPES.map((ty) => (
              <View key={ty.titleKey} style={styles.typeCard}>
                <View style={[styles.typeIcon, { backgroundColor: ty.color + "33" }]}>
                  <Ionicons name={ty.icon as any} size={24} color={ty.color} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="extraBold" color="white">{t(ty.titleKey)}</TText>
                  <TText variant="caption" color="rgba(255,255,255,0.7)">{t(ty.descKey)}</TText>
                </View>
              </View>
            ))}
          </View>

          {/* Benefits */}
          <TText variant="subtitle" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.xxl }}>
            {t("pbl.benefitsTitle")}
          </TText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: spacing.lg, paddingHorizontal: spacing.lg }}>
            {BENEFITS.map((b) => (
              <View key={b.titleKey} style={styles.benefit}>
                <View style={[styles.benefitIcon, { backgroundColor: b.color + "22" }]}>
                  <Ionicons name={b.icon as any} size={22} color={b.color} />
                </View>
                <TText variant="body" weight="extraBold" color="white" style={{ marginTop: 8 }}>{t(b.titleKey)}</TText>
                <TText variant="caption" color="rgba(255,255,255,0.7)" style={{ marginTop: 4, lineHeight: 18 }}>{t(b.descKey)}</TText>
              </View>
            ))}
          </View>

          {/* CTA final */}
          <LinearGradient colors={["#54280f", "#54280f", "#54280f"]} style={styles.ctaCard}>
            <TText variant="title" weight="extraBold" color="white" align="center">{t("pbl.ctaTitle")}</TText>
            <TText variant="caption" color="rgba(255,255,255,0.9)" align="center" style={{ marginTop: 4 }}>{t("pbl.ctaSub")}</TText>
            <TouchableOpacity onPress={() => router.push("/paybid/signup" as any)} style={styles.ctaFinalBtn}>
              <TText variant="body" weight="extraBold" color="#54280f">{t("pbl.ctaBtn")}</TText>
            </TouchableOpacity>
          </LinearGradient>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  back: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  audienceSwitch: { flexDirection: "row", marginHorizontal: spacing.lg, marginTop: 4, padding: 4, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  audienceTab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 9, borderRadius: radii.full },
  audienceTabActive: { backgroundColor: "white" },
  hero: { paddingHorizontal: spacing.lg, alignItems: "center", paddingTop: spacing.xl },
  heroChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full, backgroundColor: "rgba(251,191,36,0.15)", marginBottom: spacing.md },
  cta: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: "#54280f", paddingVertical: 14, paddingHorizontal: 24, borderRadius: radii.full, marginTop: spacing.lg },
  typeCard: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: radii.xl, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  typeIcon: { width: 44, height: 44, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  benefit: { width: "48%", backgroundColor: "rgba(255,255,255,0.06)", padding: 14, borderRadius: radii.xl, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  benefitIcon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  ctaCard: { marginHorizontal: spacing.lg, marginTop: spacing.xxl, padding: spacing.xl, borderRadius: radii.xxl, alignItems: "center" },
  ctaFinalBtn: { backgroundColor: "white", paddingHorizontal: 28, paddingVertical: 14, borderRadius: radii.full, marginTop: spacing.md },
});
