import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView, Image, Modal, FlatList, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { SendBidLogo } from "../../src/components/Logo";
import { StatusChip } from "../../src/components/StatusChip";
import { Button } from "../../src/components/Button";

import { useAuth, useDraft } from "../../src/store";
import { txLabel, modeLabel, amountDecimals, fmtRate } from "../../src/txLabels";
import { VerificationBanners } from "../../src/components/VerificationBanners";
import { api } from "../../src/api";
import { t, useLocale } from "../../src/i18n";
import { flagEmoji } from "../../src/utils/dialCodes";
import { CountryFlag } from "../../src/components/CountryFlag";
import { showToast } from "../../src/toastBus";
import { colors, spacing, radii } from "../../src/theme";
import { useThemeTokens } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

type Corridor = {
  country_code: string;
  country_name: string;
  currency: string;
  flag: string;
  fx_rate_eur: number;
  fx_margin_percent: number;
  fx_fixed: boolean;
  fee_percent_min: number;
  fee_percent_max: number;
  delivery_modes: string[];
  agents_count: number;
};

const MIN_SEND_AMOUNTS: Record<string, number> = {
  EUR: 5, USD: 5, GBP: 5, CHF: 5, CAD: 5,
  XAF: 500, XOF: 500, NGN: 2000, GHS: 50,
  KES: 500, MAD: 50, TZS: 10000, UGX: 15000,
  RWF: 5000, DOP: 250, INR: 400,
};

export default function Home() {
  // Abonnement Zustand pour forcer un re-render à chaque changement de locale
  useLocale((s) => s.locale);
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const refreshMe = useAuth((s) => s.refreshMe);
  const setDraft = useDraft((s) => s.setDraft);
  const router = useRouter();
  const { tokens } = useThemeTokens();
  const colors = tokens;
  const styles = makeStyles(tokens);
  const walletCcy = wallet?.currency || "EUR";

  const [operations, setOperations] = useState<any[]>([]);
  const [receivedTransfers, setReceivedTransfers] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // === Envoi direct (SF-SB-06) — pays + montant + conversion sur l'accueil ===
  const [corridors, setCorridors] = useState<Corridor[]>([]);
  const [country, setCountry] = useState<Corridor | null>(null);
  const [showCountry, setShowCountry] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [sendAmountStr, setSendAmountStr] = useState("");
  const [fxRate, setFxRate] = useState<number | null>(null);
  const [fxLoading, setFxLoading] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    await refreshMe();
    try {
      const [tRes, wRes, nRes, cRes] = await Promise.all([
        api.get("/transfers", { params: { limit: 5 } }).catch(() => ({ data: [] })),
        api.get("/wallet/transactions").catch(() => ({ data: [] })),
        api.get("/notifications").catch(() => ({ data: [] })),
        api.get("/corridors").catch(() => ({ data: { corridors: [] } })),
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
      const list: Corridor[] = cRes.data?.corridors || [];
      setCorridors(list);
      // Mise à jour fonctionnelle : ne présélectionne le 1er pays que si
      // l'utilisateur n'en a pas déjà choisi un (évite le reset à chaque
      // auto-refresh — la closure lisait `country` figé à null).
      if (list.length) setCountry((prev) => prev ?? list[0]);
      api.get("/transfers/for-me").then((r) => setReceivedTransfers(r.data || [])).catch(() => {});
    } catch {}
    setRefreshing(false);
  }, [refreshMe]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  // Taux croisé serveur : walletCcy → devise destination (même logique que transfer/new)
  useEffect(() => {
    if (!country) { setFxRate(null); return; }
    let alive = true;
    setFxLoading(true);
    setFxRate(null);
    api.get("/transfers/fx-rate", { params: { from_currency: walletCcy, to_currency: country.currency } })
      .then((r) => { if (alive) setFxRate(Number(r.data?.rate) || null); })
      .catch(() => { if (alive) setFxRate(null); })
      .finally(() => { if (alive) setFxLoading(false); });
    return () => { alive = false; };
  }, [country?.country_code, walletCcy]);

  const sendAmt = parseFloat(String(sendAmountStr).replace(",", ".")) || 0;
  const receiveAmt = sendAmt > 0 && fxRate ? sendAmt * fxRate : 0;
  const insufficient = !!wallet && sendAmt > 0 && wallet.balance < sendAmt;
  const minSend = MIN_SEND_AMOUNTS[walletCcy] ?? 1;

  const goSend = () => {
    if (!country) return showToast("Sélectionnez un pays de destination.", "error");
    if (!fxRate || fxRate <= 0) return showToast("Taux de change indisponible. Réessayez.", "error");
    if (sendAmt <= 0) return showToast("Saisissez un montant à envoyer.", "error");
    if (sendAmt < minSend) return showToast(`Le montant minimum d'envoi est de ${minSend} ${walletCcy}.`, "error");
    if (insufficient) return showToast("Solde insuffisant — rechargez votre portefeuille.", "error");
    // Pré-remplit le brouillon : l'écran /transfer/new reprend pays, montant
    // et taux — il ne reste au client que le bénéficiaire, le mode et les frais.
    setDraft({
      destination_country: country.country_code,
      destination_country_name: country.country_name,
      destination_currency: country.currency,
      send_amount: sendAmt,
      receive_amount: receiveAmt,
      fx_rate: fxRate,
      fx_fixed: country.fx_fixed,
      send_currency: walletCcy,
      delivery_mode: country.delivery_modes?.[0] || "cash",
    });
    router.push("/transfer/new" as any);
  };

  const filteredCorridors = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return corridors;
    return corridors.filter((c) => c.country_name.toLowerCase().includes(q) || c.country_code.toLowerCase().includes(q));
  }, [corridors, countrySearch]);

  if (!user) return null;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: tokens.neutrals.background }}>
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
            </View>
            <SendBidLogo size={40} />
          </View>
          <TouchableOpacity testID="home-profile-qr" accessibilityLabel="Mon QR SendBid" onPress={() => router.push("/sbtag")} style={styles.notifBtn}>
            <Ionicons name="qr-code-outline" size={22} color={colors.primary.base} />
          </TouchableOpacity>
          <TouchableOpacity testID="home-notifications" onPress={() => router.push("/notifications")} style={styles.notifBtn}>
            <Ionicons name="notifications-outline" size={22} color={colors.neutrals.textPrimary} />
            {unread > 0 ? (
              <View style={styles.badge}>
                <TText variant="label" weight="bold" color="white">{unread > 9 ? "9+" : unread}</TText>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>

        {/* Alertes de vérification — bandeaux en haut de page qui défilent
            avec le contenu (remplacent les pop-ups automatiques). */}
        <View style={{ marginTop: spacing.md }}>
          <VerificationBanners />
        </View>

        {/* === Bannière "Transfert reçu" === */}
        {receivedTransfers.length > 0 ? (
          <TouchableOpacity
            testID="home-received-banner"
            activeOpacity={0.85}
            onPress={() => router.push("/transfer/received" as any)}
            style={{
              marginTop: spacing.md, flexDirection: "row", alignItems: "center",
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

        {/* === CARTE ENVOI DIRECT — le cœur de l'accueil (SF-SB-06) === */}
        <View style={styles.sendCard}>
          <TText variant="body" weight="extraBold">Envoyer de l'argent</TText>

          {/* Pays de destination — sélecteur dédié au-dessus des montants */}
          <TouchableOpacity testID="home-send-country" style={styles.countrySelector} onPress={() => setShowCountry(true)}>
            <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
              {country ? <CountryFlag code={country.country_code} size={20} /> : null}
              <TText weight="semiBold" color={country ? colors.neutrals.textPrimary : colors.neutrals.textTertiary} style={{ marginLeft: country ? 8 : 0 }}>
                {country ? country.country_name : "Pays de destination"}
              </TText>
            </View>
            <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
          </TouchableOpacity>

          {/* Deux boîtes côte à côte : envoi ↔ réception (maquette V3) */}
          <View style={{ flexDirection: "row", alignItems: "stretch", marginTop: spacing.sm }}>
            {/* Vous envoyez — devise du wallet */}
            <View style={[styles.amountCard, { flex: 1 }]}>
              <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                Vous envoyez · {walletCcy}
              </TText>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                <TextInput
                  testID="home-send-amount"
                  value={sendAmountStr}
                  onChangeText={setSendAmountStr}
                  keyboardType="decimal-pad"
                  placeholder="0,00"
                  placeholderTextColor={colors.neutrals.textTertiary}
                  style={[styles.amountInput, { color: insufficient ? colors.status.error : colors.neutrals.textPrimary }]}
                />
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <CountryFlag currency={walletCcy} size={20} />
                  <Ionicons name="chevron-down" size={14} color={colors.neutrals.textSecondary} style={{ marginLeft: 4 }} />
                </View>
              </View>
            </View>

            {/* Swap central */}
            <View style={{ width: 40, alignItems: "center", justifyContent: "center" }}>
              <View style={styles.swapIcon}>
                <Ionicons name="swap-vertical" size={16} color="white" />
              </View>
            </View>

            {/* Bénéficiaire — pays + devise destination */}
            <TouchableOpacity
              testID="home-send-country"
              style={[styles.amountCard, { flex: 1 }]}
              onPress={() => setShowCountry(true)}
              activeOpacity={0.75}
            >
              <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                Bénéficiaire · {country?.currency || "—"}
              </TText>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 8 }}>
                <TText weight="extraBold" numberOfLines={1}
                  color={receiveAmt > 0 ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}
                  style={{ flex: 1, fontSize: 20 }}>
                  {receiveAmt > 0 ? formatMoney(receiveAmt, country?.currency || "", { withCurrency: false }) : "—"}
                </TText>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  {country ? (
                    <>
                      <TText variant="label" weight="bold" color={colors.primary.base} style={{ marginRight: 4 }}>
                        {country.currency}
                      </TText>
                      <CountryFlag code={country.country_code} size={20} />
                    </>
                  ) : null}
                  <Ionicons name="chevron-down" size={14} color={colors.neutrals.textSecondary} style={{ marginLeft: 4 }} />
                </View>
              </View>
            </TouchableOpacity>
          </View>

          {/* Taux de change */}
          <View style={styles.fxBox}>
            <Ionicons name="refresh" size={14} color={colors.primary.base} />
            <TText variant="caption" weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
              {country
                ? fxLoading
                  ? "Chargement du taux…"
                  : fxRate
                    ? `1 ${walletCcy} = ${fmtRate(fxRate)} ${country.currency}${country.fx_fixed ? " • parité fixe" : ""}`
                    : "Taux indisponible"
                : "Sélectionnez un pays de destination"}
            </TText>
          </View>

          {insufficient ? (
            <View style={styles.insufficientRow}>
              <Ionicons name="alert-circle" size={14} color={colors.status.error} />
              <TText variant="caption" color={colors.status.error} style={{ marginLeft: 6, flex: 1 }}>
                Solde insuffisant — rechargez votre portefeuille
              </TText>
              <TouchableOpacity onPress={() => router.push("/wallet/recharge" as any)}>
                <TText variant="caption" weight="extraBold" color={colors.primary.base}>Recharger</TText>
              </TouchableOpacity>
            </View>
          ) : null}

          <Button
            testID="home-send-cta"
            title="Envoyer de l'argent"
            icon="paper-plane"
            onPress={goSend}
            disabled={!country || sendAmt <= 0}
            style={{ marginTop: spacing.md, borderRadius: radii.xl }}
          />
        </View>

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

      </ScrollView>

      {/* === Sélecteur de pays === */}
      <Modal visible={showCountry} transparent animationType="slide" onRequestClose={() => setShowCountry(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <TText variant="subtitle" weight="extraBold">Pays de destination</TText>
              <TouchableOpacity onPress={() => setShowCountry(false)}>
                <Ionicons name="close" size={22} color={colors.neutrals.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={16} color={colors.neutrals.textTertiary} />
              <TextInput
                value={countrySearch}
                onChangeText={setCountrySearch}
                placeholder="Rechercher un pays"
                placeholderTextColor={colors.neutrals.textTertiary}
                style={styles.searchInput}
              />
            </View>
            <FlatList
              data={filteredCorridors}
              keyExtractor={(c) => c.country_code}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item: c }) => (
                <TouchableOpacity
                  style={styles.countryRow}
                  onPress={() => { setCountry(c); setShowCountry(false); setCountrySearch(""); }}
                >
                  <CountryFlag code={c.country_code} size={22} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText weight="semiBold">{c.country_name}</TText>
                    <TText variant="label" color={colors.neutrals.textSecondary}>{c.currency}</TText>
                  </View>
                  {country?.country_code === c.country_code ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary.base} />
                  ) : null}
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ paddingVertical: 20 }}>
                  Aucun pays disponible
                </TText>
              }
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center" },
  avatar: { width: 48, height: 48, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImg: { width: "100%", height: "100%" },
  notifBtn: { width: 44, height: 44, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center", marginLeft: 10 },
  badge: { position: "absolute", top: 6, right: 6, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.status.error, alignItems: "center", justifyContent: "center" },
  balancePill: {
    flexDirection: "row", alignItems: "center", marginTop: spacing.lg,
    backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border,
    borderRadius: radii.lg, paddingVertical: 10, paddingHorizontal: 14,
  },

  // === Carte envoi direct ===
  sendCard: {
    marginTop: spacing.md,
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: c.neutrals.border,
    padding: spacing.lg,
  },
  amountCard: {
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
  },
  countrySelector: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderWidth: 1.5, borderColor: c.neutrals.border, borderRadius: radii.lg,
    paddingVertical: 12, paddingHorizontal: 14, marginTop: spacing.md,
  },
  amountBox: {
    borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg,
    paddingVertical: 10, paddingHorizontal: 14,
  },
  amountRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  amountInput: { flex: 1, fontSize: 22, fontWeight: "800", paddingVertical: 2 },
  receiveValue: { flex: 1, fontSize: 22 },
  swapIconRow: { alignItems: "center", marginVertical: -8, zIndex: 2 },
  swapIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: c.neutrals.surface },
  fxBox: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },
  insufficientRow: { flexDirection: "row", alignItems: "center", marginTop: spacing.sm },

  walletQuickRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 5, borderRadius: radii.xl, paddingVertical: 2, paddingHorizontal: 8 },
  walletQuickBtn: { flex: 1, alignItems: "center", backgroundColor: "transparent", paddingVertical: 2, borderRadius: radii.lg },
  walletQuickIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },

  empty: { alignItems: "center", paddingVertical: spacing.xxl, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 12 },
  txRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, padding: 12, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 8 },
  txIcon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },

  // Modal pays
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "75%", paddingBottom: spacing.xl },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.md },
  searchBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 12, paddingVertical: 8, marginBottom: spacing.sm },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: c.neutrals.textPrimary, paddingVertical: 4 },
  countryRow: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
