import React, { useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, Linking, TextInput } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../src/components/TText";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";
// Support / FAQ v4.0 — "40 Support FAQ" : 3 quick buttons + filters + accordion + search
const FAQ = [
  { cat: "transfers", qKey: "faq.q1", aKey: "faq.a1" },
  { cat: "transfers", qKey: "faq.q2", aKey: "faq.a2" },
  { cat: "transfers", qKey: "faq.q3", aKey: "faq.a3" },
  { cat: "payment", qKey: "faq.q4", aKey: "faq.a4" },
  { cat: "payment", qKey: "faq.q5", aKey: "faq.a5" },
  { cat: "account", qKey: "faq.q6", aKey: "faq.a6" },
  { cat: "account", qKey: "faq.q7", aKey: "faq.a7" },
];
const CATS = ["all", "transfers", "payment", "account"];

export default function Support() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const [cat, setCat] = useState("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  const filtered = FAQ.filter((f) => (cat === "all" || f.cat === cat) && (!query || t(f.qKey).toLowerCase().includes(query.toLowerCase())));

  return (
    <View style={{ flex: 1, backgroundColor: "#022a6b" }}>
      <LinearGradient colors={["#022a6b", "#022a6b"]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">{t("hubs.helpTitle")}</TText>
            <TouchableOpacity onPress={() => router.push("/contact" as any)} style={styles.iconBtn}>
              <Ionicons name="headset" size={18} color="white" />
            </TouchableOpacity>
          </View>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color="rgba(255,255,255,0.6)" />
            <TextInput
              placeholder={t("support.search")}
              placeholderTextColor="rgba(255,255,255,0.5)"
              value={query} onChangeText={setQuery}
              style={styles.searchInput}
            />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.card} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 4 }}>
          {CATS.map((c) => (
            <TouchableOpacity key={c} testID={`cat-${c}`} onPress={() => setCat(c)} style={[styles.chip, cat === c && styles.chipActive]}>
              <TText variant="caption" weight="extraBold" color={cat === c ? "white" : colors.neutrals.textPrimary}>{t(`supportCats.${c}`)}</TText>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.faqBox}>
          {filtered.map((f, i) => (
            <TouchableOpacity key={i} testID={`faq-${i}`} onPress={() => setOpen(open === i ? null : i)} style={[styles.faqRow, i < filtered.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }]}>
              <View style={{ flex: 1 }}>
                <TText variant="body" weight="extraBold">{t(f.qKey)}</TText>
                {open === i ? (<TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 6, lineHeight: 18 }}>{t(f.aKey)}</TText>) : null}
              </View>
              <Ionicons name={open === i ? "chevron-up" : "chevron-down"} size={18} color={colors.neutrals.textTertiary} />
            </TouchableOpacity>
          ))}
          {filtered.length === 0 ? (
            <View style={{ padding: spacing.lg, alignItems: "center" }}>
              <Ionicons name="help-circle-outline" size={28} color={colors.neutrals.textTertiary} />
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 6 }}>{t("support.noResults")}</TText>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function QuickBtn({ color, icon, label, onPress }: any) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity onPress={onPress} style={[styles.quickBtn, { backgroundColor: color }]}>
      <Ionicons name={icon} size={22} color="white" />
      <TText variant="label" weight="extraBold" color="white" style={{ marginTop: 4 }}>{label}</TText>
    </TouchableOpacity>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  searchBox: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.1)", borderRadius: radii.full, paddingHorizontal: 14, paddingVertical: 10, marginTop: spacing.md, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  searchInput: { flex: 1, color: "white", marginLeft: 8, fontSize: 14, outlineStyle: "none" } as any,
  quickRow: { flexDirection: "row", gap: 10, marginTop: spacing.md },
  quickBtn: { flex: 1, padding: 14, borderRadius: radii.xl, alignItems: "center" },
  card: { flex: 1, backgroundColor: c.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, marginRight: 8 },
  chipActive: { backgroundColor: c.primary.base, borderColor: c.primary.base },
  faqBox: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: spacing.md },
  faqRow: { flexDirection: "row", alignItems: "flex-start", padding: spacing.md },
});
