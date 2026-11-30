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
  labelKey: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  pos: { top?: number; left?: number; right?: number; bottom?: number };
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
    heroImage: "https://images.pexels.com/photos/6631421/pexels-photo-6631421.jpeg",
    heroGradient: [colors.primary.base, colors.primary.dark, "#04d46f"],
    badges: [
      { labelKey: "ob.b250", icon: "planet", color: "#04d46f", pos: { top: 6, right: -6 } },
      { labelKey: "ob.bInstant", icon: "flash", color: colors.status.pending, pos: { bottom: 18, left: -10 } },
      { labelKey: "ob.bRates", icon: "trending-up", color: colors.accent.dark, pos: { top: "46%" as any, right: -16 } },
    ],
  },
  {
    key: "s2",
    titleKey: "ob.s2Title",
    descKey: "ob.s2Desc",
    heroImage: "https://images.pexels.com/photos/545065/pexels-photo-545065.jpeg",
    heroGradient: [colors.accent.dark, "#04d46f", colors.primary.base],
    badges: [
      { labelKey: "ob.bCash", icon: "cash", color: "#04d46f", pos: { top: 10, left: -8 } },
      { labelKey: "ob.bMomo", icon: "phone-portrait", color: "#F97316", pos: { top: "40%" as any, right: -14 } },
      { labelKey: "ob.bWire", icon: "business", color: colors.primary.base, pos: { bottom: 10, left: "40%" as any } },
    ],
  },
  {
    key: "s3",
    titleKey: "ob.s3Title",
    descKey: "ob.s3Desc",
    heroImage: "https://images.unsplash.com/photo-1660732106134-f3009a1e90ea",
    heroGradient: ["#011645", colors.primary.base, colors.primary.dark],
    badges: [
      { labelKey: "ob.bPin", icon: "keypad", color: "#04d46f", pos: { top: 8, left: -6 } },
      { labelKey: "ob.bKyc", icon: "ribbon", color: colors.primary.base, pos: { top: 8, right: -6 } },
      { labelKey: "ob.bAml", icon: "checkmark-done-circle", color: colors.status.pending, pos: { top: "50%" as any, left: -14 } },
      { labelKey: "ob.bRgpd", icon: "lock-closed", color: colors.accent.dark, pos: { top: "50%" as any, right: -14 } },
      { labelKey: "ob.bBio", icon: "finger-print", color: "#EC4899", pos: { bottom: 12, left: "42%" as any } },
    ],
  },
  {
    key: "s4",
    titleKey: "ob.s4Title",
    descKey: "ob.s4Desc",
    heroImage: "https://images.pexels.com/photos/12960362/pexels-photo-12960362.jpeg",
    heroGradient: [colors.primary.base, "#04d46f", colors.accent.dark],
    badges: [
      { labelKey: "ob.bRounds", icon: "repeat", color: "#04d46f", pos: { top: 8, right: -6 } },
      { labelKey: "ob.b60", icon: "timer", color: colors.status.pending, pos: { top: "50%" as any, left: -14 } },
      { labelKey: "ob.bLive", icon: "radio", color: colors.status.error, pos: { bottom: 14, right: -8 } },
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
            <View style={styles.halo} />
            <View style={styles.heroRing}>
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
                key={b.labelKey}
                style={[styles.badge, { ...b.pos }]}
              >
                <Ionicons name={b.icon} size={12} color={b.color} />
                <TText variant="label" weight="extraBold" style={{ marginLeft: 4, color: b.color }}>
                  {t(b.labelKey)}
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
          <View style={styles.ctaRow}>
            {step > 0 && (
              <TouchableOpacity
                testID="onboarding-prev"
                onPress={() => setStep((s) => Math.max(0, s - 1))}
                style={styles.prevBtn}
                accessibilityLabel={t("ob.previous")}
              >
                <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID={`onboarding-next-${step}`}
              onPress={next}
              style={styles.nextBtn}
            >
              <TText variant="body" weight="bold" style={styles.nextBtnText}>
                {last ? t("ob.openApp") : t("common.next")}
              </TText>
              <Ionicons name={last ? "rocket" : "arrow-forward"} size={22} color="#FFFFFF" />
            </TouchableOpacity>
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
  halo: {
    position: "absolute",
    width: HERO_SIZE * 0.96, height: HERO_SIZE * 0.96, borderRadius: HERO_SIZE * 0.48,
    backgroundColor: "rgba(4,212,111,0.16)",
  },
  heroRing: {
    width: HERO_SIZE * 0.84, height: HERO_SIZE * 0.84, borderRadius: HERO_SIZE * 0.42,
    borderWidth: 4, borderColor: "#04d46f",
    alignItems: "center", justifyContent: "center",
    overflow: "hidden",
    // Glow vert (iOS natif + web via boxShadow)
    shadowColor: "#04d46f", shadowOpacity: 0.55, shadowRadius: 28, shadowOffset: { width: 0, height: 0 },
    boxShadow: "0 0 46px rgba(4,212,111,0.45)",
  } as any,
  heroImage: { width: HERO_SIZE * 0.79, height: HERO_SIZE * 0.79, borderRadius: HERO_SIZE * 0.395 },
  badge: {
    position: "absolute",
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: radii.full,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  title: { marginTop: spacing.xxl, paddingHorizontal: spacing.md, fontSize: 24, fontWeight: "800" },
  desc: { marginTop: spacing.sm, paddingHorizontal: spacing.md, lineHeight: 24, fontSize: 15, color: "rgba(255,255,255,0.82)" },
  cta: { padding: spacing.lg, paddingBottom: spacing.xl + 8 },
  ctaRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  prevBtn: {
    width: 60, height: 60, borderRadius: radii.xl,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.3)",
  },
  nextBtn: {
    flex: 1,
    height: 60,
    borderRadius: radii.xl,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#04d46f",
    flexDirection: "row",
    gap: 8,
  },
  nextBtnText: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
});
