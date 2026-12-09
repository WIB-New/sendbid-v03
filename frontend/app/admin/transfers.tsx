import { useSafeAreaInsets } from "react-native-safe-area-context";
import { countryName } from "../../src/utils/countryNames";
import React, { useEffect, useState } from "react";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, RefreshControl, FlatList, Modal } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { StatusChip } from "../../src/components/StatusChip";
import { api, apiError } from "../../src/api";
import { modeLabel, fmtAmount } from "../../src/txLabels";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { localeTag } from "../../src/i18n";
import { t, useLocale } from "../../src/i18n";
const STATUSES = [
  { k: "all", l: "Tous" },
  { k: "BIDDING", l: "Offre" },
  { k: "AGENT_ASSIGNED", l: "Assigné" },
  { k: "PROCESSING", l: "En cours" },
  { k: "COMPLETED", l: "Terminés" },
  { k: "FAILED", l: "Échec" },
];

export default function AdminTransfers() {
  useLocale((st) => st.locale);
  const insets = useSafeAreaInsets();
  const colors = useThemedColors();
  const [items, setItems] = useState<any[]>([]);
  const [status, setStatus] = useState("all");
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [actBusy, setActBusy] = useState(false);
  const [bids, setBids] = useState<any[]>([]);

  const loadBids = async (transferId: string) => {
    try {
      const { data } = await api.get(`/transfers/${transferId}/bids`, { __silent: true } as any);
      setBids(data || []);
    } catch { /* silencieux — le polling ne doit pas spammer de toasts */ }
  };

  // Flux d'offres en direct : rafraîchi toutes les 4s tant que la fiche est ouverte
  useEffect(() => {
    setBids([]);
    if (!selected) return;
    loadBids(selected.id);
    const iv = setInterval(() => loadBids(selected.id), 4000);
    return () => clearInterval(iv);
  }, [selected?.id]);

  const overrideStatus = async (newStatus: string) => {
    if (actBusy) return;
    if (!overrideReason.trim()) { showToast(t("adminOps.reasonRequired"), "error"); return; }
    setActBusy(true);
    try {
      await api.post("/admin-ops/transfer/override-status", {
        transfer_id: selected.id,
        new_status: newStatus,
        reason: overrideReason.trim(),
      });
      showToast(t("adminOps.statusForced", { status: newStatus }), "success");
      setSelected(null);
      setOverrideReason("");
      load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setActBusy(false);
    }
  };

  const load = async () => {
    setRefreshing(true);
    try {
      const params: any = { limit: 100 };
      if (status !== "all") params.status = status;
      const { data } = await api.get("/admin/transfers", { params, __silent: true } as any);
      setItems(data.items || []);
    } catch (e: any) { showToast(apiError(e), "error"); }
    setRefreshing(false);
  };
  useEffect(() => { load(); }, [status]);

  return (
    <Screen title="Transferts" back scroll={false}>
      <View style={styles.chipRow}>
        {STATUSES.map((s) => (
          <TouchableOpacity key={s.k} onPress={() => setStatus(s.k)} style={[styles.chip, status === s.k && styles.chipActive]}>
            <TText variant="label" weight="bold" color={status === s.k ? "white" : colors.neutrals.textPrimary}>{s.l}</TText>
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={<View style={{ alignItems: "center", padding: spacing.xxxl }}><TText color={colors.neutrals.textSecondary}>{t("clean.noTransfer")}</TText></View>}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => setSelected(item)} style={styles.row}>
            <View style={styles.icon}><Ionicons name="swap-horizontal" size={18} color={colors.primary.base} /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="semiBold">{countryName(item.destination_country)} • {modeLabel(item.delivery_mode)}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>Bénéficiaire : {item.beneficiary?.full_name || "\u2014"}</TText>
              <View style={{ marginTop: 4 }}><StatusChip status={item.status} /></View>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <TText weight="extraBold">{Number(item.send_amount || 0).toFixed(2)} EUR</TText>
              <TText variant="caption" color={colors.neutrals.textTertiary}>{fmtAmount(Number(item.receive_amount || 0), item.destination_currency)} {item.destination_currency}</TText>
            </View>
          </TouchableOpacity>
        )}
      />

      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)}>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setSelected(null)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            {selected ? (
              <>
                <TText variant="subtitle" weight="extraBold">Transfert {selected.id.slice(0, 8)}…</TText>
                <View style={{ marginTop: spacing.md, gap: 4 }}>
                  <KV l="Statut" v={selected.status} />
                  <KV l="Montant envoi" v={`${Number(selected.send_amount || 0).toFixed(2)} EUR`} />
                  <KV l="Montant reçu" v={`${fmtAmount(Number(selected.receive_amount || 0), selected.destination_currency)} ${selected.destination_currency}`} />
                  <KV l="Frais" v={`${Number(selected.fee_amount || 0).toFixed(2)} EUR (${Number(selected.fee_percent || 0).toFixed(2)}%)`} />
                  <KV l="Destination" v={countryName(selected.destination_country)} />
                  <KV l="Livraison" v={modeLabel(selected.delivery_mode)} />
                  <KV l="Bénéficiaire" v={selected.beneficiary?.full_name || "\u2014"} />
                  <KV l="Agent" v={selected.winning_agent_id ? selected.winning_agent_id.slice(0, 8) + "\u2026" : "\u2014"} />
                  <KV l={t("tpl.createdOn")} v={new Date(selected.created_at).toLocaleString(localeTag())} />
                  <KV l="Round enchère" v={String(selected.auction_round || "—")} />
                </View>
                {/* Enchères en direct — offres des agents triées par frais croissants */}
                <View style={{ marginTop: spacing.md }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
                    <Ionicons name="hammer-outline" size={16} color={colors.primary.base} />
                    <TText variant="label" weight="bold">Offres agents ({bids.length}){selected.status === "BIDDING" ? " — LIVE" : ""}</TText>
                  </View>
                  {bids.length === 0 ? (
                    <TText variant="caption" color={colors.neutrals.textTertiary}>{t("adminOps.noOffer")}</TText>
                  ) : bids.slice(0, 10).map((b, i) => (
                    <View key={b.id || i} style={[styles.bidRow, i === 0 && styles.bidBest]}>
                      <View style={{ flex: 1 }}>
                        <TText variant="caption" weight="semiBold">{b.agent_name || "Agent"}{b.same_city ? " · même ville" : ""}</TText>
                        <TText variant="caption" color={colors.neutrals.textTertiary}>
                          Tour {b.round || 1} · {b.bid_fee_percent}% · ETA {b.eta_minutes || "—"} min{b.manual ? t("tpl.realOffer") : " · auto"}
                        </TText>
                      </View>
                      <TText variant="label" weight="extraBold" color={i === 0 ? colors.status.success : colors.neutrals.textPrimary}>
                        {b.commission?.client_fee_amount != null ? `${Number(b.commission.client_fee_amount).toFixed(2)}` : `${b.bid_fee_percent}%`}
                      </TText>
                    </View>
                  ))}
                </View>
                <View style={{ marginTop: spacing.md, gap: 8 }}>
                  <Input
                    label="Motif d'intervention"
                    value={overrideReason}
                    onChangeText={setOverrideReason}
                    icon="create-outline"
                    placeholder={t("adminOps.reasonPh")}
                  />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button
                      title="Forcer COMPLETED"
                      icon="checkmark-done"
                      loading={actBusy}
                      onPress={() => overrideStatus("COMPLETED")}
                      style={{ flex: 1, backgroundColor: colors.status.success }}
                    />
                    <Button
                      title="Geler"
                      icon="snow-outline"
                      loading={actBusy}
                      onPress={() => overrideStatus("FROZEN")}
                      variant="outline"
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Annuler"
                      icon="close"
                      loading={actBusy}
                      onPress={() => overrideStatus("CANCELLED")}
                      style={{ flex: 1, backgroundColor: colors.status.error }}
                    />
                  </View>
                </View>
              </>
            ) : null}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </Screen>
  );
}

function KV({ l, v }: { l: string; v: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{l}</TText>
      <TText variant="caption" weight="bold">{v}</TText>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: spacing.md },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.full, backgroundColor: colors.neutrals.surface, borderWidth: 1, borderColor: colors.neutrals.border },
  chipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "90%" },
  bidRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingHorizontal: 8, borderRadius: radii.md, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 4 },
  bidBest: { borderColor: colors.status.success, backgroundColor: colors.overlays?.primarySoft || "#F0F9F4" },
})));
