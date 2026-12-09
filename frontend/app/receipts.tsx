import React, { useCallback, useState } from "react";
import { t, useLocale, localeTag } from "../src/i18n";
import { showToast } from "../src/toastBus";
import { View, StyleSheet, TouchableOpacity, RefreshControl, FlatList, Share, Platform } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { StatusChip } from "../src/components/StatusChip";
import { api } from "../src/api";
import { fmtAmount } from "../src/txLabels";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { ccy } from "../src/utils/money";
/**
 * Reçus — Tous les transferts (correspond exactement à toute la liste).
 * Aperçu compact + bouton t("acct.receiptPdf") / "Partager".
 */
export default function Receipts() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await api.get("/transfers");
      setList(data || []);
    } catch {}
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shareReceipt = async (tx: any) => {
    const ref = `#${(tx.reference || tx.id).slice(-10).toUpperCase()}`;
    const msg = t("receipts.shareMsg", {
      ref,
      amount: `${fmtAmount(Number(tx.send_amount || 0), tx.send_currency || tx.source_currency)} ${ccy(tx.send_currency || tx.source_currency || "EUR")} → ${fmtAmount(Number(tx.receive_amount || 0), tx.destination_currency)} ${ccy(tx.destination_currency)}`,
      beneficiary: tx.beneficiary?.full_name || "—",
      date: new Date(tx.created_at).toLocaleDateString(localeTag()),
      status: tx.status,
    });
    if (Platform.OS === "web") {
      try { (await import("expo-clipboard")).setStringAsync(msg); showToast(t("acct.receiptCopied"), "success"); } catch {}
      return;
    }
    try { await Share.share({ message: msg, title: t("receipts.shareTitle", { ref }) }); } catch {}
  };

  return (
    <Screen title={t("acct.myReceipts")} back hero>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
        {t("receipts.countLine", { count: list.length })}
      </TText>

      <FlatList
        data={list}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="receipt-outline" size={40} color={colors.neutrals.textTertiary} />
            <TText variant="body" color={colors.neutrals.textSecondary} style={{ marginTop: 8 }}>
              {t("receipts.empty")}
            </TText>
          </View>
        }
        renderItem={({ item }) => {
          const ref = `#${(item.reference || item.id).slice(-10).toUpperCase()}`;
          return (
            <View style={styles.row}>
              <TouchableOpacity
                testID={`receipt-${item.id}`}
                style={styles.rowMain}
                onPress={() => router.push({ pathname: "/transfer/[id]", params: { id: item.id } })}
                activeOpacity={0.7}
              >
                <View style={styles.icon}>
                  <Ionicons name="document-text-outline" size={20} color={colors.primary.base} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="semiBold" numberOfLines={1}>
                    {item.beneficiary?.full_name || "—"}
                  </TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>
                    {ref} • {new Date(item.created_at).toLocaleDateString(localeTag())}
                  </TText>
                  <View style={{ marginTop: 4 }}><StatusChip status={item.status} /></View>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <TText weight="bold">{Number(item.send_amount || 0).toFixed(2)} {ccy(item.send_currency || item.source_currency || "EUR")}</TText>
                  <TText variant="caption" color={colors.neutrals.textTertiary}>
                    {fmtAmount(Number(item.receive_amount || 0), item.destination_currency)} {item.destination_currency || ""}
                  </TText>
                </View>
              </TouchableOpacity>
              <View style={styles.actions}>
                <TouchableOpacity
                  testID={`receipt-share-${item.id}`}
                  onPress={() => shareReceipt(item)}
                  style={styles.actionBtn}
                >
                  <Ionicons name="share-outline" size={16} color={colors.primary.base} />
                  <TText variant="label" weight="bold" color={colors.primary.base} style={{ marginLeft: 4 }}>{t("receipts.share")}</TText>
                </TouchableOpacity>
                <TouchableOpacity
                  testID={`receipt-pdf-${item.id}`}
                  onPress={() => router.push({ pathname: "/transfer/receipt", params: { transfer_id: item.id } } as any)}
                  style={[styles.actionBtn, { backgroundColor: colors.primary.base }]}
                >
                  <Ionicons name="download-outline" size={16} color="white" />
                  <TText variant="label" weight="bold" color="white" style={{ marginLeft: 4 }}>{t("finalBits.pdfReceipt")}</TText>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  row: {
    backgroundColor: colors.neutrals.surface,
    borderRadius: radii.lg,
    borderWidth: 1, borderColor: colors.neutrals.border,
    marginBottom: 10,
    overflow: "hidden",
  },
  rowMain: { flexDirection: "row", alignItems: "center", padding: 12 },
  icon: {
    width: 40, height: 40, borderRadius: radii.full,
    backgroundColor: colors.overlays.primarySoft,
    alignItems: "center", justifyContent: "center",
  },
  actions: {
    flexDirection: "row", gap: 8,
    paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4,
    borderTopWidth: 1, borderTopColor: colors.neutrals.border,
  },
  actionBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingVertical: 8, borderRadius: radii.full,
    backgroundColor: colors.overlays.primarySoft,
  },
  empty: { alignItems: "center", paddingVertical: spacing.xxxl },
})));
