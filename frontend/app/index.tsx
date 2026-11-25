import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated, Easing, Platform } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { TText } from "../src/components/TText";
import { SendBidLogo } from "../src/components/Logo";
import { colors, spacing } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { useAuth } from "../src/store";
import { t, useLocale } from "../src/i18n";

/**
 * Splash v4.0 — Dark navy gradient + diamond logo + "SENDBID" +
 * slogan italique "Transférez. Simplement." + 3 dots animés + progress bar.
 */
export default function Splash() {
  useLocale((st) => st.locale);
  const i18nSettled = useLocale((st) => st.settled);
  const needsLangPick = useLocale((st) => st.needsLangPick);
  const colors = useThemedColors();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const hydrated = useAuth((s) => s.hydrated);

  // 3 synchronised dots animation
  const d1 = useRef(new Animated.Value(0.3)).current;
  const d2 = useRef(new Animated.Value(0.3)).current;
  const d3 = useRef(new Animated.Value(0.3)).current;
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulse = (v: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(v, { toValue: 1, duration: 400, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.3, duration: 400, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        ])
      );
    pulse(d1, 0).start();
    pulse(d2, 200).start();
    pulse(d3, 400).start();
    Animated.timing(progress, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.ease), useNativeDriver: false }).start();
  }, [d1, d2, d3, progress]);

  useEffect(() => {
    if (!hydrated || !i18nSettled) return;
    const t = setTimeout(() => {
      const isAgent = (user as any)?.role === "agent";
      if (user) {
        router.replace(isAgent ? ("/paybid/(tabs)" as any) : "/(tabs)");
        return;
      }
      // Premier lancement (aucun choix mémorisé) → écran de choix AVANT l'onboarding,
      // langue système pré-cochée si supportée, sinon message "non détectée".
      // ?forceLangPick=1 (web) permet de démontrer l'écran sans changer la langue du device.
      const forcePick =
        Platform.OS === "web" &&
        typeof window !== "undefined" &&
        /[?&]forceLangPick=1/.test(window.location.search);
      router.replace(needsLangPick || forcePick ? ("/language-select" as any) : "/onboarding");
    }, 1700);
    return () => clearTimeout(t);
  }, [hydrated, i18nSettled, needsLangPick, user, router]);

  const progressWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <LinearGradient colors={["#022a6b", "#022a6b", "#022a6b"]} style={styles.bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
      <View style={styles.center}>
        <View style={styles.logoBox}>
          <SendBidLogo size={88} />
        </View>
        <TText variant="display" weight="extraBold" color="white" style={{ marginTop: spacing.xl, letterSpacing: 2 }}>
          SENDBID
        </TText>
        <TText variant="body" color="rgba(255,255,255,0.85)" style={{ marginTop: 6, fontStyle: "italic" }}>
          {t("welcome.slogan")}
        </TText>

        <View style={styles.dotsRow}>
          {[d1, d2, d3].map((v, i) => (
            <Animated.View key={i} style={[styles.dot, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0.3, 1], outputRange: [0.8, 1.15] }) }] }]} />
          ))}
        </View>
      </View>

      <View style={styles.progressWrap}>
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, { width: progressWidth }]} />
        </View>
        <TText variant="label" color="rgba(255,255,255,0.6)" align="center" style={{ marginTop: 6 }}>
          {t("splash.secureInit")}
        </TText>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  logoBox: {
    width: 128, height: 128, borderRadius: 42,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.14)",
  },
  dotsRow: { flexDirection: "row", gap: 10, marginTop: spacing.xxl },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#10B981" },
  progressWrap: { paddingHorizontal: spacing.xxl, paddingBottom: 56 },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.12)", overflow: "hidden" },
  progressFill: { height: 4, backgroundColor: "#10B981", borderRadius: 2 },
});
