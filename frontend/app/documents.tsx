import React from "react";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Card } from "../src/components/Card";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
const DOCS = [
  { nameKey: "docs.terms", icon: "document-text-outline" },
  { nameKey: "docs.privacy", icon: "shield-checkmark-outline" },
  { nameKey: "docs.legal", icon: "library-outline" },
  { nameKey: "docs.refund", icon: "return-down-back-outline" },
  { nameKey: "docs.aml", icon: "lock-closed-outline" },
];

export default function Documents() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  return (
    <Screen title={t("docs.title")} back>
      <Card>
        <TText variant="caption" color={colors.neutrals.textSecondary}>
          {t("docs.intro")}
        </TText>
      </Card>
      <View style={{ marginTop: spacing.md }}>
        {DOCS.map((d) => (
          <TouchableOpacity key={d.nameKey} style={styles.row}>
            <View style={styles.icon}><Ionicons name={d.icon as any} size={20} color={colors.primary.base} /></View>
            <TText weight="semiBold" style={{ flex: 1, marginLeft: 12 }}>{t(d.nameKey)}</TText>
            <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
          </TouchableOpacity>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: colors.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
});
