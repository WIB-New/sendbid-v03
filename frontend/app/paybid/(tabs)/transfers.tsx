import React, { useCallback, useEffect, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import { countryName } from "../../../src/utils/countryNames";
import { View, StyleSheet, FlatList, RefreshControl, TouchableOpacity, TextInput, Modal, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { showToast } from "../../../src/toastBus";
import { api, apiError } from "../../../src/api";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { amountDecimals } from "../../../src/txLabels";
import WebShell from "../../../src/components/WebShell";

const CATS = () => [
  { key: "all", label: t("objUi.all") },
  { key: "active", label: t("objUi.toPay") },
  { key: "done", label: t("objUi.donePlural") },
];

const MODE_LABEL = (): Record<string, string> => ({ cash: t("objUi.cash"), bank: t("objUi.bankTransfer"), momo: t("objUi.mobileWallet") });
const modeLabel = (m: string) => MODE_LABEL()[String(m || "cash").toLowerCase()] || t("objUi.cash");

const STATUS_META = (): Record<string, { label: string; tint: "pending" | "success" | "error" | "muted" }> => ({
  BIDDING: { label: t("objUi.searchingAgent"), tint: "muted" },
  AGENT_ASSIGNED: { label: t("objUi.toStart"), tint: "pending" },
  NOTIFIED: { label: t("objUi.beneficiaryNotified"), tint: "pending" },
  PENDING_PAYMENT: { label: t("objUi.awaitingPayment"), tint: "muted" },
  PROCESSING: { label: t("objUi.inProgress"), tint: "pending" },
  READY_FOR_PICKUP: { label: t("objUi.readyForPickup"), tint: "pending" },
  PARTIALLY_PAID: { label: t("objUi.partialHandover"), tint: "pending" },
  AWAITING_ADJUSTMENT: { label: t("objUi.adjustInProgress"), tint: "muted" },
  COMPLETED: { label: t("objUi.done"), tint: "success" },
  ABSORBED: { label: t("objUi.platformHandover"), tint: "muted" },
  CANCELLED_USER: { label: t("objUi.cancelled"), tint: "error" },
  CANCELED: { label: t("objUi.cancelled"), tint: "error" },
  FAILED: { label: t("objUi.failed"), tint: "error" },
  EXPIRED: { label: t("objUi.expired"), tint: "muted" },
  DRAFT: { label: t("objUi.draft"), tint: "muted" },
});

// Vue « Transferts de l'agence » (maquette R05) — réservée aux superviseurs
// opérationnels (responsable agence / super agence / manager) : suivi des
// remises prises en charge par l'agence + délégation à un guichet.
const AGENCY_TYPES = ["super_agent", "agency", "agent_admin", "agency_manager"];

export default function PaybidTransfers() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [agentType, setAgentType] = useState<string | null>(null);
  useEffect(() => {
    api.get("/agent/me", { __silent: true } as any)
      .then(({ data }) => setAgentType(data?.agent?.agent_type || data?.agent_type || null))
      .catch(() => setAgentType(null));
  }, []);
  const [list, setList] = useState<any[]>([]);
  const [cat, setCat] = useState("active");
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const { data } = await api.get("/agent/transfers", { __silent: true } as any);
      setList(data || []);
    } catch (e: any) {
      setLoadError(e?.response ? apiError(e) : "Impossible de charger les transferts. Tirez pour réessayer.");
    }
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const filtered = list.filter((t) => {
    if (cat === "all") return true;
    if (cat === "active") return ["BIDDING", "NOTIFIED", "PENDING_PAYMENT", "AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID"].includes(t.status);
    return !["BIDDING", "NOTIFIED", "PENDING_PAYMENT", "AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID", "AWAITING_ADJUSTMENT"].includes(t.status);
  });

  // Superviseurs → vue « Transferts de l'agence » (maquette R05)
  if (agentType && AGENCY_TYPES.includes(agentType)) {
    return <AgencyTransfersView styles={styles} colors={paybidColors} />;
  }

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={{ padding: spacing.lg, paddingBottom: 0 }}>
        <TText variant="title" weight="extraBold">Mes transferts</TText>
      </View>

      {/* === ITEM 2 : Section t("paybidApp.liveOffers") intégrée en haut de Transferts === */}
      <TouchableOpacity
        testID="auctions-section"
        onPress={() => router.push("/paybid/(tabs)/auctions" as any)}
        activeOpacity={0.85}
        style={styles.auctionsBanner}
      >
        <View style={[styles.icon, { backgroundColor: paybidColors.status.pending + "22" }]}>
          <Ionicons name="flash" size={22} color={paybidColors.status.pending} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <TText weight="extraBold" color={paybidColors.neutrals.textPrimary}>{t("finalBits.realtimeOffers")}</TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
            Voir les enchères ouvertes près de vous et y participer
          </TText>
        </View>
        <Ionicons name="chevron-forward" size={20} color={paybidColors.neutrals.textTertiary} />
      </TouchableOpacity>

      <View style={styles.tabsRow}>
        {CATS().map((c) => (
          <TouchableOpacity key={c.key} onPress={() => setCat(c.key)} style={[styles.tab, cat === c.key && styles.tabActive]}>
            <TText weight="bold" color={cat === c.key ? "white" : paybidColors.neutrals.textPrimary}>{c.label}</TText>
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={paybidColors.primary.base} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name={loadError ? "alert-circle-outline" : "paper-plane-outline"} size={36} color={loadError ? paybidColors.status.error : paybidColors.neutrals.textTertiary} />
            <TText color={loadError ? paybidColors.status.error : paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
              {loadError || "Aucun transfert"}
            </TText>
          </View>
        }
        renderItem={({ item }) => {
          const st = STATUS_META()[item.status] || { label: item.status, tint: "muted" as const };
          const tint = st.tint === "pending" ? paybidColors.status.pending : st.tint === "success" ? paybidColors.status.success : st.tint === "error" ? paybidColors.status.error : paybidColors.neutrals.textTertiary;
          const initials = String(item.beneficiary?.full_name || "?").trim().charAt(0).toUpperCase();
          return (
            <TouchableOpacity style={styles.card} onPress={() => router.push({ pathname: "/paybid/transfer/[id]" as any, params: { id: item.id } })} activeOpacity={0.8}>
              <View style={styles.cardTop}>
                <View style={[styles.avatar, { backgroundColor: paybidColors.overlays.primarySoft }]}>
                  <TText weight="extraBold" color={paybidColors.primary.base}>{initials}</TText>
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText weight="extraBold">{item.beneficiary?.full_name || "—"}</TText>
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                    {item.destination_city ? `${item.destination_city}, ` : ""}{countryName(item.destination_country)} · {modeLabel(item.delivery_mode)}
                  </TText>
                </View>
                <View style={[styles.statusChip, st.tint === "pending" ? { backgroundColor: paybidColors.primary.base } : { backgroundColor: tint + "1A", borderColor: tint + "55" }]}>
                  <TText variant="label" weight="extraBold" color={st.tint === "pending" ? paybidColors.accent.dark : tint}>{st.label}</TText>
                </View>
              </View>
              <View style={styles.cardBottom}>
                <View>
                  <TText variant="label" color={paybidColors.neutrals.textTertiary}>{t("paybidApp.amountToHand")}</TText>
                  <TText serif weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 19 }}>
                    {Number(item.receive_amount || 0).toLocaleString("fr-FR", { minimumFractionDigits: amountDecimals(item.destination_currency), maximumFractionDigits: amountDecimals(item.destination_currency) })} {item.destination_currency}
                  </TText>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <TText variant="label" color={paybidColors.neutrals.textTertiary}>
                    {new Date(item.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                  </TText>
                  <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
                    <TText variant="label" weight="bold" color={paybidColors.primary.base}>{t("paybidApp.detail")}</TText>
                    <Ionicons name="chevron-forward" size={12} color={paybidColors.primary.base} />
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />
      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  tabsRow: { flexDirection: "row", gap: 8, paddingHorizontal: spacing.lg, marginBottom: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border, alignItems: "center" },
  tabActive: { backgroundColor: c.accent.base, borderColor: c.accent.base },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: 12, marginBottom: 10 },
  cardTop: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  statusChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full, borderWidth: 1 },
  cardBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.neutrals.border },
  auctionsBanner: { flexDirection: "row", alignItems: "center", marginHorizontal: spacing.lg, marginBottom: spacing.md, padding: 14, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1.5, borderColor: c.status.pending + "55" },
  searchRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.full, borderWidth: 1.5, borderColor: c.neutrals.border, paddingHorizontal: 14, paddingVertical: 10 },
  empty: { alignItems: "center", padding: 40 },
});

// ────────────────────────────────────────────────────────────────────
// Vue « Transferts de l'agence » — maquette R05
// ────────────────────────────────────────────────────────────────────
function AgencyTransfersView({ styles, colors }: { styles: any; colors: typeof paybidColors }) {
  useLocale((st) => st.locale);
  const router = useRouter();
  const [tab, setTab] = useState<"payable" | "done">("payable");
  const [list, setList] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [assignFor, setAssignFor] = useState<any | null>(null);
  const [guichets, setGuichets] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await api.get("/agent/agency/transfers", { params: { tab }, __silent: true } as any);
      setList(data?.items || []);
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setRefreshing(false);
    }
  }, [tab]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const openAssign = async (item: any) => {
    setAssignFor(item);
    try {
      const { data } = await api.get("/agent/guichets", { __silent: true } as any);
      setGuichets((data?.items || []).filter((g: any) => g.active !== false));
    } catch { setGuichets([]); }
  };

  const doAssign = async (guichet: any) => {
    if (!assignFor) return;
    setBusy(true);
    try {
      await api.post(`/agent/agency/transfers/${assignFor.id}/assign`, { guichet_id: guichet.id });
      showToast(`Assigné à ${guichet.label || guichet.full_name}`, "success");
      setAssignFor(null);
      load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const filtered = list.filter((it) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const code = String(it.code || it.withdrawal_code || it.pickup_code || "");
    const sender = String(it.sender_name || it.sender?.full_name || "");
    const ben = String(it.beneficiary?.full_name || "");
    return code.toLowerCase().includes(q) || sender.toLowerCase().includes(q) || ben.toLowerCase().includes(q);
  });

  const senderName = (it: any) => it.sender_name || it.sender?.full_name || it.counterparty || "Client";
  const transferCode = (it: any) => it.code || it.withdrawal_code || it.pickup_code || null;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.neutrals.background }}>
      <WebShell background={colors.neutrals.background}>
        <View style={{ padding: spacing.lg, paddingBottom: 0 }}>
          <TText variant="title" weight="extraBold">Transferts de l'agence</TText>
          <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
            Suivi et assignation des remises à vos guichets
          </TText>
        </View>

        <View style={[styles.searchRow, { marginHorizontal: spacing.lg, marginTop: spacing.md }]}>
          <Ionicons name="search" size={16} color={colors.neutrals.textTertiary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Rechercher un code (10 car.) ou un client…"
            placeholderTextColor={colors.neutrals.textTertiary}
            style={{ flex: 1, marginLeft: 8, fontSize: 13, color: colors.neutrals.textPrimary }}
          />
        </View>

        <View style={styles.tabsRow}>
          {([["payable", `À payer (${filtered.length})`], ["done", "Terminés"]] as const).map(([k, l]) => (
            <TouchableOpacity key={k} onPress={() => setTab(k)} style={[styles.tab, tab === k && styles.tabActive]}>
              <TText weight="bold" color={tab === k ? "white" : colors.neutrals.textPrimary}>{l}</TText>
            </TouchableOpacity>
          ))}
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(i) => i.id}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="paper-plane-outline" size={36} color={colors.neutrals.textTertiary} />
              <TText color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
                {tab === "payable" ? "Aucun transfert en attente de remise." : "Aucun transfert terminé pour le moment."}
              </TText>
            </View>
          }
          renderItem={({ item }) => {
            const initials = String(item.beneficiary?.full_name || "?").trim().charAt(0).toUpperCase();
            return (
              <View style={styles.card}>
                <TouchableOpacity onPress={() => router.push({ pathname: "/paybid/transfer/[id]" as any, params: { id: item.id } })} activeOpacity={0.8}>
                  <View style={styles.cardTop}>
                    <View style={[styles.avatar, { backgroundColor: colors.overlays.primarySoft }]}>
                      <TText weight="extraBold" color={colors.primary.base}>{initials}</TText>
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <TText weight="extraBold" numberOfLines={1}>{senderName(item)} → {item.beneficiary?.full_name || "—"}</TText>
                      <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>
                        {transferCode(item) ? `Code ${transferCode(item)} · ` : ""}{countryName(item.destination_country)} → {item.destination_city || "—"}
                      </TText>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <TText weight="extraBold" color={colors.accent.base} style={{ fontSize: 15 }}>
                        {Number(item.receive_amount || 0).toLocaleString("fr-FR")} {item.destination_currency}
                      </TText>
                      <TText variant="label" weight="bold" color={tab === "payable" ? colors.primary.base : colors.status.success}>
                        {tab === "payable" ? "À payer ›" : "Terminé"}
                      </TText>
                    </View>
                  </View>
                </TouchableOpacity>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.neutrals.border }}>
                  <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
                    <Ionicons name="storefront-outline" size={14} color={colors.neutrals.textSecondary} />
                    <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginLeft: 5 }} numberOfLines={1}>
                      {item.assigned_agent_name || "Non assigné"}
                    </TText>
                  </View>
                  {tab === "payable" ? (
                    <TouchableOpacity onPress={() => openAssign(item)} style={{ backgroundColor: colors.overlays.primarySoft, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 6, flexDirection: "row", alignItems: "center" }}>
                      <Ionicons name="person-add-outline" size={12} color={colors.accent.base} />
                      <TText variant="label" weight="bold" color={colors.accent.base} style={{ marginLeft: 4 }}>Assigner guichet</TText>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          }}
        />

        {/* Modale assignation guichet */}
        <Modal visible={!!assignFor} transparent animationType="slide" onRequestClose={() => setAssignFor(null)}>
          <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" }}>
            <View style={{ backgroundColor: colors.neutrals.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.lg, maxHeight: "70%" }}>
              <TText variant="subtitle" weight="extraBold">Assigner à un guichet</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2, marginBottom: spacing.md }}>
                {assignFor ? `${Number(assignFor.receive_amount || 0).toLocaleString("fr-FR")} ${assignFor.destination_currency} · ${assignFor.beneficiary?.full_name || ""}` : ""}
              </TText>
              <ScrollView>
                {guichets.map((g) => (
                  <TouchableOpacity key={g.id} disabled={busy} onPress={() => doAssign(g)} style={[styles.row, { marginBottom: 8 }]}>
                    <View style={[styles.avatar, { backgroundColor: colors.overlays.primarySoft }]}>
                      <TText weight="extraBold" color={colors.primary.base}>{String(g.label || g.full_name || "?").charAt(0).toUpperCase()}</TText>
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <TText weight="extraBold">{g.label || g.full_name}</TText>
                      <TText variant="caption" color={colors.neutrals.textSecondary}>
                        {g.available ? "En ligne" : "Hors ligne"} · Solde {Number(g.balance || 0).toLocaleString("fr-FR")} {g.currency}
                      </TText>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
                  </TouchableOpacity>
                ))}
                {guichets.length === 0 ? (
                  <TText color={colors.neutrals.textSecondary} align="center" style={{ padding: 20 }}>Aucun guichet actif dans votre agence.</TText>
                ) : null}
              </ScrollView>
              <TouchableOpacity onPress={() => setAssignFor(null)} style={{ alignSelf: "center", paddingVertical: 10 }}>
                <TText weight="bold" color={colors.neutrals.textSecondary}>Annuler</TText>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </WebShell>
    </SafeAreaView>
  );
}
