import React, { useState, useEffect } from "react";
import { View, StyleSheet, TouchableOpacity, Image as RNImage, Dimensions } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../src/components/TText";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";
type Badge = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  borderColor: string;
  pos: { top?: number | string; left?: number | string; right?: number | string; bottom?: number | string };
};

type Step = {
  key: string;
  titleKey: string;
  descKey: string;
  heroImage: string;
  heroGradient: [string, string, string];
  badges: Badge[];
};

// Onboarding v5 — Images expressives haute résolution + palette Navy/Emerald
const STEPS: Step[] = [
  {
    key: "s1",
    titleKey: "ob.s1Title",
    descKey: "ob.s1Desc",
    heroImage: require("../assets/images/onboarding_1.jpg"),
    heroGradient: [colors.primary.base, colors.primary.dark, "#04d46f"],
    badges: [
      { label: "Meilleurs taux", icon: "trending-up", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: "44%" as any, left: -20 } },
      { label: "Instantané", icon: "flash", color: "#f2a31e", borderColor: "#f2a31e", pos: { top: "60%" as any, left: -30 } },
    ],
  },
  {
    key: "s2",
    titleKey: "ob.s2Title",
    descKey: "ob.s2Desc",
    heroImage: require("../assets/images/onboarding_2.jpg"),
    heroGradient: [colors.accent.dark, "#04d46f", colors.primary.base],
    badges: [
      { label: "Cash", icon: "cash", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: 12, left: -10 } },
      { label: "Mobile Money", icon: "phone-portrait", color: "#f2a31e", borderColor: "#f2a31e", pos: { top: "42%" as any, right: -16 } },
      { label: "Virement", icon: "business", color: "#0b9f70", borderColor: "#0b9f70", pos: { bottom: 12, left: "38%" as any } },
    ],
  },
  {
    key: "s3",
    titleKey: "ob.s3Title",
    descKey: "ob.s3Desc",
    heroImage: require("../assets/images/onboarding_3.jpg"),
    heroGradient: ["#011645", colors.primary.base, colors.primary.dark],
    badges: [
      { label: "PIN", icon: "keypad", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: 10, left: -8 } },
      { label: "KYC", icon: "ribbon", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: 10, right: -8 } },
      { label: "AML", icon: "checkmark-done-circle", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: "52%" as any, left: -16 } },
      { label: "RGPD", icon: "lock-closed", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: "52%" as any, right: -16 } },
      { label: "Biométrie", icon: "finger-print", color: "#0b9f70", borderColor: "#0b9f70", pos: { bottom: 14, left: "40%" as any } },
    ],
  },
  {
    key: "s4",
    titleKey: "ob.s4Title",
    descKey: "ob.s4Desc",
    heroImage: require("../assets/images/onboarding_4.jpg"),
    heroGradient: [colors.primary.base, "#04d46f", colors.accent.dark],
    badges: [
      { label: "5 jours", icon: "repeat", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: 10, right: -8 } },
      { label: "60s", icon: "timer", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: "52%" as any, left: -16 } },
      { label: "Live", icon: "radio", color: "#f2a31e", borderColor: "#f2a31e", pos: { bottom: 16, right: -10 } },
    ],
  },
];

// v6 — Préchargement éclair des images d'onboarding AU MOMENT DE L'IMPORT du module
// (donc dès le tout premier démarrage de l'app). Quand le user arrive sur l'écran,
// les images sont déjà dans le cache disque + mémoire d'expo-image. Plus aucun délai.
try {
  STEPS.forEach((s) => {
    Image.prefetch(s.heroImage, "memory-disk").catch(() => {});
  });
} catch {}

export default function Onboarding() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const [step, setStep] = useState(0);
  const cur = STEPS[step];
  const last = step === STEPS.length - 1;

  // Préchargement éclair (v6 - Lot 1.1) :
  // - prefetch dès le mount + à l'import du module via Image.prefetch (en-dessous du return du composant)
  // - cachePolicy "memory-disk" pour éviter re-DL
  // - transition=0 pour ne pas avoir le fondu de 150 ms qui donnait l'impression de "délai"
  // - placeholder coloré pour ne JAMAIS afficher d'écran blanc dans le rond
  useEffect(() => {
    STEPS.forEach((s) => {
      Image.prefetch(s.heroImage, "memory-disk").catch(() => {});
      try { (RNImage as any).prefetch?.(s.heroImage); } catch {}
    });
  }, []);

  const next = () => (last ? router.replace("/welcome") : setStep((s) => s + 1));

  return (
    <LinearGradient colors={[colors.primary.base, colors.primary.base, "#142247"]} style={styles.bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <View style={styles.topBar}>
          <View style={styles.dots}>
            {STEPS.map((_, i) => (
              <View
                key={i}
                style={[styles.dot, i === step && styles.dotActive, { width: i === step ? 26 : 8 }]}
              />
            ))}
          </View>
          <TouchableOpacity testID="onboarding-skip" onPress={() => router.replace("/welcome")}>
            <TText variant="caption" weight="semiBold" color="rgba(255,255,255,0.7)">
              {t("common.skip")}
            </TText>
          </TouchableOpacity>
        </View>

        <View style={styles.content}>
          {/* Hero circulaire : image plein cadre + anneau vert lumineux (maquette refonte) */}
          <View style={styles.heroWrap}>
            <View style={styles.heroOuterRing} />
            <View style={styles.heroInnerRing} />
            <View style={styles.heroGradient}>
              <Image
                source={cur.heroImage}
                style={styles.heroImage as any}
                contentFit="cover"
                cachePolicy="memory-disk"
                transition={0}
                priority="high"
                recyclingKey={cur.key}
                placeholderContentFit="cover"
                placeholder={{ blurhash: "L9AS}A%M9F-;~qIUM{xu00ay-;j[" }}
              />
            </View>

            {/* Floating badges */}
            {cur.badges.map((b) => (
              <View
                key={b.label}
                style={[
                  styles.badge,
                  b.pos as any,
                  { borderColor: b.borderColor },
                ]}
              >
                <Ionicons name={b.icon} size={19} color={b.color} />
                <TText variant="label" weight="extraBold" style={{ marginLeft: 8, color: b.color, fontSize: 16.5 }}>
                  {b.label}
                </TText>
              </View>
            ))}
          </View>

          <TText variant="title" weight="extraBold" color="white" align="center" style={styles.title}>
            {t(cur.titleKey)}
          </TText>
          <TText variant="body" color="rgba(255,255,255,0.82)" align="center" style={styles.desc}>
            {t(cur.descKey)}
          </TText>
        </View>

        <View style={styles.cta}>
          <View style={[styles.ctaRow, step === 0 && styles.ctaRowCentered]}>
            {step > 0 && (
              <TouchableOpacity
                testID="onboarding-prev"
                onPress={() => setStep((s) => Math.max(0, s - 1))}
                style={styles.prevBtn}
                accessibilityLabel={t("ob.previous")}
              >
                <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
                <TText variant="body" weight="medium" style={styles.prevBtnText}>
                  {t("ob.previous")}
                </TText>
              </TouchableOpacity>
            )}
            <View style={{ backgroundColor: "#0b9f70", borderRadius: 28, height: 56, width: step === 0 ? 248 : undefined, flex: step === 0 ? 0 : 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10, shadowColor: "#02296a", shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}>
              <TouchableOpacity
                testID={`onboarding-next-${step}`}
                onPress={next}
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 20 }}
              >
                {!last && step === 0 && <Ionicons name="arrow-forward" size={22} color="#FFFFFF" />}
                <TText variant="body" weight="semiBold" style={styles.nextBtnText}>
                  {last ? t("ob.openApp") : t("common.next")}
                </TText>
                {!last && step > 0 && <Ionicons name="arrow-forward" size={22} color="#FFFFFF" />}
                {last && <Ionicons name="rocket" size={22} color="#FFFFFF" />}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const HERO_SIZE = Math.min(SCREEN_WIDTH * 0.6, 280);

const makeStyles = (c: typeof colors) => StyleSheet.create({
  bg: { flex: 1 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  dots: { flexDirection: "row", gap: 8 },
  dot: { height: 8, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.3)" },
  dotActive: { backgroundColor: "#04d46f", width: 24 },
  content: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  heroWrap: {
    width: HERO_SIZE, height: HERO_SIZE,
    alignItems: "center", justifyContent: "center",
    position: "relative",
  },
  // Anneau vert lumineux + halo (maquette refonte) — l'image remplit le cercle.
  heroOuterRing: {
    position: "absolute",
    width: HERO_SIZE * 0.92, height: HERO_SIZE * 0.92, borderRadius: HERO_SIZE * 0.46,
    borderWidth: 2, borderColor: "rgba(255,255,255,0.14)",
  },
  heroInnerRing: {
    position: "absolute",
    width: HERO_SIZE * 0.80, height: HERO_SIZE * 0.80, borderRadius: HERO_SIZE * 0.40,
    borderWidth: 2, borderColor: "rgba(255,255,255,0.14)",
  },
  heroGradient: {
    width: HERO_SIZE * 0.68, height: HERO_SIZE * 0.68, borderRadius: HERO_SIZE * 0.34,
    overflow: "hidden",
    alignItems: "center", justifyContent: "center",
    // Conic gradient approximated with radial gradient
    backgroundColor: "#05225a",
    shadowColor: "#0b9f70", shadowOpacity: 0.55, shadowRadius: 28, shadowOffset: { width: 0, height: 0 },
    boxShadow: "0 0 46px rgba(11,159,112,0.45)",
  } as any,
  heroImage: { width: HERO_SIZE * 0.64, height: HERO_SIZE * 0.64, borderRadius: HERO_SIZE * 0.32 },
  badge: {
    position: "absolute",
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 18, paddingVertical: 10,
    borderRadius: radii.full,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  title: { marginTop: spacing.xxl, paddingHorizontal: spacing.md, fontSize: 24, fontWeight: "800" },
  desc: { marginTop: spacing.sm, paddingHorizontal: spacing.md, lineHeight: 24, fontSize: 15, color: "rgba(255,255,255,0.82)" },
  cta: { padding: spacing.lg, paddingBottom: spacing.xl + 8 },
  ctaRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  ctaRowCentered: { justifyContent: "center" },
  prevBtn: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.35)",
    flexDirection: "row",
    gap: 10,
  },
  nextBtn: {
    flex: 1,
    height: 56,
    borderRadius: 28,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#0b9f70",
    flexDirection: "row",
    gap: 10,
    shadowColor: "#02296a",
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  nextBtnText: { color: "#FFFFFF", fontSize: 17.5, fontWeight: "600" },
  prevBtnText: { color: "#FFFFFF", fontSize: 17.5, fontWeight: "500" },
});
