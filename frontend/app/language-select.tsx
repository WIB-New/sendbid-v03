import React, { useState } from "react";
import { View, StyleSheet, TouchableOpacity, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { SendBidLogo } from "../src/components/Logo";
import { spacing, radii } from "../src/theme";
import { t, setLocale, useLocale, SUPPORTED_LOCALES, i18n } from "../src/i18n";

// Palette claire FIXE (maquette refonte) — indépendante du thème système.
const L = {
  bg: "#FFFFFF",
  title: "#0A0E2E",
  sub: "#4A5478",
  note: "#8B95B5",
  rowBg: "#FFFFFF",
  rowBorder: "#DEE5F2",
  rowActiveBg: "#EAFBEF",
  rowActiveBorder: "#04d46f",
  code: "#022a6b",
  radioOff: "#BAC4DA",
  green: "#04d46f",
};

/**
 * Sélection de langue — affichée après le splash au premier lancement
 * (aucun choix mémorisé). La langue du système est pré-cochée quand elle
 * est supportée ; sinon un message l'indique. Le choix est persisté →
 * l'écran ne réapparaît plus.
 */
export default function LanguageSelect() {
  useLocale((st) => st.locale);
  const deviceUnsupported = useLocale((st) => st.deviceUnsupported);
  const router = useRouter();
  const [selected, setSelected] = useState<string>(i18n.locale || "fr");
  const appVariant =
    (Constants.expoConfig?.extra as any)?.appVariant ||
    (process.env.EXPO_PUBLIC_APP_VARIANT as any) ||
    "sendbid";

  const confirm = async () => {
    // finally : même si la persistance échoue, on continue le parcours —
    // l'utilisateur ne doit jamais rester bloqué sur cet écran.
    try {
      await setLocale(selected as any);
    } finally {
      router.replace((appVariant === "paybid" ? "/paybid/login" : "/onboarding") as any);
    }
  };

  return (
    <View style={styles.bg}>
      <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
        <View style={styles.header}>
          <SendBidLogo size={52} />
          <TText variant="title" weight="extraBold" color={L.title} align="center" style={{ marginTop: spacing.lg }}>
            {t("langPick.title")}
          </TText>
          <TText variant="body" color={L.sub} align="center" style={{ marginTop: spacing.sm, paddingHorizontal: spacing.xl }}>
            {t(deviceUnsupported ? "langPick.subtitleUnsupported" : "langPick.subtitle")}
          </TText>
        </View>

        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {SUPPORTED_LOCALES.map((l) => {
            const active = l.code === selected;
            return (
              <TouchableOpacity
                key={l.code}
                testID={`langpick-${l.code}`}
                activeOpacity={0.85}
                onPress={() => setSelected(l.code)}
                style={[styles.langRow, active && styles.langRowActive]}
              >
                <View style={styles.flagChip}>
                  <TText variant="body" style={{ fontSize: 16 }}>{l.flag}</TText>
                </View>
                <TText variant="body" weight="extraBold" color={L.code} style={styles.code}>
                  {l.code.toUpperCase()}
                </TText>
                <TText variant="body" weight={active ? "bold" : "medium"} color={L.title} style={{ flex: 1 }}>
                  {l.label}
                </TText>
                {active ? (
                  <Ionicons name="checkmark-circle" size={22} color={L.green} />
                ) : (
                  <View style={styles.radio} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          <TText variant="caption" color={L.note} align="center" style={{ paddingHorizontal: spacing.xl }}>
            {t("langPick.footerNote")}
          </TText>
          <View style={{ height: spacing.lg }} />
          <Button
            testID="langpick-continue"
            title={t("common.continue")}
            icon="arrow-forward"
            onPress={confirm}
            style={{ backgroundColor: L.green }}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: L.bg },
  header: { alignItems: "center", paddingTop: spacing.xxl, paddingHorizontal: spacing.lg },
  list: { flexGrow: 1, justifyContent: "center", paddingHorizontal: spacing.lg, paddingVertical: spacing.lg, gap: 10 },
  langRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: spacing.lg, paddingVertical: Platform.OS === "web" ? 12 : 14,
    borderRadius: radii.xl,
    backgroundColor: L.rowBg,
    borderWidth: 1.5, borderColor: L.rowBorder,
  },
  langRowActive: {
    backgroundColor: L.rowActiveBg,
    borderColor: L.rowActiveBorder,
  },
  flagChip: {
    width: 30, height: 30, borderRadius: 8,
    backgroundColor: "#F4F7FD",
    alignItems: "center", justifyContent: "center",
    marginRight: 12,
  },
  code: { width: 34 },
  radio: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: L.radioOff,
  },
  footer: { padding: spacing.lg, paddingBottom: spacing.xl },
});
