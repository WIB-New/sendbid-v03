import React, { useCallback, useRef, useState } from "react";
import { View, StyleSheet, TouchableOpacity, RefreshControl, FlatList } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { StatusChip } from "../src/components/StatusChip";
import { api } from "../src/api";
import { txLabel, modeLabel } from "../src/txLabels";
import { formatMoney } from "../src/utils/money";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";

type Op = {
  id: string;
  kind: "transfer" | "wallet";
  title: string;
  subtitle: string;
  status?: string;
  amount: number;
  currency: string;
  ts: string | number;
  icon: string;
  route: string;
};

const FILTERS = [
  { key: "all", label: "Tout" },
  { key: "transfer", label: "Transferts" },
  { key: "wallet", label: "Portefeuille" },
] as const;

export default function Operations() {
  const colors = useThemedColors();
  const router = useRouter();
  const [operations, setOperations] = useState<Op[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Transferts chargés une fois (souvent peu nombreux) — le wallet, lui,
  // est paginé en scroll infini : l'écran ne charge jamais tout d'un coup.
  const transfersRef = useRef<Op[]>([]);

  const mapWallet = (w: any): Op => ({
    id: w.id || `${w.created_at}-${w.amount}`,
    kind: "wallet" as const,
    title: txLabel(w),
    // Bénéficiaire/expéditeur en priorité (P2P, retraits…) — le nom de la
    // contrepartie compte plus pour l'utilisateur que la note technique.
    subtitle: w.counterparty || w.description || w.note || w.method || "Portefeuille",
    // Les écritures instantanées (p2p, recharge…) n'ont pas de status en base :
    // l'entrée journal n'existe que si le mouvement est commité → COMPLETED.
    status: w.status || "COMPLETED",
    amount: Number(w.amount || 0),
    currency: w.currency || "EUR",
    ts: w.created_at || Date.now(),
    icon: w.amount >= 0 ? "arrow-down-circle-outline" : "arrow-up-circle-outline",
    route: `/wallet/op/${w.id}`,
  });
  const mergeSort = (items: Op[]) => [...items].sort(
    (a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [tRes, wRes] = await Promise.all([
        api.get("/transfers").catch(() => ({ data: [] })),
        api.get("/wallet/transactions", { params: { page: 1 } }).catch(() => ({ data: [] })),
      ]);
      const tx = (tRes.data || []).map((t: any) => ({
        id: t.id,
        kind: "transfer" as const,
        title: `Transfert ${t.beneficiary?.full_name || ""}`.trim(),
        subtitle: `${t.destination_country || ""} • ${modeLabel(t.delivery_mode)}`,
        status: t.status,
        amount: -Math.abs(t.send_amount || 0),
        currency: t.send_currency || "EUR",
        ts: t.created_at || Date.now(),
        icon: "paper-plane-outline",
        route: `/transfer/${t.id}`,
      }));
      transfersRef.current = tx;
      const walletItems = (wRes.data?.items || (Array.isArray(wRes.data) ? wRes.data : [])).map(mapWallet);
      setHasMore(!!wRes.data?.has_more);
      setPage(1);
      setOperations(mergeSort([...tx, ...walletItems]));
    } catch {}
    setRefreshing(false);
  }, []);

  // Scroll infini : la page suivante du wallet arrive quand on atteint le bas.
  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const { data } = await api.get("/wallet/transactions", { params: { page: page + 1 } });
      if (data?.items?.length) {
        const more = data.items.map(mapWallet);
        setOperations((prev) => mergeSort([...prev, ...more]));
        setPage(page + 1);
        setHasMore(!!data.has_more);
      } else {
        setHasMore(false);
      }
    } catch {}
    setLoadingMore(false);
  };

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const filtered = filter === "all" ? operations : operations.filter((o) => o.kind === filter);

  return (
    <Screen title="Mes opérations" back hero>
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            testID={`ops-filter-${f.key}`}
            style={[styles.filterBtn, filter === f.key && { backgroundColor: colors.primary.base }]}
            onPress={() => setFilter(f.key)}
            activeOpacity={0.7}
          >
            <TText variant="label" weight="bold" color={filter === f.key ? "white" : colors.neutrals.textSecondary}>
              {f.label}
            </TText>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(o) => `${o.kind}-${o.id}`}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? (
          <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ padding: 12 }}>Chargement…</TText>
        ) : null}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="diamond-outline" size={40} color={colors.neutrals.textTertiary} />
            <TText variant="body" color={colors.neutrals.textSecondary} style={{ marginTop: 8 }}>
              Aucune opération à afficher
            </TText>
          </View>
        }
        renderItem={({ item: op }) => (
          <TouchableOpacity
            testID={`op-${op.id}`}
            style={styles.txRow}
            onPress={() => router.push(op.route as any)}
            activeOpacity={0.7}
          >
            <View style={styles.txIcon}>
              <Ionicons name={op.icon as any} size={18} color={colors.primary.base} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText variant="body" weight="semiBold" numberOfLines={1}>{op.title}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>{op.subtitle}</TText>
              {op.status ? <View style={{ marginTop: 4 }}><StatusChip status={op.status} /></View> : null}
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <TText variant="body" weight="bold" color={op.amount >= 0 ? colors.status.success : colors.status.error}>
                {Number(op.amount || 0) >= 0 ? "+" : ""}{formatMoney(op.amount, op.currency, { withCurrency: false })} {op.currency}
              </TText>
              <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 4 }}>
                {new Date(op.ts).toLocaleDateString("fr-FR")} {new Date(op.ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
              </TText>
            </View>
          </TouchableOpacity>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", gap: 8, marginBottom: spacing.md },
  filterBtn: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: radii.full,
    backgroundColor: colors.neutrals.surface, borderWidth: 1, borderColor: colors.neutrals.border,
  },
  txRow: {
    flexDirection: "row", alignItems: "center", backgroundColor: colors.neutrals.surface,
    padding: 12, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border, marginTop: 8,
  },
  txIcon: {
    width: 40, height: 40, borderRadius: radii.full,
    backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center",
  },
  empty: { alignItems: "center", paddingVertical: spacing.xxxl },
});
