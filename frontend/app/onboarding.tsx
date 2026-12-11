import React, { useState, useEffect } from "react";
import { View, StyleSheet, TouchableOpacity, Image as RNImage, Dimensions } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Path } from "react-native-svg";
import { TText } from "../src/components/TText";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";

// ── Maquette HTML : canvas 576×1280. Toutes les dimensions sont proportionnelles
// à la largeur d'écran (scale = width/576) pour reproduire la maquette fidèlement.
const CONIC_STOPS: [number, string][] = [
  [0, "#05225a"], [40, "#031843"], [62, "#085f47"], [85, "#0a8a58"],
  [110, "#0aa060"], [135, "#04905f"], [150, "#046e58"], [165, "#033255"],
  [180, "#001542"], [270, "#001e54"], [320, "#002059"], [360, "#05225a"],
];

function hexToRgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function lerpColor(a: string, b: string, f: number): string {
  const [r1, g1, b1] = hexToRgb(a), [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(r1 + (r2 - r1) * f), g = Math.round(g1 + (g2 - g1) * f), bl = Math.round(b1 + (b2 - b1) * f);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${bl.toString(16).padStart(2, "0")}`;
}
function conicColorAt(angle: number): string {
  for (let i = 0; i < CONIC_STOPS.length - 1; i++) {
    const [a0, c0] = CONIC_STOPS[i], [a1, c1] = CONIC_STOPS[i + 1];
    if (angle >= a0 && angle <= a1) return lerpColor(c0, c1, (angle - a0) / (a1 - a0));
  }
  return CONIC_STOPS[0][1];
}
function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const rad = (a: number) => (a * Math.PI) / 180;
  const x0 = cx + r * Math.sin(rad(a0)), y0 = cy - r * Math.cos(rad(a0));
  const x1 = cx + r * Math.sin(rad(a1)), y1 = cy - r * Math.cos(rad(a1));
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

// Anneau de la maquette : disque 351px. Le vert n'apparaît que sur le bord extérieur
// (r≈144-176) — l'intérieur reste navy sombre avec des anneaux concentriques en ripple.
function ConicRing({ size }: { size: number }) {
  const k = size / 351;
  const cx = 175.5 * k, cy = 175.5 * k;
  const bandR = 160 * k, bandW = 32 * k;
  const segs = [];
  for (let a = 0; a < 360; a += 5) {
    segs.push(
      <Path
        key={a}
        d={arcPath(cx, cy, bandR, a, a + 6)}
        stroke={conicColorAt(a + 2.5)}
        strokeWidth={bandW}
        fill="none"
      />
    );
  }
  // Anneaux concentriques ripple (visibles sur tout le disque dans la maquette)
  const ripples = [168, 152, 135, 118, 100].map((r) => (
    <Circle key={r} cx={cx} cy={cy} r={r * k} stroke="rgba(65,96,143,0.6)" strokeWidth={1.5 * k} fill="none" />
  ));
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill as any}>
      {/* fond navy du disque */}
      <Circle cx={cx} cy={cy} r={176 * k} fill="#021f4e" />
      {segs}
      {ripples}
    </Svg>
  );
}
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
const STEPS = (): Step[] => [
  {
    key: "s1",
    titleKey: "ob.s1Title",
    descKey: "ob.s1Desc",
    heroImage: require("../assets/images/onboarding_1.jpg"),
    heroGradient: [colors.primary.base, colors.primary.dark, "#04d46f"],
    badges: [
      // Positions exactes mesurées dans la maquette HTML (fractions du cercle 351px)
      { label: "Meilleurs taux", icon: "trending-up", color: "#0b9f70", borderColor: "#0b9f70", pos: { top: "45%" as any, left: "69%" as any } },
      { label: t("objUi.instant"), icon: "flash", color: "#f2a31e", borderColor: "#f2a31e", pos: { top: "88%" as any, left: "-18%" as any } },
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
      { label: t("objUi.bankTransfer"), icon: "business", color: "#0b9f70", borderColor: "#0b9f70", pos: { bottom: 12, left: "38%" as any } },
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
      { label: t("objUi.biometry"), icon: "finger-print", color: "#0b9f70", borderColor: "#0b9f70", pos: { bottom: 14, left: "40%" as any } },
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
  STEPS().forEach((s) => {
    Image.prefetch(s.heroImage, "memory-disk").catch(() => {});
  });
} catch {}

export default function Onboarding() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const [step, setStep] = useState(0);
  const cur = STEPS()[step];
  const last = step === STEPS().length - 1;

  // Préchargement éclair (v6 - Lot 1.1) :
  // - prefetch dès le mount + à l'import du module via Image.prefetch (en-dessous du return du composant)
  // - cachePolicy "memory-disk" pour éviter re-DL
  // - transition=0 pour ne pas avoir le fondu de 150 ms qui donnait l'impression de "délai"
  // - placeholder coloré pour ne JAMAIS afficher d'écran blanc dans le rond
  useEffect(() => {
    STEPS().forEach((s) => {
      Image.prefetch(s.heroImage, "memory-disk").catch(() => {});
      try { (RNImage as any).prefetch?.(s.heroImage); } catch {}
    });
  }, []);

  const next = () => (last ? router.replace("/welcome") : setStep((s) => s + 1));

  return (
    <LinearGradient colors={["#02296a", "#02296a", "#0d2656"]} style={styles.bg} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <View style={styles.topBar}>
          <View style={styles.dots}>
            {STEPS().map((_, i) => (
              <View
                key={i}
                style={[styles.dot, i === step && styles.dotActive]}
              />
            ))}
          </View>
          <TouchableOpacity testID="onboarding-skip" onPress={() => router.replace("/welcome")}>
            <TText variant="caption" weight="medium" color="rgba(255,255,255,0.62)" style={{ fontSize: 19 * SCALE }}>
              {t("common.skip")}
            </TText>
          </TouchableOpacity>
        </View>

        <View style={styles.content}>
          {/* Hero : anneau conique maquette (SVG) + image centrée réduite + badges flottants */}
          <View style={styles.heroWrap}>
            <ConicRing size={HERO_SIZE} />
            <View style={styles.heroImageClip}>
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
                  { borderColor: b.borderColor, borderWidth: 3 * SCALE, paddingHorizontal: 18 * SCALE, paddingVertical: 8 * SCALE },
                ]}
              >
                <Ionicons name={b.icon} size={19 * SCALE} color={b.color} />
                <TText variant="label" weight="semiBold" numberOfLines={1} style={{ marginLeft: 8 * SCALE, color: b.color, fontSize: 16.5 * SCALE, flexShrink: 0 }}>
                  {b.label}
                </TText>
              </View>
            ))}
          </View>

          <TText variant="title" weight="semiBold" color="white" align="center" style={styles.title}>
            {t(cur.titleKey)}
          </TText>
          <TText variant="body" color="rgba(255,255,255,0.8)" align="center" style={styles.desc}>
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
                <TText variant="body" weight="medium" numberOfLines={1} style={styles.prevBtnText}>
                  {t("ob.previous")}
                </TText>
              </TouchableOpacity>
            )}
            <View style={{ backgroundColor: "#0b9f70", borderRadius: 28, height: 56, width: step === 0 ? Math.max(248 * SCALE, 200) : HALF_BTN_W, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 10 * SCALE, shadowColor: "#02296a", shadowOpacity: 0.18, shadowRadius: 16 * SCALE, shadowOffset: { width: 0, height: 6 * SCALE }, elevation: 4 }}>
              <TouchableOpacity
                testID={`onboarding-next-${step}`}
                onPress={next}
                style={{ flex: 1, height: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 * SCALE, paddingHorizontal: 20 * SCALE }}
              >
                {!last && step === 0 && <Ionicons name="arrow-forward" size={22 * SCALE} color="#FFFFFF" />}
                <TText variant="body" weight="semiBold" numberOfLines={1} adjustsFontSizeToFit style={styles.nextBtnText}>
                  {last ? t("ob.openApp") : t("common.next")}
                </TText>
                {!last && step > 0 && <Ionicons name="arrow-forward" size={22 * SCALE} color="#FFFFFF" />}
                {last && <Ionicons name="rocket" size={22 * SCALE} color="#FFFFFF" />}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const { width: SCREEN_WIDTH } = Dimensions.get("window");
// Maquette HTML : canvas 576px de large — tout est proportionnel (SCALE).
const SCALE = Math.min(SCREEN_WIDTH, 480) / 576;
// Cercle : 351/576 = 61% de la largeur (identique à la maquette).
const HERO_SIZE = Math.min(SCREEN_WIDTH * (351 / 576), 320);
// Image : 220/351 du cercle.
const HERO_IMG = HERO_SIZE * (220 / 351);
// Largeur EXACTE des boutons onboarding en pixels — le flex RN garde une base
// au contenu malgre flexBasis: 0 sur certains devices (boutons inegaux).
// Row = ecran - padding cta (2 x spacing.lg=12) - gap (10).
const HALF_BTN_W = (SCREEN_WIDTH - 24 - 10) / 2;

const makeStyles = (c: typeof colors) => StyleSheet.create({
  bg: { flex: 1 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 19 * SCALE, paddingTop: spacing.md },
  dots: { flexDirection: "row", gap: 10 * SCALE, alignItems: "center" },
  dot: { width: 12 * SCALE, height: 12 * SCALE, borderRadius: 6 * SCALE, backgroundColor: "#41608f" },
  dotActive: { width: 42 * SCALE, height: 12 * SCALE, borderRadius: 6 * SCALE, backgroundColor: "#0b9f70" },
  content: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl },
  heroWrap: {
    width: HERO_SIZE, height: HERO_SIZE,
    alignItems: "center", justifyContent: "center",
    position: "relative",
  },
  heroImageClip: {
    width: HERO_IMG, height: HERO_IMG, borderRadius: HERO_IMG / 2,
    overflow: "hidden",
    alignItems: "center", justifyContent: "center",
  },
  heroImage: { width: HERO_IMG, height: HERO_IMG },
  badge: {
    position: "absolute",
    flexDirection: "row", alignItems: "center",
    borderRadius: radii.full,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000", shadowOpacity: 0.28, shadowRadius: 16 * SCALE, shadowOffset: { width: 0, height: 6 * SCALE },
    elevation: 6,
  },
  // Titre serif Playfair Display 700, 32px dans la maquette (×SCALE)
  title: {
    marginTop: 40 * SCALE,
    paddingHorizontal: spacing.md,
    fontSize: 32 * SCALE,
  },
  // Description : 20px, line-height 34px, rgba(255,255,255,0.8) (×SCALE)
  desc: {
    marginTop: 12 * SCALE,
    paddingHorizontal: spacing.md,
    lineHeight: 34 * SCALE,
    fontSize: 20 * SCALE,
    color: "rgba(255,255,255,0.8)",
    fontFamily: "Montserrat_400Regular",
  },
  cta: { padding: spacing.lg, paddingBottom: spacing.xxxl + spacing.lg },
  ctaRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  ctaRowCentered: { justifyContent: "center" },
  prevBtn: {
    width: HALF_BTN_W,
    height: 56,
    borderRadius: 28,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.35)",
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 8,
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
  nextBtnText: { color: "#FFFFFF", fontSize: 17.5 * SCALE, fontWeight: "600" },
  prevBtnText: { color: "#FFFFFF", fontSize: 17.5 * SCALE, fontWeight: "500" },
});
