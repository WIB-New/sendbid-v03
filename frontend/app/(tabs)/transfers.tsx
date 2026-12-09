import React, { useCallback, useState, useMemo } from "react";
import { View, StyleSheet, TouchableOpacity, RefreshControl, FlatList, Modal, InteractionManager } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { AgentLevelBadge } from "../../src/components/AgentLevelBadge";
import { SafeAreaView } from "react-native-safe-area-context";
import { TText } from "../../src/components/TText";
import { StatusChip } from "../../src/components/StatusChip";
import { api } from "../../src/api";
import { t, useLocale, localeTag } from "../../src/i18n";
import { colors, spacing, radii, shadows, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

const CATEGORIES = [
  { key: "all", labelKey: "transfers.cats.all" },
  { key: "sent", labelKey: "transfers.cats.sent" },
  { key: "received", labelKey: "transfers.cats.received" },
  { key: "in_progress", labelKey: "transfers.cats.inProgress" },
  { key: "done", labelKey: "transfers.cats.done" },
];

const PERIODS = [
  { key: "day", labelKey: "wallet.period.day" },
  { key: "week", labelKey: "wallet.period.week" },
  { key: "month", labelKey: "wallet.period.month" },
  { key: "quarter", labelKey: "wallet.period.quarter" },
];

const IN_PROGRESS = ["DRAFT", "PENDING_PAYMENT", "BIDDING", "AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID", "ABSORBED", "NOTIFIED", "AWAITING_ADJUSTMENT"];
const DONE = ["COMPLETED", "EXPIRED", "CANCELLED_USER", "CANCELLED_ADMIN", "FAILED"];

export default function Transfers() {
  useLocale((st) => st.locale);
  const router = useRouter();
  const [cat, setCat] = useState<string>("all");
  // Défaut "quarter" : avec "month", un transfert reçu il y a +30 jours
  // disparaissait de la liste alors qu'il restait visible sur l'accueil.
  const [period, setPeriod] = useState<string>("quarter");
  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [{ data }, forMe] = await Promise.all([
        api.get("/transfers", { params: { page: 1 }, __silent: true } as any),
        // Transferts reçus : même logique que l'accueil — sinon "Voir tout"
        // ne montrait pas les transferts marqués "Reçu" sur l'accueil.
        api.get("/transfers/for-me", { __silent: true } as any).catch(() => ({ data: [] })),
      ]);
      const sent = data?.items ? data.items : (Array.isArray(data) ? data : []);
      const sentIds = new Set(sent.map((t: any) => t.id));
      // Transfert envoyé à son propre numéro : présent dans sent ET
      // received → doublon + keyExtractor dupliqué. On déduplique par id.
      const received = (forMe.data || [])
        .filter((t: any) => !sentIds.has(t.id))
        .map((t: any) => ({ ...t, is_received: true }));
      const merged = [...sent, ...received]
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
      if (data?.items) {
        setList(merged);
        setPage(1);
        setHasMore(!!data.has_more);
      } else {
        setList(merged);
        setHasMore(false);
      }
    } catch {}
    setRefreshing(false);
  }, []);

  // Scroll infini — page suivante des transferts en bas de liste.
  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const { data } = await api.get("/transfers", { params: { page: page + 1 }, __silent: true } as any);
      if (data?.items?.length) {
        setList((prev) => [...prev, ...data.items]);
        setPage(page + 1);
        setHasMore(!!data.has_more);
      } else setHasMore(false);
    } catch {}
    setLoadingMore(false);
  };
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const filtered = useMemo(() => {
    let items = list;
    const myId = (typeof window !== "undefined" && (window as any).__SB_USER_ID__) || null;
    if (cat === "in_progress") items = items.filter((t) => IN_PROGRESS.includes(t.status));
    else if (cat === "done") items = items.filter((t) => DONE.includes(t.status));
    else if (cat === "sent") items = items.filter((t) => !t.is_received);
    else if (cat === "received") items = items.filter((t) => t.is_received === true);
    if (period) {
      const days = period === "day" ? 1 : period === "week" ? 7 : period === "month" ? 30 : 90;
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      items = items.filter((t) => new Date(t.created_at).getTime() >= cutoff);
    }
    return items;
  }, [cat, period, list]);

  const inProgressCount = useMemo(() => list.filter((t) => IN_PROGRESS.includes(t.status)).length, [list]);
  const doneCount = useMemo(() => list.filter((t) => DONE.includes(t.status)).length, [list]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.neutrals.background }}>
      {/* === Hero header (imperial blue gradient) === */}
      <LinearGradient colors={["#022a6b", "#052080"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <TText variant="title" weight="extraBold" color="white">{t("transfers.title")}</TText>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity testID="transfers-home" onPress={() => router.push("/(tabs)" as any)} hitSlop={10} style={styles.iconBtn}>
                <Ionicons name="home-outline" size={20} color="white" />
              </TouchableOpacity>
              <TouchableOpacity testID="transfers-menu" onPress={() => setShowMenu(true)} hitSlop={10} style={styles.iconBtn}>
                <Ionicons name="menu" size={20} color="white" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Mini stats row */}
          <View style={styles.statsRow}>
            <StatTile label={t("transfers.stats.total")} value={String(list.length)} icon="layers-outline" />
            <StatTile label={t("transfers.stats.inProgress")} value={String(inProgressCount)} icon="flash-outline" tint="#F59E0B" />
            <StatTile label={t("transfers.stats.done")} value={String(doneCount)} icon="checkmark-done-outline" tint="#5CE1A6" />
          </View>
        </SafeAreaView>
      </LinearGradient>

      {/* === Segment bar : Tous / Envoyés / Reçus / En cours / Terminés === */}
      <View style={styles.quickWrap}>
        <View style={styles.segRow}>
          {CATEGORIES.map((c) => (
            <TouchableOpacity key={c.key} testID={`tab-${c.key}`} onPress={() => setCat(c.key)} style={[styles.segTab, cat === c.key && styles.segTabActive]}>
              <TText variant="label" weight="bold" color={cat === c.key ? "white" : colors.neutrals.textPrimary}>{t(c.labelKey)}</TText>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* === Content === */}
      <View style={styles.content}>
        {/* Titre + CTA Nouveau transfert */}
        <View style={styles.listHead}>
          <TText variant="caption" weight="bold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.3, fontSize: 11 }}>{t("transfers.recent")}</TText>
          <TouchableOpacity testID="transfers-new-cta" onPress={() => router.push("/transfer/new")} style={styles.newCta}>
            <Ionicons name="add-circle" size={16} color={colors.primary.base} />
            <TText variant="caption" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 4 }}>{t("transfers.new")}</TText>
          </TouchableOpacity>
        </View>

        {/* Period filter chips — réplique exacte de la page Portefeuille */}
        <View style={styles.periodRow}>
          {PERIODS.map((p) => (
            <TouchableOpacity key={p.key} testID={`period-${p.key}`} onPress={() => setPeriod(p.key)} style={[styles.pChip, period === p.key && styles.pChipActive]}>
              <TText variant="label" weight="bold" color={period === p.key ? "white" : colors.neutrals.textPrimary}>{t(p.labelKey)}</TText>
            </TouchableOpacity>
          ))}
        </View>

        <FlatList
          data={filtered.slice(0, showAll ? filtered.length : 5)}
          keyExtractor={(i) => i.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
          onEndReached={() => { if (showAll) loadMore(); }}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{ paddingBottom: 30 }}
          ListFooterComponent={
            loadingMore && showAll ? (
              <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ padding: 12 }}>Chargement…</TText>
            ) : filtered.length > 5 && !showAll ? (
              <TouchableOpacity testID="transfers-show-more" onPress={() => setShowAll(true)} style={styles.showMore}>
                <TText variant="caption" weight="extraBold" color={colors.primary.base}>Voir plus ({filtered.length - 5} transferts)</TText>
                <Ionicons name="chevron-down" size={14} color={colors.primary.base} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="diamond-outline" size={48} color={colors.neutrals.textTertiary} />
              <TText variant="body" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginTop: 10 }}>{t("transfers.none")}</TText>
              <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 4 }}>{t("home.startFirst")}</TText>
              <TouchableOpacity onPress={() => router.push("/transfer/new")} style={styles.emptyCta}>
                <Ionicons name="add" size={18} color="white" />
                <TText weight="bold" color="white" style={{ marginLeft: 6 }}>{t("transfers.new")}</TText>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => {
            // Transfert reçu → on affiche l'expéditeur ; envoyé → le bénéficiaire
            const name = item.is_received
              ? (item.sender_name || "Transfert reçu")
              : (item.beneficiary?.full_name || "—");
            const initials = name.trim().split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();
            const d = new Date(item.created_at || Date.now());
            const dateStr = `${d.toLocaleDateString(localeTag(), { day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString(localeTag(), { hour: "2-digit", minute: "2-digit" })}`;
            const amt = Math.abs(item.is_received ? (item.receive_amount || item.send_amount || 0) : (item.send_amount || 0));
            const ccy = item.is_received ? (item.receive_currency || item.destination_currency || "XAF") : (item.send_currency || item.source_currency || "EUR");
            return (
              <TouchableOpacity testID={`transfer-row-${item.id}`} style={styles.row} onPress={() => router.push(item.is_received ? ({ pathname: "/transfer/received", params: { expand: item.id } } as any) : ({ pathname: "/transfer/[id]", params: { id: item.id } } as any))}>
                <View style={styles.avatar}>
                  <TText variant="body" weight="medium" color={colors.primary.base} style={{ fontSize: 15 }}>{initials}</TText>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="semiBold" numberOfLines={1}>{name}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>{dateStr}</TText>
                  {item.agent_snapshot?.agent_level ? (
                    <View style={{ marginTop: 4 }}>
                      <AgentLevelBadge
                        level={item.agent_snapshot.agent_level}
                        rating={item.agent_snapshot.rating || 0}
                        transfersCount={item.agent_snapshot.transfers_count || 0}
                        agentId={item.agent_snapshot.id || item.agent_id}
                        autoDetect
                        compact
                      />
                    </View>
                  ) : null}
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <TText variant="body" weight="bold" color={item.is_received ? colors.status.success : colors.neutrals.textPrimary}>
                    {item.is_received ? "+" : "−"}{formatMoney(amt, ccy)}
                  </TText>
                  <View style={{ marginTop: 4 }}><StatusChip status={item.is_received && item.status === "COMPLETED" ? "RECEIVED" : item.status} /></View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Floating action menu */}
      <Modal visible={showMenu} transparent animationType="fade" onRequestClose={() => setShowMenu(false)}>
        <TouchableOpacity style={styles.menuOverlay} activeOpacity={1} onPress={() => setShowMenu(false)}>
          <View style={styles.menu}>
            <MenuItem icon="search-outline" label={t("home.verifyTransfer")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/verify-transfer" as any)); }} />
            <MenuItem icon="document-text-outline" label={t("home.myReceipts")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/receipts" as any)); }} />
            <MenuItem icon="warning-outline" label={t("home.declareDispute")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/disputes/new" as any)); }} />
            <MenuItem icon="speedometer-outline" label="Mes limites" onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/limits" as any)); }} />
            <MenuItem icon="people-outline" label={t("home.myBeneficiaries")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/beneficiaries" as any)); }} />
            <MenuItem icon="card-outline" label={t("services.paymentMethods")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/payment-methods" as any)); }} />
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

function StatTile({ label, value, icon, tint }: { label: string; value: string; icon: any; tint?: string }) {
  return (
    <View style={styles.stat}>
      <View style={[styles.statIcon, { backgroundColor: (tint || "#5CE1A6") + "22" }]}>
        <Ionicons name={icon} size={16} color={tint || "white"} />
      </View>
      <View style={{ marginLeft: 10 }}>
        <TText variant="caption" color="rgba(255,255,255,0.7)">{label}</TText>
        <TText variant="body" weight="extraBold" color="white">{value}</TText>
      </View>
    </View>
  );
}

function QuickBtn({ icon, label, accent, onPress }: { icon: any; label: string; accent: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.quick} onPress={onPress} activeOpacity={0.85}>
      <View style={[styles.quickIcon, { backgroundColor: accent + "18" }]}>
        <Ionicons name={icon} size={22} color={accent} />
      </View>
      <TText variant="caption" weight="bold" align="center" style={{ marginTop: 6 }}>{label}</TText>
    </TouchableOpacity>
  );
}

function MenuItem({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.menuItem} onPress={onPress}>
      <Ionicons name={icon} size={16} color={colors.primary.base} />
      <TText variant="caption" weight="semiBold" style={{ marginLeft: 8 }}>{label}</TText>
    </TouchableOpacity>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  hero: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: spacing.xxl, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  heroTop: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },
  iconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  statsRow: { flexDirection: "row", gap: 8, marginTop: spacing.lg },
  stat: { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.10)", borderRadius: radii.lg, padding: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  statIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },

  quickWrap: { paddingHorizontal: spacing.lg, marginTop: -spacing.xl, zIndex: 2 },
  quickRow: { flexDirection: "row", gap: 8, backgroundColor: colors.neutrals.surface, padding: 10, borderRadius: radii.xxl, ...shadows.md },
  quick: { flex: 1, alignItems: "center", paddingVertical: 8 },
  quickIcon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },

  content: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  listHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  newCta: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.overlays.primarySoft },
  showMore: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 6, backgroundColor: colors.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border },
  segRow: { flexDirection: "row", gap: 4, backgroundColor: colors.neutrals.surface, padding: 4, borderRadius: radii.full, ...shadows.md },
  segTab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: radii.full },
  segTabActive: { backgroundColor: colors.primary.base },
  tabsRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radii.full, backgroundColor: colors.neutrals.surface, borderWidth: 1, borderColor: colors.neutrals.border, alignItems: "center" },
  tabActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  periodRow: { flexDirection: "row", gap: 6, marginBottom: 10, paddingHorizontal: 4 },
  pChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1, borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface },
  pChipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", paddingVertical: spacing.xxxl, paddingHorizontal: spacing.lg },
  emptyCta: { marginTop: spacing.lg, flexDirection: "row", alignItems: "center", backgroundColor: colors.primary.base, paddingHorizontal: 18, paddingVertical: 11, borderRadius: radii.full },

  menuOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-start", alignItems: "flex-end", paddingTop: 80, paddingRight: 12 },
  menu: { backgroundColor: "white", borderRadius: radii.xl, padding: 4, minWidth: 210, elevation: 6 },
  menuItem: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 8 },
})));
