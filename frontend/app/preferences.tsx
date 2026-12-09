import React, { useState, useEffect } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View, StyleSheet, TouchableOpacity, Modal, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { useLocale, setLocale, t } from "../src/i18n";
import { showToast } from "../src/toastBus";
import { useAuth } from "../src/store";
import { api } from "../src/api";
import { colors, spacing, radii } from "../src/theme";
import { useThemeTokens, ThemeMode } from "../src/themeContext";
import { SUPPORTED_CURRENCIES } from "../src/utils/money";

const LANGUAGES = [
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "en", label: "English", flag: "🇬🇧" },
  { code: "es", label: "Español", flag: "🇪🇸" },
  { code: "ar", label: "العربية", flag: "🇸🇦" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
  { code: "it", label: "Italiano", flag: "🇮🇹" },
  { code: "pt", label: "Português", flag: "🇵🇹" },
];
const THEMES = () => [
  { key: "light", label: t("objUi.themeLight"), icon: "sunny-outline" as const },
  { key: "dark", label: t("objUi.themeDark"), icon: "moon-outline" as const },
  { key: "system", label: t("objUi.themeSystem"), icon: "phone-portrait-outline" as const },
];
// Liste complète des devises supportées — source unique dans money.ts
const CURRENCIES = SUPPORTED_CURRENCIES;

export default function PreferencesScreen() {
  const insets = useSafeAreaInsets();
  // Selector pattern Zustand — récupère uniquement le string locale (pas l'objet entier),
  // garantissant un re-render à chaque changement effectif de la langue.
  const locale = useLocale((s) => s.locale);
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const refreshMe = useAuth((s) => s.refreshMe);
  const themeCtx = useThemeTokens();
  const colors = themeCtx.tokens;
  const styles = makeStyles(themeCtx.tokens);
  const [theme, setTheme] = useState<string>(themeCtx.mode);
  const [secondary, setSecondary] = useState<string>(((user as any)?.secondary_currency as string) || "GBP");
  // Resynchronise si le profil change (autre appareil, refreshMe).
  useEffect(() => { setSecondary(((user as any)?.secondary_currency as string) || "GBP"); }, [(user as any)?.secondary_currency]);
  const [openLang, setOpenLang] = useState(false);
  const [openTheme, setOpenTheme] = useState(false);
  const [openCur, setOpenCur] = useState(false);
  // Devise principale = devise RÉELLE du portefeuille (non modifiable) —
  // jamais une préférence. Si le wallet n'est pas encore chargé, on retombe
  // sur la devise déclarée par l'utilisateur, sans afficher un faux "EUR".
  const primary = ((wallet as any)?.currency || (user as any)?.wallet_currency || "") as string;

  const saveTheme = async (k: string) => {
    setTheme(k);
    setOpenTheme(false);
    // Application IMMÉDIATE via le context (AsyncStorage + sync backend)
    await themeCtx.setMode(k as ThemeMode);
    try { refreshMe(); } catch {}
    const label = THEMES().find((x) => x.key === k)?.label || k;
    showToast(t("settings.toast.theme", { label }), "success");
  };
  const saveCurrency = async (c: string) => { setSecondary(c); try { await api.put("/auth/me", { secondary_currency: c }); refreshMe(); showToast(t("settings.toast.currency", { code: c }), "success"); } catch {} };
  const saveLang = async (l: string) => { setLocale(l as any); setOpenLang(false); try { await api.put("/auth/me", { language: l }); refreshMe(); const label = LANGUAGES.find((x) => x.code === l)?.label || l.toUpperCase(); showToast(t("settings.toast.language", { label }), "success"); } catch {} };

  const currentLang = LANGUAGES.find((l) => l.code === locale) || LANGUAGES[0];
  const currentTheme = THEMES().find((t) => t.key === theme) || THEMES()[2];

  return (
    <Screen title={t("ops.preferences")} back hero>
      <View style={styles.card}>
        {/* LANGUE — menu déroulant */}
        <TouchableOpacity testID="pref-lang-trigger" style={[styles.dropdownRow, styles.rowBorder]} onPress={() => setOpenLang(true)}>
          <View style={[styles.icon, { backgroundColor: colors.accent.base + "1A" }]}>
            <Ionicons name="language-outline" size={20} color={colors.accent.base} />
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <TText variant="body" weight="semiBold">{t("objUi.language")}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary}>{currentLang.flag} {currentLang.label}</TText>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
        </TouchableOpacity>

        {/* THÈME — menu déroulant */}
        <TouchableOpacity testID="pref-theme-trigger" style={[styles.dropdownRow, styles.rowBorder]} onPress={() => setOpenTheme(true)}>
          <View style={[styles.icon, { backgroundColor: colors.neutrals.textSecondary + "1A" }]}>
            <Ionicons name="contrast-outline" size={20} color={colors.neutrals.textSecondary} />
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <TText variant="body" weight="semiBold">{t("ops.theme")}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary}>{currentTheme.label}</TText>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
        </TouchableOpacity>

        {/* DEVISES */}
        <View style={[styles.row, styles.rowBorder]}>
          <View style={[styles.icon, { backgroundColor: colors.accent.base + "1A" }]}>
            <Ionicons name="star" size={20} color={colors.accent.base} />
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <TText variant="body" weight="semiBold">{t("objUi.mainCurrency")}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary}>{t("objUi.nativeCurrencyNote")}</TText>
          </View>
          <View style={styles.activePill}>
            <TText variant="label" weight="extraBold" color="white">{primary || "—"}</TText>
          </View>
        </View>        <TouchableOpacity testID="pref-cur-trigger" style={styles.dropdownRow} onPress={() => setOpenCur(true)}>
          <View style={[styles.icon, { backgroundColor: colors.status.pending + "1A" }]}>
            <Ionicons name="add-circle-outline" size={20} color={colors.status.pending} />
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <TText variant="body" weight="semiBold">{t("objUi.secondaryCurrency")}</TText>
            <TText variant="label" color={colors.neutrals.textSecondary}>{t("ops.secondPlan")}</TText>
          </View>
          <View style={styles.activePill}>
            <TText variant="label" weight="extraBold" color="white">{secondary}</TText>
          </View>
          <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} style={{ marginLeft: 6 }} />
        </TouchableOpacity>
      </View>

      {/* Modal sélection DEVISE SECONDAIRE */}
      <Modal visible={openCur} transparent animationType="slide" onRequestClose={() => setOpenCur(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setOpenCur(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("objUi.secondaryCurrency")}</TText>
            <ScrollView style={{ maxHeight: 400 }}>
              {CURRENCIES.filter((c) => c !== primary).map((c) => (
                <TouchableOpacity key={c} testID={`pref-cur-${c}`} onPress={() => { saveCurrency(c); setOpenCur(false); }} style={styles.optRow}>
                  <Ionicons name="cash-outline" size={20} color={colors.primary.base} style={{ marginRight: 12 }} />
                  <TText variant="body" weight={secondary === c ? "extraBold" : "semiBold"} style={{ flex: 1 }}>{c}</TText>
                  {secondary === c ? <Ionicons name="checkmark-circle" size={22} color={colors.accent.base} /> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal sélection LANGUE */}
      <Modal visible={openLang} transparent animationType="slide" onRequestClose={() => setOpenLang(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setOpenLang(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("objUi.language")}</TText>
            <ScrollView>
              {LANGUAGES.map((l) => (
                <TouchableOpacity key={l.code} testID={`pref-lang-${l.code}`} onPress={() => saveLang(l.code)} style={styles.optRow}>
                  <TText style={{ fontSize: 22, marginRight: 12 }}>{l.flag}</TText>
                  <TText variant="body" weight={locale === l.code ? "extraBold" : "semiBold"} style={{ flex: 1 }}>{l.label}</TText>
                  {locale === l.code ? <Ionicons name="checkmark-circle" size={22} color={colors.accent.base} /> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal sélection THÈME */}
      <Modal visible={openTheme} transparent animationType="slide" onRequestClose={() => setOpenTheme(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setOpenTheme(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("ops.theme")}</TText>
            <ScrollView>
              {THEMES().map((t) => (
                <TouchableOpacity key={t.key} testID={`pref-theme-${t.key}`} onPress={() => saveTheme(t.key)} style={styles.optRow}>
                  <View style={[styles.icon, { backgroundColor: colors.neutrals.textSecondary + "1A" }]}>
                    <Ionicons name={t.icon} size={20} color={colors.neutrals.textSecondary} />
                  </View>
                  <TText variant="body" weight={theme === t.key ? "extraBold" : "semiBold"} style={{ flex: 1, marginLeft: 14 }}>{t.label}</TText>
                  {theme === t.key ? <Ionicons name="checkmark-circle" size={22} color={colors.accent.base} /> : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  card: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: 14 },
  dropdownRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: 16 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  activePill: { backgroundColor: c.accent.base, paddingHorizontal: 12, paddingVertical: 5, borderRadius: radii.full },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1, borderColor: c.neutrals.border, backgroundColor: c.neutrals.surface },
  chipActive: { backgroundColor: c.accent.base, borderColor: c.accent.base },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl, maxHeight: "70%" },
  optRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
