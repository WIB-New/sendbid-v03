import React from "react";
import { View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radii, spacing } from "../theme";
import { TText } from "./TText";
import { t } from "../i18n";

const MAP: Record<string, { key: string; bg: string; fg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  DRAFT: { key: "status.draft", bg: colors.neutrals.border, fg: colors.neutrals.textSecondary, icon: "create-outline" },
  PENDING_PAYMENT: { key: "status.pendingPayment", bg: colors.overlays.pendingSoft, fg: colors.status.pending, icon: "card-outline" },
  CREATED: { key: "status.created", bg: colors.overlays.successSoft, fg: colors.status.success, icon: "checkmark-circle" },
  PENDING: { key: "status.pending", bg: colors.overlays.pendingSoft, fg: colors.status.pending, icon: "time-outline" },
  NOTIFIED: { key: "status.notified", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "notifications-outline" },
  AWAITING_ADJUSTMENT: { key: "status.awaitingAdjustment", bg: colors.overlays.pendingSoft, fg: colors.status.pending, icon: "construct-outline" },
  // Enchère ouverte = paiement validé, recherche d'agent en cours —
  // « Confirmé » n'expliquait pas ce que voit l'utilisateur.
  BIDDING: { key: "status.bidding", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "search-outline" },
  COUNTER_BIDDING: { key: "status.counterBidding", bg: colors.overlays.pendingSoft, fg: "#D97706", icon: "git-compare" },
  ABSORBED: { key: "status.absorbed", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "shield-checkmark" },
  AGENT_ASSIGNED: { key: "status.agentAssigned", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "person-outline" },
  IN_DELIVERY: { key: "status.inDelivery", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "navigate-outline" },
  PROCESSING: { key: "status.processing", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "sync-outline" },
  PROCESSING_BANK: { key: "status.processingBank", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "business-outline" },
  PROCESSING_MOMO: { key: "status.processingMomo", bg: colors.overlays.infoSoft, fg: colors.status.info, icon: "phone-portrait-outline" },
  READY_FOR_PICKUP: { key: "status.readyForPickup", bg: colors.overlays.successSoft, fg: colors.status.success, icon: "qr-code-outline" },
  VIP_DELIVERY: { key: "status.vipDelivery", bg: colors.overlays.pendingSoft, fg: "#EA580C", icon: "rocket-outline" },
  COMPLETED: { key: "status.completed", bg: colors.overlays.successSoft, fg: colors.status.success, icon: "checkmark-circle-outline" },
  RECEIVED: { key: "status.received", bg: colors.overlays.successSoft, fg: colors.status.success, icon: "arrow-down-circle-outline" },
  EXPIRED: { key: "status.expired", bg: colors.overlays.errorSoft, fg: colors.status.error, icon: "time-outline" },
  CANCELLED: { key: "status.cancelled", bg: colors.overlays.errorSoft, fg: colors.status.error, icon: "close-circle-outline" },
  CANCELLED_USER: { key: "status.cancelledUser", bg: colors.overlays.errorSoft, fg: colors.status.error, icon: "close-circle-outline" },
  CANCELLED_ADMIN: { key: "status.cancelledAdmin", bg: colors.overlays.errorSoft, fg: colors.status.error, icon: "close-circle-outline" },
  DISPUTED: { key: "status.disputed", bg: colors.overlays.pendingSoft, fg: "#D97706", icon: "warning-outline" },
  FAILED: { key: "status.failed", bg: colors.overlays.errorSoft, fg: colors.status.error, icon: "alert-circle-outline" },
  REFUNDED: { key: "status.refunded", bg: colors.overlays.successSoft, fg: colors.status.success, icon: "return-down-back-outline" },
};

export function StatusChip({ status, testID }: { status: string; testID?: string }) {
  // Certains statuts arrivent en minuscules depuis le journal wallet —
  // on normalise pour toujours tomber sur un libellé traduit.
  const key = String(status || "").toUpperCase();
  const s = MAP[key];
  const label = s ? t(s.key) : (key || t("status.unknown"));
  const bg = s?.bg || colors.neutrals.border;
  const fg = s?.fg || colors.neutrals.textSecondary;
  const icon = s?.icon || ("ellipse-outline" as const);
  return (
    <View testID={testID} style={[styles.chip, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={12} color={fg} />
      <TText variant="label" weight="semiBold" color={fg} style={{ marginLeft: 4 }}>
        {label}
      </TText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignSelf: "flex-start",
  },
});
