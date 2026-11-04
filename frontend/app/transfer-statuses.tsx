import React from "react";
import { View, StyleSheet, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { t, useLocale } from "../src/i18n";
// 13 statuts de transfert — Annexe B du Document Maître v5.0
// Libellés/descriptions traduits via le namespace `statuses` des dictionnaires.
const STATUSES = [
  { id: "DRAFT", icon: "create-outline", color: colors.neutrals.textTertiary, group: "initial" },
  { id: "PENDING_PAYMENT", icon: "time-outline", color: colors.status.pending, group: "initial" },
  { id: "BIDDING", icon: "trending-up-outline", color: colors.primary.base, group: "cash" },
  { id: "AGENT_ASSIGNED", icon: "checkmark-circle-outline", color: colors.accent.base, group: "cash" },
  { id: "PROCESSING_BANK", icon: "business-outline", color: colors.status.info, group: "bank" },
  { id: "PROCESSING_MOMO", icon: "phone-portrait-outline", color: colors.status.info, group: "momo" },
  { id: "READY_FOR_PICKUP", icon: "qr-code-outline", color: colors.accent.base, group: "cash" },
  { id: "VIP_DELIVERY", icon: "rocket-outline", color: colors.accent.dark, group: "vip" },
  { id: "COMPLETED", icon: "checkmark-done-circle", color: colors.status.success, group: "final" },
  { id: "CANCELLED_USER", icon: "close-circle-outline", color: colors.neutrals.textSecondary, group: "final" },
  { id: "EXPIRED", icon: "alarm-outline", color: colors.status.pending, group: "final" },
  { id: "FAILED", icon: "alert-circle-outline", color: colors.status.error, group: "final" },
  { id: "DISPUTED", icon: "warning-outline", color: colors.status.error, group: "final" },
];

const GROUPS = ["initial", "cash", "bank", "momo", "vip", "final"];

export default function TransferStatuses() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  return (
    <Screen title={t("statusesTitle")} back hero scroll={false}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        <View style={styles.intro}>
          <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
          <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
            {t("statusesIntro")}
          </TText>
        </View>

        {GROUPS.map((g) => {
          const items = STATUSES.filter((s) => s.group === g);
          if (items.length === 0) return null;
          return (
            <View key={g} style={{ marginBottom: spacing.lg }}>
              <TText variant="caption" weight="bold" color={colors.neutrals.textSecondary} style={{ marginBottom: 8, marginTop: 4 }}>
                {t(`statusGroups.${g}`).toUpperCase()}
              </TText>
              {items.map((s) => (
                <View key={s.id} style={styles.row}>
                  <View style={[styles.icon, { backgroundColor: s.color + "1A" }]}>
                    <Ionicons name={(s.icon as any)} size={20} color={s.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="bold">{t(`statuses.${s.id}.label`)}</TText>
                    <TText variant="caption" color={colors.neutrals.textTertiary} style={{ marginBottom: 2 }}>{s.id}</TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>{t(`statuses.${s.id}.desc`)}</TText>
                  </View>
                </View>
              ))}
            </View>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: "row", alignItems: "center", padding: spacing.md, backgroundColor: colors.overlays.primarySoft, borderRadius: radii.lg, marginBottom: spacing.lg },
  row: { flexDirection: "row", padding: spacing.md, backgroundColor: colors.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});
