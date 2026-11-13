import React, { useCallback, useState } from "react";
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView, Image } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { FlooMoneyCard } from "../../src/components/FlooMoneyCard";
import { SendBidLogo } from "../../src/components/Logo";
import { StatusChip } from "../../src/components/StatusChip";

import { useAuth } from "../../src/store";
import { txLabel, modeLabel } from "../../src/txLabels";
import { KycPopup } from "../../src/components/KycPopup";
import { api } from "../../src/api";
import { t, useLocale } from "../../src/i18n";
import { colors, spacing, radii } from "../../src/theme";
import { useThemeTokens } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

const SERVICES = [
  { key: "sbtag", labelKey: "services.sbtag", icon: "qr-code-outline" as const, route: "/sbtag" },
  { key: "ben", labelKey: "services.beneficiaries", icon: "people-outline" as const, route: "/beneficiaries" },
  { key: "pm", labelKey: "services.paymentMethods", icon: "card-outline" as const, route: "/payment-methods" },
  { key: "kyc", labelKey: "services.kyc", icon: "shield-checkmark-outline" as const, route: "/kyc" },
  { key: "support", labelKey: "services.support", icon: "help-circle-outline" as const, route: "/support" },
  { key: "limits", labelKey: "services.transferLimits", icon: "speedometer-outline" as const, route: "/limits" },
  { key: "caps", labelKey: "services.paymentCaps", icon: "lock-closed-outline" as const, route: "/payment-caps" },
];

export default function Home() {
  // Abonnement Zustand pour forcer un re-render à chaque changement de locale
  useLocale((s) => s.locale);
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const refreshMe = useAuth((s) => s.refreshMe);
  const router = useRouter();
  const { tokens } = useThemeTokens();
  const colors = tokens;
  const styles = makeStyles(tokens);

  const [operations, setOperations] = useState<any[]>([]);
  const [receivedTransfers, setReceivedTransfers] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Note : le rappel de vérification est géré globalement par
  // VerificationReminder (cf. app/_layout.tsx) — popup quotidien non bloquant.

  const load = useCallback(async () => {
    setRefreshing(true);
    await refreshMe();
    try {
      const [tRes, wRes, nRes] = await Promise.all([
        api.get("/transfers", { params: { limit: 5 } }).catch(() => ({ data: [] })),
        api.get("/wallet/transactions").catch(() => ({ data: [] })),
        api.get("/notifications").catch(() => ({ data: [] })),
      ]);
      const tx = (tRes.data || []).map((t: any) => ({
        id: t.id,
        kind: "transfer",
        title: `Transfert ${t.beneficiary?.full_name || ""}`.trim(),
        subtitle: `${t.destination_country || ""} • ${modeLabel(t.delivery_mode)}`,
        status: t.status,
        amount: -Math.abs(t.send_amount || 0),
        currency: t.send_currency || wallet?.currency || "EUR",
        ts: t.created_at || Date.now(),
        icon: "paper-plane-outline",
        route: `/transfer/${t.id}`,
      }));
      const wh = (wRes.data || []).slice(0, 5).map((w: any) => ({
        id: w.id || `${w.created_at}-${w.amount}`,
        kind: "wallet",
        title: txLabel(w),
        subtitle: w.method || w.note || w.status || "Portefeuille",
        amount: Number(w.amount || 0),
        currency: w.currency || "EUR",
        ts: w.created_at || Date.now(),
        icon: w.amount >= 0 ? "arrow-down-circle-outline" : "arrow-up-circle-outline",
        route: `/wallet/op/${w.id}`,
      }));
      const merged = [...tx, ...wh].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime()).slice(0, 5);
      setOperations(merged);
      setUnread((nRes.data || []).filter((x: any) => !x.read).length);
      api.get("/transfers/for-me").then((r) => setReceivedTransfers(r.data || [])).catch(() => {});
    } catch {}
    setRefreshing(false);
  }, [refreshMe]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  if (!user) return null;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: tokens.neutrals.background }}>
      <KycPopup userId={user.id} kycTier={user.kyc_tier} />
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        // @ts-ignore — inset clavier auto (iOS 13+ / Android)
        automaticallyAdjustKeyboardInsets
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity testID="home-avatar" style={styles.avatar} onPress={() => router.push("/(tabs)/profile")}>
            {user.avatar_url ? <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} /> : <Ionicons name="person" size={20} color={colors.primary.base} />}
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 12, flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <TText variant="caption" color={colors.neutrals.textSecondary}>{t("home.hello")}</TText>
              <TText variant="subtitle" weight="extraBold">{user.full_name.split(" ")[0]}</TText>
              <TText variant="label" color={colors.primary.base} weight="bold" style={{ marginTop: 2 }}>@{user.profile_id}</TText>
            </View>
            <SendBidLogo size={40} />
          </View>
          <TouchableOpacity testID="home-notifications" onPress={() => router.push("/notifications")} style={styles.notifBtn}>
            <Ionicons name="notifications-outline" size={22} color={colors.neutrals.textPrimary} />
            {unread > 0 ? (
              <View style={styles.badge}>
                <TText variant="label" weight="bold" color="white">{unread > 9 ? "9+" : unread}</TText>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>

        {/* Portefeuille card */}
        <View style={{ marginTop: spacing.lg }}>
          <FlooMoneyCard balance={wallet?.balance ?? 0} currency={wallet?.currency ?? "EUR"} fullName={user.full_name} profileId={user.profile_id} compact />
        </View>

        {/* 3 quick wallet actions */}
        <View style={styles.walletQuickRow}>
          <TouchableOpacity testID="home-recharge" onPress={() => router.push("/wallet/recharge" as any)} style={styles.walletQuickBtn}>
            <View style={[styles.walletQuickIcon, { backgroundColor: colors.accent.base }]}>
              <Ionicons name="add-circle" size={22} color="white" />
            </View>
            <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>{t("home.addMoney")}</TText>
          </TouchableOpacity>
          <TouchableOpacity testID="home-withdraw" onPress={() => router.push("/wallet/withdraw" as any)} style={styles.walletQuickBtn}>
            <View style={[styles.walletQuickIcon, { backgroundColor: colors.primary.base }]}>
              <Ionicons name="arrow-down-circle" size={22} color="white" />
            </View>
            <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>{t("home.withdraw")}</TText>
          </TouchableOpacity>
          <TouchableOpacity testID="home-send" onPress={() => router.push("/wallet/p2p" as any)} style={styles.walletQuickBtn}>
            <View style={[styles.walletQuickIcon, { backgroundColor: colors.status.pending }]}>
              <Ionicons name="paper-plane" size={22} color="white" />
            </View>
            <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>{t("home.send")}</TText>
          </TouchableOpacity>
          <TouchableOpacity testID="home-receive" onPress={() => router.push("/(tabs)/receive" as any)} style={styles.walletQuickBtn}>
            <View style={[styles.walletQuickIcon, { backgroundColor: "#0EA5E9" }]}>
              <Ionicons name="qr-code" size={22} color="white" />
            </View>
            <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>{t("tabs.receive")}</TText>
          </TouchableOpacity>
        </View>

        {/* === Bannière "Transfert reçu" — argent qui m'attend chez un agent === */}
        {receivedTransfers.length > 0 ? (
          <TouchableOpacity
            testID="home-received-banner"
            activeOpacity={0.85}
            onPress={() => router.push("/transfer/received" as any)}
            style={{
              marginTop: 6, flexDirection: "row", alignItems: "center",
              backgroundColor: colors.overlays.successSoft,
              borderWidth: 1.5, borderColor: colors.status.success,
              borderRadius: radii.xl, padding: 12,
            }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.status.success, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="cash-outline" size={20} color="white" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText weight="extraBold" color={colors.status.success}>
                {receivedTransfers.length === 1 ? "Vous avez un transfert en attente" : `Vous avez ${receivedTransfers.length} transferts en attente`}
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>
                Voir mon code de retrait
              </TText>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.status.success} />
          </TouchableOpacity>
        ) : null}

        {/* === CTA "Nouveau transfert" — ouvre le parcours en 3 étapes === */}
        <TouchableOpacity
          testID="home-new-transfer-toggle"
          activeOpacity={0.85}
          onPress={() => router.push("/transfer/new" as any)}
          style={{ marginTop: 5 }}
        >
          <LinearGradient
            colors={[colors.accent.base, colors.accent.dark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.newTransferCta}
          >
            <View style={styles.newTransferIcon}>
              <SendBidLogo size={28} withBackground />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="extraBold" color="white">{t("home.newTransfer")}</TText>
              <TText variant="caption" color="rgba(255,255,255,0.92)">
                {t("home.newTransferSubtitle")}
              </TText>
            </View>
            <View style={styles.arrowCircle}>
              <Ionicons name="chevron-forward" size={22} color="white" />
            </View>
          </LinearGradient>
        </TouchableOpacity>

        {/* Dernières opérations */}
        <View style={{ marginTop: spacing.xl }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <TText variant="caption" weight="bold" style={{ fontSize: 12 }}>Mes dernières opérations</TText>
            <TouchableOpacity testID="home-see-all" onPress={() => router.push("/operations" as any)}>
              <TText variant="caption" weight="bold" color={colors.primary.base}>Voir plus</TText>
            </TouchableOpacity>
          </View>
          {operations.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="diamond-outline" size={36} color={colors.neutrals.textTertiary} />
              <TText variant="body" color={colors.neutrals.textSecondary} style={{ marginTop: 8 }}>Aucune opération pour l&apos;instant</TText>
            </View>
          ) : (
            operations.slice(0, 3).map((op) => (
              <TouchableOpacity key={`${op.kind}-${op.id}`} testID={`op-${op.id}`} style={styles.txRow} onPress={() => router.push(op.route as any)} activeOpacity={0.7}>
                <View style={styles.txIcon}><Ionicons name={op.icon as any} size={18} color={colors.primary.base} /></View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="body" weight="semiBold" numberOfLines={1}>{op.title}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>{op.subtitle}</TText>
                  {op.status ? <View style={{ marginTop: 4 }}><StatusChip status={op.status} /></View> : null}
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <TText variant="body" weight="bold" color={op.amount >= 0 ? colors.status.success : colors.status.error}>
                    {op.amount >= 0 ? "+" : ""}{formatMoney(op.amount, op.currency, { withCurrency: false })} {op.currency}
                  </TText>
                  <TText variant="label" color={colors.neutrals.textTertiary}>{new Date(op.ts).toLocaleDateString("fr-FR")}</TText>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* === Services — raccourcis compacts === */}
        <View style={{ marginTop: spacing.xl }}>
          <TText variant="caption" weight="bold" style={{ fontSize: 12, marginBottom: 10 }}>Services</TText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {SERVICES.map((s) => (
              <TouchableOpacity
                key={s.key}
                testID={`home-service-${s.key}`}
                onPress={() => router.push(s.route as any)}
                activeOpacity={0.7}
                style={styles.serviceShortcut}
              >
                <View style={styles.serviceShortcutIcon}>
                  <Ionicons name={s.icon} size={20} color={colors.primary.base} />
                </View>
                <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }} numberOfLines={2}>{t(s.labelKey)}</TText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

      </ScrollView>

      {/* Le rappel de vérification quotidien est géré par
          VerificationReminder (voir app/_layout.tsx). */}
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 48, height: 48, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%", height: "100%" },
  notifBtn: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center", marginLeft: 10 },
  badge: { position: "absolute", top: 6, right: 6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.status.error, alignItems: "center", justifyContent: "center" },

  walletQuickRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 5, borderRadius: radii.xl, paddingVertical: 2, paddingHorizontal: 8 },
  walletQuickBtn: { flex: 1, alignItems: "center", backgroundColor: "transparent", paddingVertical: 2, borderRadius: radii.lg },
  walletQuickIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },

  // CTA Nouveau transfert
  newTransferCta: { flexDirection: "row", alignItems: "center", padding: 16, borderRadius: radii.xl, shadowColor: c.primary.base, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  newTransferIcon: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center" },
  arrowCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center" },

  serviceShortcut: { alignItems: "center", width: 72 },
  serviceShortcutIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },

  svcRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, padding: 12, borderRadius: radii.lg, borderWidth: 1.5, borderColor: c.neutrals.border, marginBottom: 8 },
  svcRowActiveGreen: { borderColor: c.accent.base, backgroundColor: c.accent.base + "12" },
  svcRowActiveOrange: { borderColor: c.status.pending, backgroundColor: c.status.pending + "12" },
  svcCard: {
    flex: 1,
    backgroundColor: c.neutrals.surface,
    paddingVertical: 12, paddingHorizontal: 8,
    borderRadius: radii.lg, borderWidth: 1.5, borderColor: c.neutrals.border,
    alignItems: "center", justifyContent: "flex-start",
    minHeight: 120,
  },
  svcCardActiveGreen: { borderColor: c.accent.base, backgroundColor: c.accent.base + "12" },
  svcCardActiveOrange: { borderColor: c.status.pending, backgroundColor: c.status.pending + "12" },
  svcIcon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  tagPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.full },

  // Empty / TX
  empty: { alignItems: "center", paddingVertical: spacing.xxl, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 12 },
  txRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, padding: 12, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 8 },
  txIcon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
});
