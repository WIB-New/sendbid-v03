import React from "react";
import { View, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { localeTag } from "../src/i18n";

const TYPE_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  info: "information-circle-outline",
  success: "checkmark-circle-outline",
  warning: "alert-circle-outline",
  error: "close-circle-outline",
};
const TYPE_COLOR: Record<string, string> = {
  info: "#3B82F6", success: "#10B981", warning: "#F59E0B", error: "#EF4444",
};

// Page détail d'une notification — remplace l'ancienne bottom-sheet : le
// contenu s'affiche sur un écran dédié (navigation native, header, retour).
export default function NotificationDetail() {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const params = useLocalSearchParams<{ n?: string }>();

  let item: any = null;
  try { item = params.n ? JSON.parse(String(params.n)) : null; } catch { item = null; }

  if (!item) {
    return (
      <Screen title="Notification" back>
        <View style={{ alignItems: "center", paddingVertical: spacing.xxxl }}>
          <Ionicons name="alert-circle-outline" size={40} color={colors.neutrals.textTertiary} />
          <TText color={colors.neutrals.textSecondary} style={{ marginTop: 8 }}>Notification introuvable.</TText>
        </View>
      </Screen>
    );
  }

  const tint = TYPE_COLOR[item.type] || colors.primary.base;
  const icon = TYPE_ICON[item.type] || "information-circle-outline";
  // data peut être une string (legacy : transfer_id passé en brut — énumérer
  // ses caractères produisait une ligne par lettre dans DÉTAILS). On le
  // reconvertit en transfer_id pour garder le bouton « Ouvrir » fonctionnel.
  const rawData = item.data;
  const data = rawData && typeof rawData === "object" && !Array.isArray(rawData)
    ? rawData
    : typeof rawData === "string" && rawData.trim()
      ? { transfer_id: rawData.trim() }
      : {};
  // DÉTAILS : uniquement les valeurs primitives, sans les clés techniques
  // de navigation (*_id, type) qui alimentent déjà le bouton « Ouvrir ».
  const detailRows = Object.entries(data).filter(
    ([k, v]) => !k.endsWith("_id") && k !== "type" && ["string", "number", "boolean"].includes(typeof v) && String(v).trim() !== ""
  );
  const hasAction = !!(data.transfer_id || data.pay_request_id || data.dispute_id || data.kyc_tier !== undefined);

  const goAction = () => {
    if (data.transfer_id) router.push({ pathname: "/transfer/[id]", params: { id: data.transfer_id } } as any);
    else if (data.pay_request_id) router.push({ pathname: "/wallet/pay-request/[id]", params: { id: data.pay_request_id } } as any);
    else if (data.dispute_id) router.push("/disputes" as any);
    else if (data.kyc_tier !== undefined) router.push("/kyc" as any);
  };

  return (
    <Screen title="Notification" back footer={
      hasAction ? <Button testID="notif-open" title="Ouvrir" icon="arrow-forward" onPress={goAction} /> : undefined
    }>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        {/* En-tête : icône colorée + titre + date — même grammaire que la liste */}
        <View style={styles.headCard}>
          <View style={[styles.icon, { backgroundColor: tint + "1A" }]}>
            <Ionicons name={icon} size={24} color={tint} />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="subtitle" weight="extraBold">{item.title}</TText>
            <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 2 }}>
              {item.created_at ? new Date(item.created_at).toLocaleString(localeTag()) : ""}
            </TText>
          </View>
        </View>

        <View style={styles.card}>
          <TText variant="body" color={colors.neutrals.textPrimary} style={{ lineHeight: 22 }}>
            {item.body}
          </TText>
        </View>

        {detailRows.length > 0 ? (
          <View style={styles.card}>
            <TText variant="caption" color={colors.neutrals.textSecondary} weight="extraBold" style={{ letterSpacing: 0.5, marginBottom: 6 }}>
              DÉTAILS
            </TText>
            {detailRows.map(([k, v]) => (
              <View key={k} style={styles.kvRow}>
                <TText variant="caption" color={colors.neutrals.textSecondary}>{k}</TText>
                <TText variant="caption" weight="bold" style={{ flexShrink: 1, textAlign: "right" }}>{String(v)}</TText>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  headCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: c.neutrals.surface, borderRadius: radii.xxl,
    borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.lg,
  },
  icon: { width: 48, height: 48, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  card: {
    backgroundColor: c.neutrals.surface, borderRadius: radii.xxl,
    borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.lg,
    marginTop: spacing.md,
  },
  kvRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3, gap: 10 },
});
