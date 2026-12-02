import React, { useEffect, useState } from "react";
import { View, ScrollView, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SendBidLogo } from "../../src/components/Logo";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import WebShell from "../../src/components/WebShell";
import { useThemedPaybidColors } from "../../src/themeContext";
import { t, useLocale } from "../../src/i18n";
import { spacing, radii } from "../../src/theme";

const SEEN_KEY = "pb_onboarding_seen_v1";
const SLIDES = [
  { icon: "briefcase-outline", title: "paybidOnboarding.roleTitle", description: "paybidOnboarding.roleDescription" },
  { icon: "cash-outline", title: "paybidOnboarding.cashTitle", description: "paybidOnboarding.cashDescription" },
  { icon: "shield-checkmark-outline", title: "paybidOnboarding.securityTitle", description: "paybidOnboarding.securityDescription" },
] as const;

export default function PaybidOnboarding() {
  useLocale((s) => s.locale);
  const c = useThemedPaybidColors();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(SEEN_KEY).then((seen) => {
      if (!active) return;
      if (seen) router.replace("/paybid/login" as any);
      else setReady(true);
    }).catch(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [router]);
  const finish = async (signup: boolean) => {
    try { await AsyncStorage.setItem(SEEN_KEY, "1"); } catch {}
    router.replace(signup ? "/paybid/signup" : "/paybid/login");
  };
  const slide = SLIDES[step];
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.neutrals.background }} />;
  return (
    <WebShell background={c.neutrals.background} maxWidth={520}>
      <LinearGradient colors={c.gradients.hero} style={{ flex: 1 }}>
        <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <SendBidLogo size={48} brand="paybid" />
              <TouchableOpacity onPress={() => finish(false)} accessibilityRole="button" style={{ padding: 12 }}>
                <TText color="white">{t("common.skip")}</TText>
              </TouchableOpacity>
            </View>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: spacing.xxxl }}>
              <TText variant="subtitle" weight="extraBold" color="white">PAYBID</TText>
              <View style={{ width: 144, height: 144, borderRadius: 72, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center", marginVertical: spacing.xxl }}>
                <Ionicons name={slide.icon} size={72} color="#FFA500" />
              </View>
              <TText variant="title" weight="extraBold" color="white" align="center">{t(slide.title)}</TText>
              <TText color="rgba(255,255,255,0.85)" align="center" style={{ marginTop: spacing.lg }}>{t(slide.description)}</TText>
              <View style={{ flexDirection: "row", gap: 8, marginTop: spacing.xxl }}>
                {SLIDES.map((item, index) => <View key={item.title} style={{ height: 8, width: index === step ? 28 : 8, borderRadius: radii.full, backgroundColor: index === step ? "#FFA500" : "rgba(255,255,255,0.3)" }} />)}
              </View>
            </View>
            </ScrollView>
          <View style={{ gap: spacing.lg, paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.xxxl + spacing.lg }}>
              <Button title={step === SLIDES.length - 1 ? t("paybidOnboarding.createAccount") : t("common.next")} onPress={() => step === SLIDES.length - 1 ? finish(true) : setStep(step + 1)} style={{ backgroundColor: c.primary.base }} />
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xxl, paddingVertical: spacing.sm }}>
                {step > 0 ? (
                  <TouchableOpacity onPress={() => setStep(step - 1)} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ paddingVertical: 8, paddingHorizontal: 12 }}>
                    <TText weight="semiBold" color="rgba(255,255,255,0.85)">{t("common.back")}</TText>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={() => finish(false)} accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ paddingVertical: 8, paddingHorizontal: 12 }}>
                  <TText weight="semiBold" color="rgba(255,255,255,0.85)" style={{ textDecorationLine: "underline" }}>{t("paybidOnboarding.login")}</TText>
                </TouchableOpacity>
              </View>
          </View>
        </SafeAreaView>
      </LinearGradient>
    </WebShell>
  );
}
