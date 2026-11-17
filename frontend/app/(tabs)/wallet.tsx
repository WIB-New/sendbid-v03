import React, { useCallback, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, InteractionManager } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { api } from "../../src/api";
import { t, useLocale } from "../../src/i18n";
import { useAuth } from "../../src/store";
import { txLabel } from "../../src/txLabels";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

// Wallet tab v4.0 — "17 Wallet" : hero gradient + 4 quick actions (Recharger/Retirer/Envoyer/Historique)
// + Opérations récentes liste cliquable vers /wallet/op/[id]
const QUICK = [
  { key: "recharge", icon: "add-circle" as const, labelKey: "home.addMoney", color: "#10B981", route: "/wallet/recharge" },
  { key: "withdraw", icon: "arrow-down-circle" as const, labelKey: "home.withdraw", color: "#022a6b", route: "/wallet/withdraw" },
  { key: "send", icon: "paper-plane" as const, labelKey: "home.send", color: "#F59E0B", route: "/wallet/p2p" },
  { key: "bank", icon: "business" as const, labelKey: "delivery.bank", color: "#022a6b", route: "/wallet/bank-transfer" },
  { key: "request", icon: "qr-code" as const, labelKey: "home.request", color: "#0EA5E9", route: "/wallet/request" },
];

function tint(type: string) {
  const t = (type || "").toLowerCase();
  if (t.includes("topup") || t.includes("p2p_in") || t.includes("refund") || t.includes("bonus") || t.includes("withdraw_credit")) return "#10B981";
  return "#EF4444";
}
function icon(type: string): keyof typeof Ionicons.glyphMap {
  const t = (type || "").toLowerCase();
  if (t.includes("topup") || t.includes("p2p_in")) return "arrow-down";
  if (t.includes("withdraw") || t.includes("p2p_out")) return "arrow-up";
  if (t.includes("transfer")) return "paper-plane";
  return "cash";
}
function getAmount(tx: any): number {
  const v = tx.amount_signed ?? tx.amount ?? 0;
  return typeof v === "number" && !isNaN(v) ? v : Number(v) || 0;
}
const formatLabel = txLabel;

export default function WalletTab() {
  const router = useRouter();
  const wallet = useAuth((s) => s.wallet);
  const refreshMe = useAuth((s) => s.refreshMe);
  const [txs, setTxs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [period, setPeriod] = useState<"day" | "week" | "month" | "quarter">("month");
  const [typeFilter, setTypeFilter] = useState<"all" | "ajout" | "retrait" | "virement" | "envoi">("all");
  const [showAll, setShowAll] = useState(false);
  // Pagination serveur : page courante + has_more (backend /transactions?page=N)
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    await refreshMe().catch(() => {});
    try {
      const r = await api.get("/wallet/transactions", { params: { limit: 50, page: 1 } });
      setTxs(r.data?.items || r.data || []);
      setHasMore(!!r.data?.has_more);
      setPage(1);
    } catch {}
    setBusy(false);
  }, [refreshMe]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const r = await api.get("/wallet/transactions", { params: { limit: 50, page: next } });
      const items = r.data?.items || [];
      setTxs((prev) => {
        const ids = new Set(prev.map((t: any) => t.id));
        return [...prev, ...items.filter((t: any) => !ids.has(t.id))];
      });
      setHasMore(!!r.data?.has_more);
      setPage(next);
    } catch {}
    setLoadingMore(false);
  }, [page, hasMore, loadingMore]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);
  useLocale((st) => st.locale);

  const filtered = React.useMemo(() => {
    const days = period === "day" ? 1 : period === "week" ? 7 : period === "month" ? 30 : 90;
    const cutoff = Date.now() - days * 86400000;
    return txs.filter((t) => {
      // L'historique du portefeuille ne montre que les mouvements wallet
      // (recharges, retraits, envois P2P, remboursements) — les transferts
      // ont leur propre écran dans l'onglet Transferts.
      const ty = (t.type || "").toLowerCase();
      if (ty.includes("transfer")) return false;
      // Filtre par vocabulaire métier : Ajout / Retrait / Virement / Envoi
      if (typeFilter === "ajout" && !(ty.includes("recharge") || ty.includes("topup") || ty.includes("deposit"))) return false;
      if (typeFilter === "retrait" && !(ty.includes("withdraw") && !ty.includes("bank"))) return false;
      if (typeFilter === "virement" && !ty.includes("bank")) return false;
      if (typeFilter === "envoi" && !ty.includes("p2p")) return false;
      const ts = new Date(t.created_at || t.date || 0).getTime();
      return ts >= cutoff;
    });
  }, [txs, period, typeFilter]);
  const visible = showAll ? filtered : filtered.slice(0, 5);

  return (
    <View style={styles.bg}>
      <LinearGradient colors={["#022a6b", "#052080"]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TText variant="title" weight="extraBold" color="white">{t("wallet.title")}</TText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity testID="wallet-home" onPress={() => router.push("/(tabs)" as any)} style={styles.iconBtn}>
                <Ionicons name="home-outline" size={20} color="white" />
              </TouchableOpacity>
              <TouchableOpacity testID="wallet-menu-btn" onPress={() => setShowMenu(true)} style={styles.iconBtn}>
                <Ionicons name="menu" size={22} color="white" />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.balanceBox}>
            <TText variant="label" color="rgba(255,255,255,0.75)" style={{ letterSpacing: 1 }}>{t("wallet.mainBalance")}</TText>
            <TText variant="display" weight="extraBold" color="white" style={{ marginTop: 4 }}>
              {formatMoney(wallet?.balance || 0, wallet?.currency || "EUR")}
            </TText>
            <View style={styles.walletRow}>
              <Ionicons name="wallet" size={14} color="rgba(255,255,255,0.75)" />
              <TText variant="label" color="rgba(255,255,255,0.75)" style={{ marginLeft: 4 }}>
                {t("wallet.multiCurrency")}
              </TText>
            </View>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView
        style={styles.card}
        contentContainerStyle={styles.cardInner}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={colors.primary.base} />}
      >
        {/* 4 quick actions */}
        <View style={styles.quickRow}>
          {QUICK.map((q) => (
            <TouchableOpacity key={q.key} testID={`wallet-${q.key}`} onPress={() => q.route !== "/wallet" && router.push(q.route as any)} style={styles.quickBtn}>
              <View style={[styles.quickIcon, { backgroundColor: q.color }]}>
                <Ionicons name={q.icon} size={20} color="white" />
              </View>
              <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>{t(q.labelKey)}</TText>
            </TouchableOpacity>
          ))}
        </View>

        {/* Transactions */}
        <View style={styles.secHead}>
          <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.3, fontSize: 11 }}>{t("wallet.recentOps")}</TText>
          <TouchableOpacity onPress={load}>
            <Ionicons name="refresh" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Period filter chips */}
        <View style={styles.periodRow}>
          {[{ k: "day", lk: "wallet.period.day" }, { k: "week", lk: "wallet.period.week" }, { k: "month", lk: "wallet.period.month" }, { k: "quarter", lk: "wallet.period.quarter" }].map((p) => (
            <TouchableOpacity key={p.k} testID={`wper-${p.k}`} onPress={() => { setPeriod(p.k as any); setShowAll(false); }} style={[styles.pChip, period === p.k && styles.pChipActive]}>
              <TText variant="label" weight="bold" color={period === p.k ? "white" : colors.neutrals.textPrimary}>{t(p.lk)}</TText>
            </TouchableOpacity>
          ))}
        </View>

        {/* Filtres par type d'opération — vocabulaire réunion : Ajout / Retrait / Virement / Envoi */}
        <View style={[styles.periodRow, { marginTop: -4 }]}>
          {[{ k: "all", l: "Tout" }, { k: "ajout", l: "Ajout" }, { k: "retrait", l: "Retrait" }, { k: "virement", l: "Virement" }, { k: "envoi", l: "Envoi" }].map((p) => (
            <TouchableOpacity key={p.k} testID={`wtype-${p.k}`} onPress={() => { setTypeFilter(p.k as any); setShowAll(false); }} style={[styles.pChip, typeFilter === p.k && styles.pChipActive]}>
              <TText variant="label" weight="bold" color={typeFilter === p.k ? "white" : colors.neutrals.textPrimary}>{p.l}</TText>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.listBox}>
          {visible.length === 0 ? (
            <View style={{ padding: spacing.xl, alignItems: "center" }}>
              <Ionicons name="receipt-outline" size={28} color={colors.neutrals.textTertiary} />
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 6 }}>{t("wallet.noOpsPeriod")}</TText>
            </View>
          ) : visible.map((tx: any, i: number) => {
            const amt = getAmount(tx);
            const date = new Date(tx.created_at || tx.date || 0);
            const previous = i > 0 ? new Date(visible[i - 1].created_at || visible[i - 1].date || 0) : null;
            const today = new Date();
            const yesterday = new Date(today);
            yesterday.setDate(today.getDate() - 1);
            const dayLabel = date.toDateString() === today.toDateString() ? "Aujourd’hui"
              : date.toDateString() === yesterday.toDateString() ? "Hier"
              : date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
            return (
            <React.Fragment key={tx.id}>
            {!previous || previous.toDateString() !== date.toDateString() ? (
              <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.neutrals.background }}>
                <TText variant="caption" weight="bold" color={colors.neutrals.textSecondary}>{dayLabel}</TText>
              </View>
            ) : null}
            <TouchableOpacity
              testID={`wtx-${i}`}
              onPress={() => router.push({ pathname: "/wallet/op/[id]", params: { id: tx.id } })}
              style={[styles.tx, i < visible.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }]}
            >
              <View style={[styles.txIcon, { backgroundColor: tint(tx.type) + "1A" }]}>
                <Ionicons name={icon(tx.type)} size={18} color={tint(tx.type)} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="semiBold">{formatLabel(tx)}</TText>
                <TText variant="label" color={colors.neutrals.textTertiary}>
                  {date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </TText>
              </View>
              <TText variant="body" weight="extraBold" color={tint(tx.type)}>
                {amt > 0 ? "+" : ""}{formatMoney(amt, wallet?.currency || "EUR", { withCurrency: false })} {wallet?.currency || "EUR"}
              </TText>
            </TouchableOpacity>
            </React.Fragment>
            );
          })}
        </View>

        {/* Voir tout / Réduire */}
        {filtered.length > 10 ? (
          <>
          <TouchableOpacity testID="wallet-viewall" style={styles.seeAll} onPress={() => setShowAll((v) => !v)}>
            <TText variant="caption" weight="bold" color={colors.primary.base}>
              {showAll ? t("wallet.reduce") : `${t("wallet.seeAll")} (${filtered.length})`}
            </TText>
            <Ionicons name={showAll ? "chevron-up" : "chevron-down"} size={16} color={colors.primary.base} />
          </TouchableOpacity>
          {/* Charger plus — pagination serveur quand l'historique dépasse 50 */}
          {hasMore && showAll ? (
            <TouchableOpacity testID="wallet-loadmore" style={[styles.seeAll, { marginTop: 2 }]} onPress={loadMore} disabled={loadingMore}>
              <Ionicons name="refresh" size={14} color={colors.primary.base} />
              <TText variant="caption" weight="bold" color={colors.primary.base}>
                {loadingMore ? "Chargement…" : "Charger plus"}
              </TText>
            </TouchableOpacity>
          ) : null}
          </>
        ) : null}
      </ScrollView>

      {/* Wallet menu top-right */}
      <Modal visible={showMenu} transparent animationType="fade" onRequestClose={() => setShowMenu(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.menuOverlay} onPress={() => setShowMenu(false)}>
          <View style={styles.menuCard}>
            <MenuRow icon="people-circle-outline" label="Mes contacts" onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/contacts" as any)); }} />
            <MenuRow icon="speedometer-outline" label="Mes plafonds" onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/payment-caps" as any)); }} />
            <MenuRow icon="help-circle-outline" label={t("profile.support")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/support" as any)); }} last />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function MenuRow({ icon, label, onPress, last }: { icon: any; label: string; onPress: () => void; last?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} style={[walletMenuStyles.row, !last && walletMenuStyles.rowBorder]}>
      <Ionicons name={icon} size={17} color={colors.primary.base} />
      <TText variant="caption" weight="semiBold" style={{ flex: 1, marginLeft: 10 }}>{label}</TText>
      <Ionicons name="chevron-forward" size={15} color={colors.neutrals.textTertiary} />
    </TouchableOpacity>
  );
}

const walletMenuStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 12 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
});

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: "#022a6b" },
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl + 20 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  balanceBox: { marginTop: spacing.lg },
  walletRow: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  card: { flex: 1, backgroundColor: colors.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: 30 },
  quickRow: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  quickBtn: { flex: 1, alignItems: "center", backgroundColor: "transparent", paddingVertical: 8 },
  quickIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  secHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.lg, marginBottom: 8, marginHorizontal: 4 },
  periodRow: { flexDirection: "row", gap: 6, marginBottom: 10, paddingHorizontal: 4 },
  pChip: { flex: 1, paddingVertical: 7, borderRadius: radii.full, backgroundColor: colors.neutrals.surface, borderWidth: 1, borderColor: colors.neutrals.border, alignItems: "center" },
  pChipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  seeAll: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 8, gap: 4 },
  menuOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "flex-end", paddingTop: 60, paddingRight: 10 },
  menuCard: { backgroundColor: "white", borderRadius: radii.lg, minWidth: 180, overflow: "hidden", elevation: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  listBox: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border },
  tx: { flexDirection: "row", alignItems: "center", padding: spacing.md },
  txIcon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
});
