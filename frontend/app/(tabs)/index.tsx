import React, { useCallback, useEffect, useState } from "react";
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView, Image, Modal, FlatList, TextInput, KeyboardAvoidingView, Platform } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { FlooMoneyCard } from "../../src/components/FlooMoneyCard";
import { SendBidLogo } from "../../src/components/Logo";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { StatusChip } from "../../src/components/StatusChip";

import { useAuth } from "../../src/store";
import { txLabel, amountDecimals, fmtRate } from "../../src/txLabels";
import { KycPopup } from "../../src/components/KycPopup";
import { api } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { flagEmoji } from "../../src/utils/dialCodes";
import { t, useLocale } from "../../src/i18n";
import { colors, spacing, radii } from "../../src/theme";
import { useThemeTokens } from "../../src/themeContext";

type Corridor = {
  country_code: string;
  country_name: string;
  flag: string;
  currency: string;
  fx_rate_eur: number;
  fx_fixed: boolean;
  delivery_modes: string[];
  capital?: string;
};

const DELIVERY_MODES = [
  { key: "cash", labelKey: "delivery.cash", icon: "cash-outline" as const },
  { key: "bank", labelKey: "delivery.bank", icon: "business-outline" as const },
  { key: "momo", labelKey: "delivery.momo", icon: "phone-portrait-outline" as const },
];

const SERVICES = [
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

  // \"Nouveau transfert\" — Étape 1 inline (déroulée par la flèche ↓)
  const [transferOpen, setTransferOpen] = useState(false);
  const [corridors, setCorridors] = useState<Corridor[]>([]);
  const [country, setCountry] = useState<Corridor | null>(null);
  const [showCountry, setShowCountry] = useState(false);
  const [search, setSearch] = useState("");
  const [sendAmountStr, setSendAmountStr] = useState("");
  const [receiveAmountStr, setReceiveAmountStr] = useState("");
  const [feeInput, setFeeInput] = useState("1");
  const [mode, setMode] = useState("cash");
  const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
  const [benQuery, setBenQuery] = useState("");
  const [selectedBen, setSelectedBen] = useState<any>(null);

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
        subtitle: `${t.destination_country || ""} • ${(t.delivery_mode || "").toUpperCase()}`,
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

  useEffect(() => {
    api.get("/corridors").then((r) => {
      const list: Corridor[] = r.data?.corridors || [];
      setCorridors(list);
      // Pas de pays présélectionné — le client choisit librement le pays du bénéficiaire
    }).catch(() => {});
    api.get("/beneficiaries").then((r) => setBeneficiaries(r.data || [])).catch(() => {});
  }, []);

  // Devise d'envoi = devise locale du portefeuille (ex. XAF pour un compte CM)
  const walletCcy = wallet?.currency || "EUR";
  // Taux croisé serveur (walletCcy → devise destination). null = pas encore chargé.
  const [fxRate, setFxRate] = useState<number | null>(null);

  useEffect(() => {
    if (!country) { setFxRate(null); return; }
    let alive = true;
    api.get("/transfers/fx-rate", { params: { from_currency: walletCcy, to_currency: country.currency } })
      .then((r) => { if (alive) setFxRate(Number(r.data?.rate) || null); })
      .catch(() => { if (alive) setFxRate(walletCcy === "EUR" ? country.fx_rate_eur : null); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country?.country_code, walletCcy]);

  // Taux effectif : serveur en priorité, fallback corridor (wallet EUR uniquement)
  const effRate = fxRate ?? (country && walletCcy === "EUR" ? country.fx_rate_eur : 0);

  // Recompute the non-edited amount when rate/mode/inputs change
  useEffect(() => {
    if (!country || !effRate) return;
    const s = parseFloat(String(sendAmountStr || "0").replace(",", ".")) || 0;
    setReceiveAmountStr(s > 0 ? (s * effRate).toFixed(amountDecimals(country.currency)) : "");
  }, [country, sendAmountStr, effRate]);

  // Beneficiary suggestions (dynamic prefix search)
  // (Hook placé AVANT le retour conditionnel `if (!user)` pour respecter rules-of-hooks)
  const benSuggestions = React.useMemo(() => {
    const q = (benQuery || "").trim().toLowerCase();
    if (!q) return [] as any[];
    return beneficiaries
      .filter((b: any) => {
        const name = String(b.full_name || "").toLowerCase();
        const first = String(b.first_name || "").toLowerCase();
        const last = String(b.last_name || "").toLowerCase();
        return name.includes(q) || first.startsWith(q) || last.startsWith(q);
      })
      .slice(0, 8);
  }, [benQuery, beneficiaries]);

  if (!user) return null;

  const sendAmt = parseFloat(sendAmountStr || "0") || 0;
  const feePercent = parseFloat(feeInput.replace(",", ".")) || 0;
  const feeAmount = sendAmt * feePercent / 100;

  const continueTransfer = () => {
    if (!country) return showToast("Sélectionnez le pays du bénéficiaire.", "error");
    if (sendAmt <= 0) return showToast("Saisissez un montant valide.", "error");
    if (mode === "cash" && (feePercent < 0.5 || feePercent > 10)) return showToast("Les frais doivent être compris entre 0,5 % et 10 %.", "error");
    if (!selectedBen) return showToast("Sélectionnez un bénéficiaire avant de continuer.", "error");
    router.push({
      pathname: "/transfer/new",
      params: { beneficiary_id: selectedBen.id, send_amount: String(sendAmt), fee_percent: String(feePercent), mode },
    });
  };

  const filtered = corridors.filter((c) => !search || c.country_name.toLowerCase().includes(search.toLowerCase()) || c.country_code.toLowerCase().includes(search.toLowerCase()));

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

        {/* === CTA "Nouveau transfert" — flèche ↓ qui déroule l'étape 1 inline === */}
        <TouchableOpacity
          testID="home-new-transfer-toggle"
          activeOpacity={0.85}
          onPress={() => setTransferOpen((v) => !v)}
          style={{ marginTop: 5 }}
        >
          <LinearGradient
            colors={transferOpen ? [colors.primary.base, colors.primary.dark] : [colors.accent.base, colors.accent.dark]}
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
                {transferOpen ? t("home.collapseForm") : t("home.newTransferSubtitle")}
              </TText>
            </View>
            <View style={styles.arrowCircle}>
              <Ionicons name={transferOpen ? "chevron-up" : "chevron-down"} size={22} color="white" />
            </View>
          </LinearGradient>
        </TouchableOpacity>

        {/* === Étape 1 (inline) === */}
        {transferOpen ? (
          <View style={styles.transferForm}>
            {/* Pays bénéficiaire */}
            <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
              {t("home.benefCountry")}
            </TText>
            <TouchableOpacity testID="home-tr-country" style={styles.selector} onPress={() => setShowCountry(true)}>
              <TText weight="semiBold">{country ? `${country.flag} ${country.country_name}` : t("home.selectCountry")}</TText>
              <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
            </TouchableOpacity>

            {/* === Combien voulez-vous envoyer ? === */}
            <TText variant="body" weight="extraBold" style={{ marginTop: spacing.md }}>
              {t("home.howMuchToSend")}
            </TText>
            <View style={styles.amountsRow}>
              <View style={styles.amountBoxHalf}>
                <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginBottom: 4 }}>
                  Vous envoyez
                </TText>
                <View style={styles.amountInner}>
                  <Input
                    testID="home-tr-send"
                    value={sendAmountStr}
                    onChangeText={(v) => setSendAmountStr(v)}
                    keyboardType="decimal-pad"
                    style={{ marginBottom: 0 } as any}
                  />
                  <View style={styles.currencyChip}>
                    <TText variant="caption" weight="extraBold">{walletCcy}</TText>
                  </View>
                </View>
              </View>

              <View style={styles.amountBoxHalf}>
                <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginBottom: 4 }}>
                  Le bénéficiaire reçoit
                </TText>
                <View style={styles.amountInner}>
                  <View
                    testID="home-tr-receive"
                    style={[styles.receiveDisplay, { marginBottom: 0 }]}
                  >
                    <TText variant="body" weight="semiBold">{receiveAmountStr || "—"}</TText>
                  </View>
                  <View style={styles.currencyChip}>
                    <TText variant="caption" weight="extraBold">{country?.currency || "—"}</TText>
                  </View>
                </View>
              </View>
            </View>
            <View style={styles.fxBox}>
              <Ionicons name="swap-horizontal" size={14} color={colors.primary.base} />
              <TText variant="caption" weight="semiBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
                1 {walletCcy} = {fmtRate(effRate || 0)} {country?.currency} {country?.fx_fixed ? "• parité fixe" : "• taux variable"}
              </TText>
            </View>

            {/* === Mode de remise === */}
            <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg }}>
              Comment voulez-vous que le bénéficiaire reçoive l&apos;argent ?
            </TText>
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
              {DELIVERY_MODES.map((m) => {
                const supported = !country || country.delivery_modes.includes(m.key);
                const active = mode === m.key && supported;
                return (
                  <TouchableOpacity
                    key={m.key}
                    testID={`home-tr-mode-${m.key}`}
                    disabled={!supported}
                    style={[
                      styles.modeChip,
                      active && { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
                      !supported && { opacity: 0.4 },
                    ]}
                    onPress={() => setMode(m.key)}
                  >
                    <Ionicons name={m.icon} size={16} color={active ? "white" : colors.primary.base} />
                    <TText variant="label" weight="bold" color={active ? "white" : colors.neutrals.textPrimary} style={{ marginLeft: 4 }}>
                      {t(m.labelKey)}
                    </TText>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* === Frais du transfert — affiché uniquement pour la remise en espèces === */}
            {mode === "cash" ? (
              <View style={styles.feeSection}>
                <View style={{ flex: 1 }}>
                  <TText variant="body" weight="extraBold">Frais du transfert</TText>
                  <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>Pourcentage accepté : de 0,5 % à 10 %</TText>
                </View>
                <View style={styles.feeInputRow}>
                  <View style={styles.feeControl}>
                    <TextInput
                      testID="home-fee-custom"
                      value={feeInput}
                      onChangeText={(value) => setFeeInput(value.replace(/[^0-9.,]/g, ""))}
                      keyboardType="decimal-pad"
                      style={[styles.feeTextInput, { color: colors.neutrals.textPrimary }]}
                      placeholder="1"
                      placeholderTextColor={colors.neutrals.textTertiary}
                    />
                    <View style={styles.percentBox}>
                      <TText variant="body" weight="extraBold" color={colors.primary.base}>%</TText>
                    </View>
                  </View>
                </View>
                <View style={styles.feePreview}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>Frais à payer</TText>
                  <TText variant="body" weight="extraBold" color={colors.primary.base}>{feeAmount.toFixed(2)} {walletCcy}</TText>
                </View>
                {(feePercent < 0.5 || feePercent > 10) ? (
                  <TText variant="label" color={colors.status.error} style={{ marginTop: 6 }}>Le pourcentage doit être compris entre 0,5 % et 10 %.</TText>
                ) : null}
              </View>
            ) : null}

            {/* === Bénéficiaire (recherche dynamique) === */}
            <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg }}>
              À qui voulez-vous envoyer de l&apos;argent ?
            </TText>
            {selectedBen ? (
              <View style={styles.selectedBenRow}>
                <View style={styles.benAvatar}>
                  <TText weight="extraBold" color="white">{(selectedBen.full_name || "?").charAt(0).toUpperCase()}</TText>
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="body" weight="extraBold">{selectedBen.full_name}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>
                    {selectedBen.country}{selectedBen.city ? ` · ${selectedBen.city}` : ""} {selectedBen.relation ? `· ${selectedBen.relation}` : ""}
                  </TText>
                </View>
                <TouchableOpacity onPress={() => { setSelectedBen(null); setBenQuery(""); }} style={styles.clearBtn}>
                  <Ionicons name="close" size={16} color={colors.neutrals.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ marginTop: 8 }}>
                <Input
                  testID="home-tr-ben-search"
                  value={benQuery}
                  onChangeText={setBenQuery}
                  placeholder="Tapez le nom ou prénom du bénéficiaire…"
                  icon="search-outline"
                  style={{ marginBottom: 0 } as any}
                />
                {benQuery.trim().length > 0 ? (
                  <View style={styles.suggestBox}>
                    {benSuggestions.length === 0 ? (
                      <View style={{ padding: spacing.md }}>
                        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 8 }}>
                          Aucun bénéficiaire trouvé pour « {benQuery} ».
                        </TText>
                        <TouchableOpacity
                          testID="home-tr-ben-create"
                          style={styles.createBenBtn}
                          onPress={() => router.push("/beneficiaries/add" as any)}
                        >
                          <Ionicons name="person-add" size={16} color="white" />
                          <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 6 }}>
                            Créer un bénéficiaire
                          </TText>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      benSuggestions.map((b: any, idx: number) => (
                        <TouchableOpacity
                          key={b.id}
                          testID={`home-tr-ben-${b.id}`}
                          onPress={() => { setSelectedBen(b); setBenQuery(""); }}
                          style={[styles.suggestRow, idx < benSuggestions.length - 1 && styles.suggestRowSep]}
                        >
                          <View style={styles.benAvatarSm}>
                            <TText variant="caption" weight="extraBold" color="white">{(b.full_name || "?").charAt(0).toUpperCase()}</TText>
                          </View>
                          <View style={{ flex: 1, marginLeft: 10 }}>
                            <TText variant="body" weight="semiBold">{b.full_name}</TText>
                            <TText variant="label" color={colors.neutrals.textSecondary}>
                              {b.country}{b.city ? ` · ${b.city}` : ""}{b.default_delivery_mode ? ` · ${String(b.default_delivery_mode).toUpperCase()}` : ""}
                            </TText>
                          </View>
                          <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
                        </TouchableOpacity>
                      ))
                    )}
                  </View>
                ) : null}
              </View>
            )}


            {/* CTA Continuer */}
            <Button
              testID="home-tr-continue"
              title="Continuer"
              icon="arrow-forward"
              onPress={continueTransfer}
              disabled={!country || !selectedBen || sendAmt <= 0}
              style={{ marginTop: spacing.lg }}
            />
          </View>
        ) : null}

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
                    {op.amount >= 0 ? "+" : ""}{op.amount.toFixed(2)} {op.currency}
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

      {/* Country picker */}
      <Modal visible={showCountry} transparent animationType="slide" onRequestClose={() => setShowCountry(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowCountry(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.modalSheetTall}>
            <TText variant="subtitle" weight="bold">Pays de destination</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 12 }}>{corridors.length} pays disponibles</TText>
            <Input testID="home-country-search" value={search} onChangeText={setSearch} placeholder="Rechercher…" icon="search-outline" />
            <FlatList
              data={filtered}
              keyExtractor={(i) => i.country_code}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <TouchableOpacity testID={`home-country-${item.country_code}`} style={styles.modalRow} onPress={() => { setCountry(item); setShowCountry(false); setSearch(""); }}>
                  {/* v2 — drapeau en élément séparé, fontSize 22, fallback flagEmoji robuste sur toutes plateformes */}
                  <TText style={{ fontSize: 22, marginRight: 10 }}>{item.flag || flagEmoji(item.country_code)}</TText>
                  <View style={{ flex: 1 }}>
                    <TText weight="semiBold">{item.country_name}</TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>{item.capital || "—"} • {item.currency}</TText>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              )}
            />
          </TouchableOpacity>
        </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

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

  // Form
  transferForm: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 8 },
  selector: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: c.neutrals.background, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: spacing.lg, height: 52 },
  amountsRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  amountBoxHalf: { flex: 1 },
  amountInner: { flexDirection: "row", alignItems: "center", gap: 6 },
  receiveDisplay: {
    flex: 1,
    height: 56,
    borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.xl,
    backgroundColor: c.neutrals.surface,
    paddingHorizontal: spacing.lg,
    flexDirection: "row", alignItems: "center",
  },
  serviceShortcut: { alignItems: "center", width: 72 },
  serviceShortcutIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  currencyChip: { backgroundColor: c.overlays.primarySoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, marginBottom: 12 },
  fxBox: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, padding: 10, borderRadius: radii.lg, marginTop: 4 },
  feeSection: { marginTop: spacing.md, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.xl, padding: spacing.md },
  feeInputRow: { marginTop: 10 },
  feeControl: { height: 50, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, backgroundColor: c.neutrals.background, paddingRight: 6, overflow: "hidden" },
  feeTextInput: { flex: 1, minWidth: 0, height: "100%", paddingHorizontal: 14, fontSize: 17, fontWeight: "700" },
  percentBox: { width: 42, height: 38, borderRadius: radii.md, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.primary.base + "33", backgroundColor: c.overlays.primarySoft },
  feePreview: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: c.overlays.primarySoft, borderRadius: radii.lg, padding: 9, marginTop: 8 },
  modeChip: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 6, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },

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

  selectedBenRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, borderRadius: radii.xl, borderWidth: 1.5, borderColor: c.primary.base, padding: 10, marginTop: 8 },
  benAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  benAvatarSm: { width: 32, height: 32, borderRadius: 16, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center" },
  clearBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: c.neutrals.surface, alignItems: "center", justifyContent: "center" },
  suggestBox: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 6, overflow: "hidden" },
  suggestRow: { flexDirection: "row", alignItems: "center", padding: 10 },
  suggestRowSep: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  createBenBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.primary.base, paddingVertical: 10, borderRadius: radii.full, alignSelf: "flex-start", paddingHorizontal: 14 },

  // Empty / TX
  empty: { alignItems: "center", paddingVertical: spacing.xxl, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 12 },
  txRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, padding: 12, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginTop: 8 },
  txIcon: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },


  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "75%" },
  modalSheetTall: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, height: "85%" },
  modalRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
