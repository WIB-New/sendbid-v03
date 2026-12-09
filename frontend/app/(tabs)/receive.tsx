import React, { useCallback, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { api } from "../../src/api";
import { t, useLocale } from "../../src/i18n";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

// Recevoir — hub des entrées d'argent côté client (dossier D3-16).
// Le client n'initie plus de dépôt espèces : il scanne le QR généré par l'agent PayBid
// (flux réciproque D1-10→13) ou émet une demande de paiement.
const ACTIONS = [
  {
    key: "request",
    icon: "qr-code" as const,
    color: "#0EA5E9",
    title: "Demander un paiement",
    desc: "Générez un QR Code ou envoyez une demande à un contact — il paie en un tap.",
    route: "/wallet/request",
  },
  {
    key: "cashin",
    icon: "scan" as const,
    color: "#10B981",
    title: "Dépôt espèces chez un agent",
    desc: "Scannez le QR affiché par l'agent PayBid, vérifiez le montant et validez par PIN.",
    route: "/wallet/cashin-agent",
  },
  {
    key: "pickup",
    icon: "download" as const,
    color: "#F59E0B",
    title: "Retirer un transfert",
    desc: "Montrez votre code de retrait à un agent pour toucher un transfert reçu.",
    route: "/transfer/received",
  },
];

export default function Receive() {
  useLocale((s) => s.locale);
  const router = useRouter();
  const colors = useThemedColors();
  const [requests, setRequests] = useState<any[]>([]);
  const [receivedTransfers, setReceivedTransfers] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [rRes, tRes] = await Promise.all([
        api.get("/wallet/payment-requests", { params: { dir: "in" }, __silent: true } as any).catch(() => ({ data: [] })),
        api.get("/transfers/for-me", { __silent: true } as any).catch(() => ({ data: [] })),
      ]);
      const reqs = (rRes.data?.items || rRes.data || []).filter((x: any) => x.status === "PENDING");
      setRequests(reqs);
      setReceivedTransfers(tRes.data || []);
    } catch {}
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  return (
    <View style={styles.bg}>
      <LinearGradient colors={["#022a6b", "#052080"]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TText variant="title" weight="extraBold" color="white">{t("tabs.receive")}</TText>
            <TouchableOpacity testID="receive-home" onPress={() => router.push("/(tabs)" as any)} style={styles.iconBtn} hitSlop={10}>
              <Ionicons name="home-outline" size={20} color="white" />
            </TouchableOpacity>
          </View>
          <TText variant="caption" color="rgba(255,255,255,0.75)" style={{ marginTop: 8 }}>
            Demandez un paiement, validez un dépôt d'agent ou retirez un transfert.
          </TText>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView
        style={styles.card}
        contentContainerStyle={styles.cardInner}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
        showsVerticalScrollIndicator={false}
      >
        {ACTIONS.map((a) => (
          <TouchableOpacity key={a.key} testID={`receive-${a.key}`} activeOpacity={0.85} onPress={() => router.push(a.route as any)} style={styles.action}>
            <View style={[styles.actionIcon, { backgroundColor: a.color + "1A" }]}>
              <Ionicons name={a.icon} size={24} color={a.color} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText variant="body" weight="extraBold">{a.title}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 3 }}>{a.desc}</TText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
          </TouchableOpacity>
        ))}

        {receivedTransfers.length > 0 ? (
          <TouchableOpacity testID="receive-pickup-banner" activeOpacity={0.85} onPress={() => router.push("/transfer/received" as any)} style={styles.pickupBanner}>
            <View style={styles.pickupIcon}>
              <Ionicons name="cash-outline" size={20} color="white" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText weight="extraBold" color={colors.status.success}>
                {receivedTransfers.length === 1 ? "Un transfert vous attend" : `${receivedTransfers.length} transferts vous attendent`}
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>Voir mon code de retrait</TText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.status.success} />
          </TouchableOpacity>
        ) : null}

        <View style={styles.secHead}>
          <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ letterSpacing: 0.3, fontSize: 11 }}>
            DEMANDES À PAYER ({requests.length})
          </TText>
          <TouchableOpacity onPress={load} hitSlop={8}>
            <Ionicons name="refresh" size={16} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.listBox}>
          {requests.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="checkmark-done-outline" size={28} color={colors.neutrals.textTertiary} />
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>
                Aucune demande de paiement en attente
              </TText>
            </View>
          ) : requests.map((r: any, i: number) => (
            <TouchableOpacity
              key={r.id}
              testID={`receive-req-${i}`}
              onPress={() => router.push({ pathname: "/wallet/pay-request/[id]", params: { id: r.id } } as any)}
              style={[styles.reqRow, i < requests.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }]}
            >
              <View style={[styles.reqIcon, { backgroundColor: colors.overlays.primarySoft }]}>
                <Ionicons name="person-outline" size={18} color={colors.primary.base} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="semiBold">{r.requester_name || "Expéditeur"}</TText>
                <TText variant="label" color={colors.neutrals.textTertiary}>{r.note || "Demande de paiement"}</TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <TText variant="body" weight="extraBold" color={colors.primary.base}>
                  {formatMoney(r.amount || 0, r.currency || "EUR", { withCurrency: false })} {r.currency}
                </TText>
                <TText variant="label" color={colors.accent.base} weight="bold">Payer</TText>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  bg: { flex: 1, backgroundColor: "#022a6b" },
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl + 20 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  card: { flex: 1, backgroundColor: colors.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: 30 },
  action: { flexDirection: "row", alignItems: "center", backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md, marginBottom: 10 },
  actionIcon: { width: 48, height: 48, borderRadius: radii.lg, alignItems: "center", justifyContent: "center" },
  pickupBanner: { flexDirection: "row", alignItems: "center", backgroundColor: colors.overlays.successSoft, borderWidth: 1.5, borderColor: colors.status.success, borderRadius: radii.xl, padding: 12, marginTop: 4 },
  pickupIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.status.success, alignItems: "center", justifyContent: "center" },
  secHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.lg, marginBottom: 8, marginHorizontal: 4 },
  listBox: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border },
  empty: { padding: spacing.xl, alignItems: "center" },
  reqRow: { flexDirection: "row", alignItems: "center", padding: spacing.md },
  reqIcon: { width: 36, height: 36, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
})));
