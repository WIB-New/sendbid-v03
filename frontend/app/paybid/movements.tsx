/**
 * /paybid/movements.tsx — Liste COMPLÈTE des mouvements de caisse (item 4).
 *
 * Page accessible depuis /paybid/(tabs)/account.tsx via "Voir tout".
 * Permet de consulter TOUS les mouvements (pas seulement les 5 derniers).
 * Chaque ligne est cliquable et ouvre une modale détail.
 */
import React, { useCallback, useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import CenteredModal from "../../src/components/CenteredModal";
import { api, apiError } from "../../src/api";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { formatMoney, ccy } from "../../src/utils/money";
import { useThemedPaybidColors } from "../../src/themeContext";
import WebShell from "../../src/components/WebShell";
import { localeTag } from "../../src/i18n";

type Movement = {
  id: string;
  type?: string;
  movement_type?: string;
  amount_signed?: number;
  amount?: number;
  currency?: string;
  created_at?: string;
  note?: string;
  reference?: string;
  agent_id?: string;
};

const MOVEMENT_LABELS: Record<string, string> = {
  declare: "Déclaration d'espèces",
  cashin: "Encaissement",
  cashout: "Paiement transfert",
  payout: "Remise bénéficiaire",
  recharge: "Recharge",
  replenishment: "Réapprovisionnement",
  settlement: "Règlement siège",
  commission: "Commission",
  transfer: "Transfert",
};
const movementLabel = (m: Movement) =>
  MOVEMENT_LABELS[String(m?.type || m?.movement_type || "").toLowerCase()]
  || String(m?.type || m?.movement_type || "Opération").replace(/_/g, " ");

export default function PaybidMovements() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [items, setItems] = useState<Movement[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Movement | null>(null);
  const [filter, setFilter] = useState<"all" | "in" | "out">("all");
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<"all" | "today" | "7d" | "30d">("all");

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const r = await api.get("/agent/float/movements?limit=200");
      setItems(r.data?.items || r.data || []);
    } catch (e: any) {
      setError(e?.response ? apiError(e) : "Impossible de charger les mouvements. Tirez pour réessayer.");
    } finally { setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // Période : début de journée / 7 jours / 30 jours glissants (maquette : chips)
  const periodStart = period === "all" ? null
    : period === "today" ? new Date(new Date().setHours(0, 0, 0, 0)).getTime()
    : Date.now() - (period === "7d" ? 7 : 30) * 86400000;
  const q = query.trim().toLowerCase();
  const filtered = items.filter((m) => {
    if (periodStart != null) {
      const ts = m.created_at ? new Date(m.created_at).getTime() : NaN;
      if (!Number.isFinite(ts) || ts < periodStart) return false;
    }
    if (filter !== "all") {
      const sign = Number(m.amount_signed ?? m.amount ?? 0);
      if (filter === "in" ? sign < 0 : sign >= 0) return false;
    }
    if (q) {
      const blob = `${movementLabel(m)} ${m.note || ""} ${m.reference || ""} ${(m as any).agent_name || ""}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 6 }}>
          <TText variant="title" weight="extraBold">Historique caisse</TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{filtered.length} mouvements</TText>
        </View>
      </View>

      {/* Recherche (maquette : loupe + champ) */}
      <View style={styles.searchRow}>
        <Ionicons name="search" size={16} color={paybidColors.neutrals.textTertiary} />
        <TextInput
          testID="movements-search"
          value={query}
          onChangeText={setQuery}
          placeholder="Rechercher (type, référence, note, guichet…)"
          placeholderTextColor={paybidColors.neutrals.textTertiary}
          style={{ flex: 1, marginLeft: 8, paddingVertical: 0, color: paybidColors.neutrals.textPrimary, fontWeight: "600", fontSize: 13 }}
        />
        {query ? (
          <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
            <Ionicons name="close-circle" size={16} color={paybidColors.neutrals.textTertiary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Période (maquette : chips Tout / Aujourd'hui / 7 j / 30 j) */}
      <View style={styles.filterRow}>
        {([["all", "Tout"], ["today", "Aujourd'hui"], ["7d", "7 jours"], ["30d", "30 jours"]] as const).map(([k, l]) => (
          <TouchableOpacity key={k} onPress={() => setPeriod(k)} style={[styles.chip, period === k && { backgroundColor: paybidColors.primary.base, borderColor: paybidColors.primary.base }]}>
            <TText variant="caption" weight="extraBold" color={period === k ? "white" : paybidColors.neutrals.textPrimary}>{l}</TText>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.filterRow}>
        {(["all", "in", "out"] as const).map((k) => (
          <TouchableOpacity key={k} onPress={() => setFilter(k)} style={[styles.chip, filter === k && { backgroundColor: paybidColors.accent.base, borderColor: paybidColors.accent.base }]}>
            <TText variant="caption" weight="extraBold" color={filter === k ? "white" : paybidColors.neutrals.textPrimary}>
              {k === "all" ? "Tous" : k === "in" ? "Entrées ↓" : "Sorties ↑"}
            </TText>
          </TouchableOpacity>
        ))}
      </View>

      {/* Totaux période (maquette : deux cartes) — sur l'ensemble filtré */}
      {filtered.length > 0 ? (
        <View style={styles.totalsRow}>
          <View style={styles.totalCard}>
            <TText variant="label" color={paybidColors.neutrals.textSecondary}>{t("pbOps.totalEntries")}</TText>
            <TText serif weight="extraBold" style={{ fontSize: 18, marginTop: 4 }}>
              +{filtered.filter((m) => Number(m.amount_signed ?? m.amount ?? 0) >= 0).reduce((s, m) => s + Math.abs(Number(m.amount_signed ?? m.amount ?? 0)), 0).toLocaleString(localeTag())}
            </TText>
          </View>
          <View style={styles.totalCard}>
            <TText variant="label" color={paybidColors.neutrals.textSecondary}>Total sorties</TText>
            <TText serif weight="extraBold" style={{ fontSize: 18, marginTop: 4 }}>
              −{filtered.filter((m) => Number(m.amount_signed ?? m.amount ?? 0) < 0).reduce((s, m) => s + Math.abs(Number(m.amount_signed ?? m.amount ?? 0)), 0).toLocaleString(localeTag())}
            </TText>
          </View>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={{ padding: spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
        {error ? (
          <View style={{ padding: 16, borderRadius: 12, backgroundColor: paybidColors.overlays.errorSoft, borderWidth: 1, borderColor: paybidColors.status.error, flexDirection: "row", alignItems: "center" }}>
            <Ionicons name="alert-circle" size={18} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{error}</TText>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="file-tray-outline" size={42} color={paybidColors.neutrals.textTertiary} />
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 8 }}>{t("clean.noMovement")}</TText>
          </View>
        ) : (
          filtered.map((m) => {
            const sign = Number(m.amount_signed ?? m.amount ?? 0);
            return (
              <TouchableOpacity key={m.id} onPress={() => setDetail(m)} style={styles.row} activeOpacity={0.7}>
                <View style={[styles.iconWrap, { backgroundColor: sign >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
                  <Ionicons name={sign >= 0 ? "arrow-down" : "arrow-up"} size={18} color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText weight="semiBold">
                    {movementLabel(m)}
                  </TText>
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                    {m.created_at ? new Date(m.created_at).toLocaleString(localeTag(), { dateStyle: "short", timeStyle: "short" }) : "—"}
                  </TText>
                </View>
                <TText weight="extraBold" color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} style={{ fontSize: 13 }}>
                  {sign >= 0 ? "+" : ""}{formatMoney(Math.abs(sign), m.currency || "XOF")}
                </TText>
                <Ionicons name="chevron-forward" size={14} color={paybidColors.neutrals.textTertiary} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <CenteredModal visible={!!detail} onClose={() => setDetail(null)} colors={paybidColors}>
        {detail ? (
          <View style={{ alignItems: "center" }}>
            <TText variant="body" weight="extraBold" style={{ marginBottom: 12 }}>{t("paybidApp.movementDetail")}</TText>
            <View style={[styles.iconWrap, { width: 56, height: 56, borderRadius: 28, alignSelf: "center", marginBottom: 12, backgroundColor: Number(detail.amount_signed ?? 0) >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
              <Ionicons name={Number(detail.amount_signed ?? 0) >= 0 ? "arrow-down" : "arrow-up"} size={28} color={Number(detail.amount_signed ?? 0) >= 0 ? paybidColors.status.success : paybidColors.status.error} />
            </View>
            <TText weight="extraBold" align="center" style={{ fontSize: 24 }} color={Number(detail.amount_signed ?? 0) >= 0 ? paybidColors.status.success : paybidColors.status.error}>
              {Number(detail.amount_signed ?? 0) >= 0 ? "+" : ""}{formatMoney(Math.abs(Number(detail.amount_signed ?? detail.amount ?? 0)), detail.currency || "XOF")}
            </TText>
            <View style={{ marginTop: 16, width: "100%" }}>
              <DetailLine label="Type" value={movementLabel(detail)} />
              <DetailLine label="Date" value={detail.created_at ? new Date(detail.created_at).toLocaleString(localeTag(), { dateStyle: "long", timeStyle: "short" }) : "—"} />
              <DetailLine label="Devise" value={ccy(detail.currency) || "—"} />
              {detail.reference ? <DetailLine label={t("finalBits.reference")} value={detail.reference} mono /> : null}
              {detail.note ? <DetailLine label="Note" value={detail.note} /> : null}
              <DetailLine label="ID" value={detail.id} mono />
            </View>
          </View>
        ) : null}
      </CenteredModal>
      </WebShell>
    </SafeAreaView>
  );
}

function DetailLine({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }}>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{label}</TText>
      <TText weight="semiBold" style={[{ flexShrink: 1, textAlign: "right", marginLeft: 8 }, mono ? { fontVariant: ["tabular-nums"] } : null]} numberOfLines={2}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  filterRow: { flexDirection: "row", paddingHorizontal: spacing.lg, marginTop: 10, gap: 8 },
  searchRow: { flexDirection: "row", alignItems: "center", marginHorizontal: spacing.lg, marginTop: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: 12, paddingVertical: 10 },
  totalsRow: { flexDirection: "row", gap: 10, paddingHorizontal: spacing.lg, marginTop: 12 },
  totalCard: { flex: 1, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, padding: 14 },
  chip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1, borderColor: c.neutrals.border, backgroundColor: c.neutrals.surface },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 8, borderWidth: 1, borderColor: c.neutrals.border },
  iconWrap: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: 40 },
});
