import React, { useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";

/**
 * Contenus des documents légaux déplacés dans le namespace `legal`
 * des dictionnaires i18n (src/i18n/*.ts). Chaque doc expose :
 *   - `legal.<key>.title` — titre affiché dans la liste
 *   - `legal.<key>.b1..bN` — lignes alternées titre d'article / paragraphe
 * DOC_LINES garde le nombre de lignes par doc (titres + paragraphes).
 */
const DOC_LINES: Record<string, number> = {
  guide: 20,
  cgu: 22,
  privacy: 20,
  mentions: 16,
  refund: 18,
  aml: 20,
};

const LIST = [
  { key: "guide", icon: "book-outline", color: "#3B82F6" },
  { key: "cgu", icon: "document-text-outline", color: "#6B7280" },
  { key: "privacy", icon: "lock-closed-outline", color: "#8B5CF6" },
  { key: "mentions", icon: "newspaper-outline", color: "#6B7280" },
  { key: "refund", icon: "cash-outline", color: "#10B981" },
  { key: "aml", icon: "shield-checkmark", color: "#EF4444" },
];

export default function Legal() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const params = useLocalSearchParams<{ doc?: string }>();
  const [openKey, setOpenKey] = useState<string | null>(params.doc || null);

  return (
    <Screen title={t("ops.legalDocs")} back hero>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
        {t("legal.subtitle")}
      </TText>

      {LIST.map((d) => {
        const n = DOC_LINES[d.key] || 0;
        const doc = {
          title: t(`legal.${d.key}.title`),
          body: Array.from({ length: n }, (_, i) => t(`legal.${d.key}.b${i + 1}`)),
        };
        const isOpen = openKey === d.key;
        return (
          <View key={d.key} style={styles.row}>
            <TouchableOpacity testID={`legal-${d.key}`} style={styles.rowHead} onPress={() => setOpenKey(isOpen ? null : d.key)}>
              <View style={[styles.icon, { backgroundColor: d.color + "1A" }]}>
                <Ionicons name={d.icon as any} size={20} color={d.color} />
              </View>
              <TText variant="body" weight="semiBold" style={{ flex: 1, marginLeft: 12 }}>{doc.title}</TText>
              <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.neutrals.textTertiary} />
            </TouchableOpacity>
            {isOpen ? (
              <ScrollView style={styles.rowBody} nestedScrollEnabled>
                {doc.body.map((line, i) => (
                  <TText
                    key={i}
                    variant={i % 2 === 0 ? "caption" : "body"}
                    weight={i % 2 === 0 ? "extraBold" : undefined}
                    color={i % 2 === 0 ? colors.neutrals.textPrimary : colors.neutrals.textSecondary}
                    style={{ marginBottom: i % 2 === 0 ? 4 : 12, lineHeight: 20 }}
                  >
                    {line}
                  </TText>
                ))}
              </ScrollView>
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  row: {
    backgroundColor: colors.neutrals.surface,
    borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.neutrals.border,
    marginBottom: 8, overflow: "hidden",
  },
  rowHead: { flexDirection: "row", alignItems: "center", padding: 14 },
  icon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  rowBody: { paddingHorizontal: 14, paddingBottom: 14, maxHeight: 240 },
})));
