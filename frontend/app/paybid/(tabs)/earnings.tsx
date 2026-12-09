import React, { useCallback, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import { View, StyleSheet, ScrollView, RefreshControl, FlatList, TouchableOpacity } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { api, apiError } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii, shadows } from "../../../src/theme";
import { amountDecimals } from "../../../src/txLabels";
import { formatMoney } from "../../../src/utils/money";
import WebShell from "../../../src/components/WebShell";

export default function PaybidEarnings() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const [data, setData] = useState<any>(null);
  const wallet = useAuth((s) => s.wallet);
  const ccy = wallet?.currency || "EUR"; // devise locale du wallet agent
  const [refreshing, setRefreshing] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try { const r = await api.get("/agent/earnings", { params: { days: 30 }, __silent: true } as any); setData(r.data); }
    catch (e: any) { setLoadError(e?.response ? apiError(e) : "Impossible de charger les gains. Tirez pour réessayer."); }
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  if (!data) return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background, justifyContent: "center", alignItems: "center", padding: spacing.lg }}>
      <Ionicons name={loadError ? "alert-circle-outline" : "trending-up"} size={40} color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} />
      <TText variant="caption" color={loadError ? paybidColors.status.error : paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 10 }}>
        {loadError || "Chargement…"}
      </TText>
      {loadError ? (
        <TouchableOpacity onPress={load} style={{ marginTop: 12, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 999, backgroundColor: paybidColors.primary.base }}>
          <TText variant="caption" weight="extraBold" color="white">{t("paybidApp.retry")}</TText>
        </TouchableOpacity>
      ) : null}
    </SafeAreaView>
  );

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <WebShell background={paybidColors.neutrals.background}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={paybidColors.primary.base} />} contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}>
        <LinearGradient colors={paybidColors.gradients.earnings} start={{x:0,y:0}} end={{x:1,y:1}} style={[styles.hero, shadows.lg]}>
          <Ionicons name="trending-up" size={28} color="white" />
          <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 8 }}>Vos gains des {data.period_days || 30} derniers jours</TText>
          <TText variant="display" weight="extraBold" color="white">{formatMoney(data?.total_eur ?? 0, data?.currency || ccy, { symbol: true })}</TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)">{(data.transactions || []).length} transferts encaissés</TText>
        </LinearGradient>
        <TText variant="subtitle" weight="bold" style={{ marginTop: spacing.xl, marginBottom: 8 }}>Historique</TText>
        {(data.transactions || []).length === 0 ? <View style={styles.empty}><TText color={paybidColors.neutrals.textSecondary}>{t("paybidApp.noEarnings")}</TText></View> : (data.transactions || []).map((t: any) => (
          <View key={t.id} style={styles.row}>
            <View style={styles.icon}><Ionicons name="cash" size={18} color={paybidColors.primary.base} /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="semiBold">{t.counterparty}</TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t.note || "—"} · {new Date(t.created_at).toLocaleDateString("fr-FR")}</TText>
            </View>
            <TText weight="extraBold" color={paybidColors.status.success}>+{formatMoney(t.amount || 0, t.currency || ccy, { symbol: true, decimals: amountDecimals(t.currency || ccy) })}</TText>
          </View>
        ))}
      </ScrollView>
      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  hero: { padding: spacing.xl, borderRadius: radii.xxl, alignItems: "flex-start" },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: 40, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
});
