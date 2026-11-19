import React, { useCallback, useEffect, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, InteractionManager } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../../src/hooks/useAutoRefresh";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { t, useLocale } from "../../src/i18n";
import { useAuth } from "../../src/store";
import { txLabel } from "../../src/txLabels";
import { StatusChip } from "../../src/components/StatusChip";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { formatMoney } from "../../src/utils/money";

// Devises ouvrables par l'utilisateur (cohérent avec preferences.tsx)
const CURRENCIES = [
  "EUR", "USD", "GBP", "CHF", "CAD", "AUD", "JPY", "CNY",
  "XOF", "XAF", "MAD", "TND", "DZD", "EGP", "NGN", "GHS", "KES",
  "ZAR", "RWF", "UGX", "TZS", "ETB", "MWK", "MZN", "AOA", "CDF",
  "SLL", "GMD", "GNF", "MGA", "MUR", "BIF",
];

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

  // ── Multi-devises ──
  const wallets: any[] = (wallet as any)?.wallets?.length ? (wallet as any).wallets : (wallet ? [wallet] : []);
  const [selCcy, setSelCcy] = useState<string>(wallet?.currency || "EUR");
  useEffect(() => { if (wallet?.currency) setSelCcy(wallet.currency); }, [wallet?.currency]);
  const selWallet = wallets.find((w) => w.currency === selCcy) || wallets[0] || wallet;
  const [addCurModal, setAddCurModal] = useState(false);
  const [convModal, setConvModal] = useState(false);
  const [convFrom, setConvFrom] = useState("");
  const [convTo, setConvTo] = useState("");
  const [convAmount, setConvAmount] = useState("");
  const [convQuote, setConvQuote] = useState<any>(null);
  const [convErr, setConvErr] = useState<string | null>(null);
  const [convPinModal, setConvPinModal] = useState(false);
  const [convBusy, setConvBusy] = useState(false);

  const openConvert = () => {
    // Présélectionne le wallet affiché comme source ; l'utilisateur peut
    // en choisir un autre dans la modale (source explicite = sens clair).
    setConvFrom(selWallet?.currency || "");
    setConvTo(""); setConvQuote(null); setConvErr(null); setConvAmount("");
    setConvModal(true);
  };

  const openAddCurrency = async (ccy: string) => {
    try {
      await api.post("/wallet/open", { currency: ccy });
      await refreshMe();
      setAddCurModal(false);
      setSelCcy(ccy);
      showToast(`Portefeuille ${ccy} ouvert`, "success");
    } catch (e: any) { showToast(apiError(e), "error"); }
  };

  const fetchQuote = async () => {
    const amt = parseFloat(convAmount || "0");
    if (!amt || !convTo || !convFrom || convTo === convFrom) { setConvQuote(null); return; }
    setConvBusy(true); setConvErr(null);
    try {
      const { data } = await api.get("/wallet/convert-quote", {
        params: { from_: convFrom, to: convTo, amount: amt },
      });
      setConvQuote(data);
    } catch (e: any) { setConvQuote(null); setConvErr(apiError(e)); }
    finally { setConvBusy(false); }
  };

  const doConvert = async (pin?: string, transactionToken?: string) => {
    const amt = parseFloat(convAmount || "0");
    setConvErr(null);
    try {
      await api.post("/wallet/convert", {
        from_currency: convFrom, to_currency: convTo,
        amount: amt, pin: pin || undefined, transaction_token: transactionToken,
      });
      await refreshMe();
      setConvPinModal(false); setConvModal(false);
      setConvQuote(null); setConvAmount(""); setConvTo("");
      setSelCcy(convTo);
      showToast(t("wallet.convert") + " ✓", "success");
    } catch (e: any) {
      const msg = apiError(e);
      setConvErr(msg); showToast(msg, "error");
    }
  };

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
          {/* Sélecteur multi-devises : un chip par portefeuille + ajout/conversion */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.ccyRow} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
            {wallets.map((w: any) => {
              const on = selCcy === w.currency;
              const fg = on ? "#022a6b" : "white";
              const dim = on ? "rgba(2,42,107,0.65)" : "rgba(255,255,255,0.75)";
              return (
              <TouchableOpacity key={w.currency} testID={`ccy-${w.currency}`} onPress={() => setSelCcy(w.currency)}
                style={[styles.ccyChip, on && styles.ccyChipActive]}>
                <TText variant="label" weight="extraBold" color={fg}>{w.currency}</TText>
                <TText variant="caption" weight="semiBold" color={dim} style={{ marginTop: 1 }}>
                  {formatMoney(w.balance || 0, w.currency, { withCurrency: false })}
                </TText>
              </TouchableOpacity>
              );
            })}
            <TouchableOpacity testID="ccy-add" onPress={() => setAddCurModal(true)} style={styles.ccyChipGhost}>
              <Ionicons name="add" size={15} color="white" />
            </TouchableOpacity>
            <TouchableOpacity testID="ccy-convert" onPress={openConvert} style={styles.ccyChipGhost}>
              <Ionicons name="swap-horizontal" size={15} color="white" />
            </TouchableOpacity>
          </ScrollView>

          <View style={styles.balanceBox}>
            <TText variant="label" color="rgba(255,255,255,0.75)" style={{ letterSpacing: 1 }}>
              {selWallet?.is_primary === false ? t("wallet.foreignWallet").replace("{ccy}", selWallet?.currency || "") : t("wallet.mainBalance")}
            </TText>
            <TText variant="display" weight="extraBold" color="white" style={{ marginTop: 4 }}>
              {formatMoney(selWallet?.balance || 0, selWallet?.currency || "EUR")}
            </TText>
            <View style={styles.walletRow}>
              <Ionicons name="wallet" size={14} color="rgba(255,255,255,0.75)" />
              <TText variant="label" color="rgba(255,255,255,0.75)" style={{ marginLeft: 4 }}>
                {t("wallet.multiCurrency")}
              </TText>
            </View>
            {(wallet as any)?.preferred_currency && (wallet as any)?.preferred_estimate != null ? (
              <TText variant="caption" color="rgba(255,255,255,0.75)" style={{ marginTop: 4 }}>
                ≈ {formatMoney((wallet as any).preferred_estimate, (wallet as any).preferred_currency)} · {t("wallet.preferredCurrency")}
              </TText>
            ) : null}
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
                  {tx.counterparty ? `${tx.counterparty} • ` : ""}{date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </TText>
                <View style={{ marginTop: 4, alignSelf: "flex-start" }}><StatusChip status={tx.status || "COMPLETED"} /></View>
              </View>
              <TText variant="body" weight="extraBold" color={tint(tx.type)}>
                {amt > 0 ? "+" : ""}{formatMoney(amt, tx.currency || wallet?.currency || "EUR", { withCurrency: false })} {tx.currency || wallet?.currency || "EUR"}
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

      {/* Modal — ouvrir une devise */}
      <Modal visible={addCurModal} transparent animationType="slide" onRequestClose={() => setAddCurModal(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.sheetOverlay} onPress={() => setAddCurModal(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("wallet.addCurrency")}</TText>
            <ScrollView style={{ maxHeight: 400 }}>
              {CURRENCIES.filter((c) => !wallets.some((w: any) => w.currency === c)).map((c) => (
                <TouchableOpacity key={c} testID={`add-ccy-${c}`} onPress={() => openAddCurrency(c)} style={styles.optRow}>
                  <Ionicons name="cash-outline" size={20} color={colors.primary.base} style={{ marginRight: 12 }} />
                  <TText variant="body" weight="semiBold" style={{ flex: 1 }}>{c}</TText>
                  <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal — convertir entre ses portefeuilles */}
      <Modal visible={convModal} transparent animationType="slide" onRequestClose={() => setConvModal(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.sheetOverlay} onPress={() => setConvModal(false)}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("wallet.convert")}</TText>
            {/* Source : un chip par portefeuille existant, avec son solde —
                le sens de la conversion est explicite (plus de wallet implicite). */}
            <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>Depuis</TText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 4 }}>
              {wallets.map((w: any) => (
                <TouchableOpacity key={w.currency} testID={`conv-from-${w.currency}`}
                  onPress={() => { setConvFrom(w.currency); if (convTo === w.currency) setConvTo(""); setConvQuote(null); }}
                  style={[styles.pChip, { flex: 0, paddingHorizontal: 12 }, convFrom === w.currency && styles.pChipActive]}>
                  <TText variant="label" weight="bold" color={convFrom === w.currency ? "white" : colors.neutrals.textPrimary}>
                    {w.currency} · {formatMoney(w.balance || 0, w.currency, { withCurrency: false })}
                  </TText>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Input
              label={t("walletOps.amount")}
              value={convAmount}
              onChangeText={(v: string) => { setConvAmount(v); setConvQuote(null); }}
              keyboardType="decimal-pad"
              placeholder={`0.00 ${convFrom || ""}`}
            />
            <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ marginVertical: 8 }}>{t("wallet.convertTo")}</TText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {CURRENCIES.filter((c) => c !== convFrom).map((c) => (
                <TouchableOpacity key={c} testID={`conv-to-${c}`} onPress={() => { setConvTo(c); setConvQuote(null); }}
                  style={[styles.pChip, { flex: 0, paddingHorizontal: 12 }, convTo === c && styles.pChipActive]}>
                  <TText variant="label" weight="bold" color={convTo === c ? "white" : colors.neutrals.textPrimary}>{c}</TText>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {convQuote ? (
              <View style={styles.quoteBox}>
                <TText variant="body" weight="extraBold" color={colors.accent.base}>
                  {t("wallet.youReceive")} {formatMoney(convQuote.credited, convQuote.to)}
                </TText>
                <TText variant="caption" color={colors.neutrals.textSecondary}>
                  1 {convQuote.from} = {convQuote.rate} {convQuote.to}
                </TText>
              </View>
            ) : null}
            {convErr ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8 }}>{convErr}</TText> : null}
            {convQuote ? (
              <Button title={t("wallet.convert")} icon="lock-closed" style={{ marginTop: 14 }} onPress={() => setConvPinModal(true)} />
            ) : (
              <Button title={t("wallet.youReceive").replace(" ≈", "") + "…"} icon="calculator" loading={convBusy} style={{ marginTop: 14 }}
                disabled={!convTo || !(parseFloat(convAmount || "0") > 0)} onPress={fetchQuote} />
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <PinGate
        visible={convPinModal}
        title={t("wallet.convert")}
        subtitle={convQuote ? `${convQuote.amount} ${convQuote.from} → ${convQuote.credited} ${convQuote.to}` : ""}
        onSuccess={() => {}}
        returnPinToCaller={doConvert}
        submitError={convErr}
        onCancel={() => setConvPinModal(false)}
        allowBiometric
      />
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
  ccyRow: { marginTop: spacing.md, flexGrow: 0 },
  ccyChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.lg, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center" },
  ccyChipActive: { backgroundColor: "white" },
  ccyChipGhost: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.45)", alignItems: "center", justifyContent: "center", alignSelf: "center" },
  sheetOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl, maxHeight: "75%" },
  optRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border },
  quoteBox: { marginTop: 12, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.accent.base + "12", borderWidth: 1, borderColor: colors.accent.base + "30" },
});
