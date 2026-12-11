import React, { useCallback, useEffect, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, Modal, InteractionManager, Image, TextInput } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useAutoRefresh } from "../../../src/hooks/useAutoRefresh";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import { api, apiError } from "../../../src/api";
import { showToast } from "../../../src/toastBus";
import { t, useLocale } from "../../../src/i18n";
import { useAuth } from "../../../src/store";
import { txLabel } from "../../../src/txLabels";
import { StatusChip } from "../../../src/components/StatusChip";
import { CountryFlag } from "../../../src/components/CountryFlag";
import { spacing, radii } from "../../../src/theme";
import { paybidColors } from "../../../src/paybidTheme";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { ccy, currencyLabel, formatMoney, CURRENCY_SYMBOLS, SUPPORTED_CURRENCIES } from "../../../src/utils/money";
import WebShell from "../../../src/components/WebShell";

// Devises ouvrables par l'utilisateur (cohérent avec preferences.tsx)
const CURRENCIES = SUPPORTED_CURRENCIES;

// Portefeuille PAYBID — clone du Portefeuille SendBid (spec item 5) avec la
// palette PAYBID (#4E1E00 marron, accent orange). Mêmes fonctionnalités :
// cartes multi-devises, œil masque-solde, convertisseur, actions rapides
// par devise, historique filtré.
const QUICK = [
  { key: "recharge", icon: "add" as const, label: "Recharger", color: "#4E1E00", route: "/paybid/cash-recharge?kind=wallet" },
  { key: "withdraw", icon: "arrow-down" as const, label: "Retirer", color: "#E5A443", route: "/wallet/withdraw" },
  { key: "send", icon: "paper-plane" as const, label: "Envoyer", color: "#4E1E00", route: "/wallet/p2p" },
  { key: "bank", icon: "business" as const, label: "Virer", color: "#7A6352", route: "/wallet/bank-transfer" },
];

const TYPE_LABELS: Record<string, string> = {
  all: "Toutes", ajout: "Ajout", retrait: "Retrait", virement: "Virement", envoi: "Envoi",
};

function getAmount(tx: any): number {
  const v = tx.amount_signed ?? tx.amount ?? 0;
  return typeof v === "number" && !isNaN(v) ? v : Number(v) || 0;
}
const formatLabel = txLabel;

export default function PaybidWalletTab() {
  const colors = useThemedPaybidColors();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ convert?: string; from?: string }>();
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  const refreshMe = useAuth((s) => s.refreshMe);
  const [txs, setTxs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [period] = useState<"quarter">("quarter");
  const [typeFilter, setTypeFilter] = useState<"all" | "ajout" | "retrait" | "virement" | "envoi">("all");
  const [showAll, setShowAll] = useState(false);
  const [showFilterDD, setShowFilterDD] = useState(false);
  // Pagination serveur : page courante + has_more (backend /transactions?page=N)
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // ── Multi-devises ──
  const wallets: any[] = (wallet as any)?.wallets?.length ? (wallet as any).wallets : (wallet ? [wallet] : []);
  const [selCcy, setSelCcy] = useState<string>(wallet?.currency || "EUR");
  const [hideBal, setHideBal] = useState(false);
  useEffect(() => { if (wallet?.currency) setSelCcy(wallet.currency); }, [wallet?.currency]);
  const selWallet = wallets.find((w) => w.currency === selCcy) || wallets[0] || wallet;
  // >1 portefeuille franc CFA → drapeau pays sur chaque ligne (XOF/XAF
  // s'affichent tous deux « FCFA » — jamais de code ISO dans l'UI).
  const multiCfa = wallets.filter((w) => ["XOF", "XAF"].includes(String(w.currency || "").toUpperCase())).length > 1;
  const [addCurModal, setAddCurModal] = useState(false);
  const [convModal, setConvModal] = useState(false);
  const [convFrom, setConvFrom] = useState("");
  const [convTo, setConvTo] = useState("");
  const [convAmount, setConvAmount] = useState("");
  const [convQuote, setConvQuote] = useState<any>(null);
  const [convErr, setConvErr] = useState<string | null>(null);
  const [convPinModal, setConvPinModal] = useState(false);
  const [convBusy, setConvBusy] = useState(false);
  // R16 — « Virer → Caisse » : alimenter le float depuis le wallet (opérateurs)
  const [agentType, setAgentType] = useState<string | null>(null);
  const [caisseModal, setCaisseModal] = useState(false);
  const [caisseAmount, setCaisseAmount] = useState("");
  const [caissePinModal, setCaissePinModal] = useState(false);
  const [caisseErr, setCaisseErr] = useState<string | null>(null);
  useEffect(() => {
    api.get("/agent/me", { __silent: true } as any)
      .then(({ data }) => setAgentType(data?.agent?.agent_type || null))
      .catch(() => {});
  }, []);
  const [showFromPicker, setShowFromPicker] = useState(false);
  const [showToPicker, setShowToPicker] = useState(false);
  const srcWallet = wallets.find((w: any) => w.currency === convFrom) || selWallet;

  // Devises source/cible prêtes → calcul automatique du montant reçu
  // (debounce 500 ms pour ne pas spammer l'API à chaque frappe).
  useEffect(() => {
    const amt = parseFloat(convAmount || "0");
    if (!amt || !convTo || !convFrom || convTo === convFrom) { setConvQuote(null); return; }
    const id = setTimeout(() => { void fetchQuote(); }, 500);
    return () => clearTimeout(id);
  }, [convAmount, convFrom, convTo]); // eslint-disable-line react-hooks/exhaustive-deps

  const openConvert = useCallback((fromCcy?: string) => {
    // Présélectionne le wallet affiché (ou la devise passée par param de
    // route, ex : "Échanger la devise" depuis une opération) comme source.
    const src = (fromCcy && wallets.some((w: any) => w.currency === fromCcy))
      ? fromCcy
      : (selWallet?.currency || "");
    setConvFrom(src);
    // Avec exactement 2 portefeuilles, la destination est évidente →
    // présélection automatique (UX : l'utilisateur n'a plus qu'à taper).
    const others = wallets.filter((w: any) => w.currency !== src);
    setConvTo(others.length === 1 ? others[0].currency : "");
    setConvQuote(null); setConvErr(null); setConvAmount("");
    setShowFromPicker(false); setShowToPicker(false);
    setConvModal(true);
  }, [selWallet, wallets]);

  // Ouverture directe de la modale Convertir depuis une autre page
  // (ex : bouton "Échanger la devise" sur le détail d'une opération →
  // /wallet?convert=1&from=USD). On consomme le param pour éviter une
  // réouverture au prochain focus.
  useEffect(() => {
    if (params.convert === "1") {
      openConvert(params.from);
      router.setParams({ convert: undefined, from: undefined });
    }
  }, [params.convert, params.from, openConvert]); // eslint-disable-line react-hooks/exhaustive-deps

  const openAddCurrency = async (ccy: string) => {
    try {
      await api.post("/wallet/open", { currency: ccy }, { __silent: true } as any);
      await refreshMe();
      setAddCurModal(false);
      setSelCcy(ccy);
      showToast(`Portefeuille ${currencyLabel(ccy)} ouvert`, "success");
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

  const doCaisse = async (pin?: string, transactionToken?: string) => {
    const amt = parseFloat(caisseAmount || "0");
    setCaisseErr(null);
    try {
      const { data } = await api.post("/agent/agency/convert-to-caisse", {
        amount: amt, from_currency: selWallet?.currency || "EUR",
        pin: pin || undefined, transaction_token: transactionToken,
      });
      await refreshMe();
      setCaissePinModal(false); setCaisseModal(false); setCaisseAmount("");
      showToast(`+${formatMoney(data.credited, data.to_currency)} en caisse ✓`, "success");
    } catch (e: any) {
      const msg = apiError(e);
      setCaisseErr(msg); showToast(msg, "error");
    }
  };

  const load = useCallback(async () => {
    setBusy(true);
    await refreshMe().catch(() => {});
    try {
      const r = await api.get("/wallet/transactions", { __silent: true, params: { limit: 50, page: 1 } } as any);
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
      const r = await api.get("/wallet/transactions", { __silent: true, params: { limit: 50, page: next } } as any);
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
    const days = (period as string) === "day" ? 1 : (period as string) === "week" ? 7 : (period as string) === "month" ? 30 : 90;
    const cutoff = Date.now() - days * 86400000;
    return txs.filter((t) => {
      // L'historique du portefeuille ne montre que les mouvements wallet
      // (recharges, retraits, envois P2P, remboursements) — les transferts
      // ont leur propre écran dans l'onglet Transferts.
      const ty = (t.type || "").toLowerCase();
      if (ty.includes("transfer")) return false;
      // La carte sélectionnée filtre la liste : on ne montre que les
      // mouvements de CETTE devise (un portefeuille = une devise).
      if (selWallet?.currency && t.currency && t.currency !== selWallet.currency) return false;
      // Filtre par vocabulaire métier : Ajout / Retrait / Virement / Envoi
      if (typeFilter === "ajout" && !(ty.includes("recharge") || ty.includes("topup") || ty.includes("deposit"))) return false;
      if (typeFilter === "retrait" && !(ty.includes("withdraw") && !ty.includes("bank"))) return false;
      if (typeFilter === "virement" && !ty.includes("bank")) return false;
      if (typeFilter === "envoi" && !ty.includes("p2p")) return false;
      const ts = new Date(t.created_at || t.date || 0).getTime();
      return ts >= cutoff;
    });
  }, [txs, period, typeFilter, selWallet?.currency]);
  const visible = showAll ? filtered : filtered.slice(0, 5);

  return (
    <View style={styles.bg}>
      <LinearGradient colors={colors.gradients.hero} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
      <WebShell background={colors.neutrals.background}>
          <View style={styles.heroTop}>
            {/* Maquette : avatar initiales à gauche, 2 boutons navy à droite */}
            <TouchableOpacity testID="wallet-avatar" onPress={() => router.push("/paybid/(tabs)/profile" as any)} style={styles.avatarBtn} activeOpacity={0.8}>
              {(user as any)?.avatar_url
                ? <Image source={{ uri: (user as any).avatar_url }} style={{ width: "100%", height: "100%" }} />
                : <TText variant="label" weight="extraBold" color="white">{((user as any)?.full_name || "?").trim().split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()}</TText>}
            </TouchableOpacity>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity testID="wallet-contacts" onPress={() => router.push("/contacts" as any)} style={styles.iconBtn}>
                <Ionicons name="people-outline" size={18} color="white" />
              </TouchableOpacity>
              <TouchableOpacity testID="wallet-qrscan" onPress={() => router.push("/paybid/scan" as any)} style={styles.iconBtn}>
                <Ionicons name="qr-code-outline" size={18} color="white" />
              </TouchableOpacity>
            </View>
          </View>
          {/* Cartes devises côte à côte (maquette) + carte « Ajouter » — chaque
              carte = un portefeuille ouvert, tap = sélection */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.ccyRow} contentContainerStyle={{ gap: 12, paddingRight: 8 }}>
            {wallets.map((w: any) => {
              // Active = le wallet réellement utilisé par l'écran (selWallet
              // retombe sur le premier portefeuille si la devise par défaut
              // du compte n'est pas ouverte) — sinon aucune carte navy.
              const on = (selWallet?.currency || selCcy) === w.currency;
              return (
              <TouchableOpacity key={w.currency} testID={`ccy-${w.currency}`} onPress={() => setSelCcy(w.currency)}
                activeOpacity={0.85} style={[styles.ccyCard, on && styles.ccyCardActive]}>
                <View style={styles.ccyCardTop}>
                  <View style={styles.ccyCardLeft}>
                    <CountryFlag currency={w.currency} size={22} />
                    <TText variant="label" weight="semiBold" color="white" style={{ fontSize: 13 }}>
                      {CURRENCY_SYMBOLS[w.currency] || w.currency}
                    </TText>
                  </View>
                  {on && (
                    <TouchableOpacity testID={`ccy-eye-${w.currency}`} hitSlop={8}
                      onPress={(e) => { e.stopPropagation?.(); setHideBal((v) => !v); }}>
                      <View style={styles.ccyEyeCircle}>
                        <Ionicons name={hideBal ? "eye-off-outline" : "eye-outline"} size={15} color="rgba(255,255,255,0.9)" />
                      </View>
                    </TouchableOpacity>
                  )}
                </View>
                <TText variant="subtitle" weight="extraBold" color="white" numberOfLines={1} style={{ marginTop: 12, fontSize: 19 }}>
                  {on && hideBal ? "•••••" : formatMoney(w.balance || 0, w.currency, { withCurrency: false })}
                </TText>
              </TouchableOpacity>
              );
            })}
            <TouchableOpacity testID="ccy-add" onPress={() => setAddCurModal(true)} activeOpacity={0.8} style={styles.ccyCardAdd}>
              <Ionicons name="add" size={22} color="rgba(255,255,255,0.9)" />
              <TText variant="label" weight="semiBold" color="rgba(255,255,255,0.9)" style={{ marginTop: 4 }}>Ajouter</TText>
            </TouchableOpacity>
            <TouchableOpacity testID="ccy-convert" onPress={() => openConvert()} activeOpacity={0.8} style={styles.ccyCardAdd}>
              <Ionicons name="swap-horizontal" size={20} color="rgba(255,255,255,0.9)" />
              <TText variant="label" weight="semiBold" color="rgba(255,255,255,0.9)" style={{ marginTop: 4 }}>{t("wallet.convert")}</TText>
            </TouchableOpacity>
          </ScrollView>

          {(wallet as any)?.preferred_currency && (wallet as any)?.preferred_estimate != null ? (
            <TText variant="caption" color="rgba(255,255,255,0.75)" style={{ marginTop: 12 }}>
              ≈ {formatMoney((wallet as any).preferred_estimate, (wallet as any).preferred_currency)} · {t("wallet.preferredCurrency")}
            </TText>
          ) : null}
      </WebShell>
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
            <TouchableOpacity key={q.key} testID={`wallet-${q.key}`}
              onPress={() => router.push({ pathname: q.route as any, params: { currency: selWallet?.currency || "" } })}
              style={styles.quickBtn}>
              <View style={[styles.quickIcon, { backgroundColor: q.color }]}>
                <Ionicons name={q.icon} size={20} color="white" />
              </View>
              <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>{q.label}</TText>
            </TouchableOpacity>
          ))}
          {/* R16 — « Virer → Caisse » : alimente la caisse locale depuis le wallet.
              Masqué pour contrôleur/partenaire (superviseurs sans opérations). */}
          {agentType && !["controller", "partner"].includes(agentType) ? (
            <TouchableOpacity testID="wallet-to-caisse" style={styles.quickBtn}
              onPress={() => { setCaisseAmount(""); setCaisseErr(null); setCaisseModal(true); }}>
              <View style={[styles.quickIcon, { backgroundColor: "#2F6B4F" }]}>
                <Ionicons name="wallet-outline" size={20} color="white" />
              </View>
              <TText variant="label" weight="semiBold" align="center" style={{ marginTop: 6 }}>Vers Caisse</TText>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Mes opérations — titre + filtre « Toutes ▾ » (maquette) */}
        <View style={styles.secHead}>
          <TText variant="subtitle" weight="extraBold" color={colors.neutrals.textPrimary}>{t("paybidApp.myOps")}</TText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <TouchableOpacity onPress={() => setShowFilterDD((v) => !v)} testID="wtype-dd" style={styles.toutesChip} activeOpacity={0.8}>
              <TText variant="label" weight="bold" color={colors.neutrals.textPrimary}>{typeFilter === "all" ? "Toutes" : TYPE_LABELS[typeFilter]}</TText>
              <Ionicons name="chevron-down" size={14} color={colors.neutrals.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={load} style={{ padding: 4 }}>
              <Ionicons name="refresh" size={16} color={colors.neutrals.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {showFilterDD ? (
          <View style={styles.filterDD}>
            {(["all", "ajout", "retrait", "virement", "envoi"] as const).map((k) => (
              <TouchableOpacity key={k} testID={`wtype-${k}`} onPress={() => { setTypeFilter(k); setShowFilterDD(false); setShowAll(false); }} style={styles.filterDDRow}>
                <TText variant="body" weight={typeFilter === k ? "extraBold" : "semiBold"} color={typeFilter === k ? colors.primary.base : colors.neutrals.textPrimary}>{TYPE_LABELS[k]}</TText>
                {typeFilter === k ? <Ionicons name="checkmark" size={16} color={colors.primary.base} /> : null}
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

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
              : date.getFullYear() === today.getFullYear()
                ? date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
                : date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
            // Avatar initiales : contrepartie si connue, sinon le libellé de l'opération
            const label = formatLabel(tx);
            const initials = String(tx.counterparty || label || "?").trim().split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();
            return (
            <React.Fragment key={tx.id}>
            {!previous || previous.toDateString() !== date.toDateString() ? (
              <View style={{ paddingHorizontal: 4, paddingTop: spacing.md, paddingBottom: 4 }}>
                <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary}>{dayLabel}</TText>
              </View>
            ) : null}
            <TouchableOpacity
              testID={`wtx-${i}`}
              onPress={() => router.push({ pathname: "/wallet/op/[id]", params: { id: tx.id } })}
              style={styles.tx}
            >
              <View style={styles.txAvatar}>
                <TText variant="body" weight="medium" color={colors.primary.base} style={{ fontSize: 15 }}>{initials}</TText>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="semiBold" numberOfLines={1}>{tx.counterparty || label}</TText>
                <TText variant="label" color={colors.neutrals.textTertiary} numberOfLines={1}>
                  {date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })}, {date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  {multiCfa ? <CountryFlag currency={tx.currency || wallet?.currency} size={13} /> : null}
                  <TText variant="body" weight="bold" color={amt >= 0 ? colors.status.success : colors.neutrals.textPrimary}>
                    {amt >= 0 ? "+" : "−"}{formatMoney(Math.abs(amt), tx.currency || wallet?.currency || "EUR", { symbol: true })}
                  </TText>
                </View>
                {tx.status && tx.status !== "COMPLETED" ? <View style={{ marginTop: 4 }}><StatusChip status={tx.status} /></View> : null}
              </View>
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
            <MenuRow icon="help-circle-outline" label={t("profile.support")} onPress={() => { setShowMenu(false); InteractionManager.runAfterInteractions(() => router.push("/paybid/help" as any)); }} last />
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Modal — ouvrir une devise */}
      <Modal visible={addCurModal} transparent animationType="slide" onRequestClose={() => setAddCurModal(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.sheetOverlay} onPress={() => setAddCurModal(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 12 }}>{t("wallet.addCurrency")}</TText>
            <ScrollView style={{ maxHeight: 400 }}>
              {CURRENCIES.filter((c) => !wallets.some((w: any) => w.currency === c)).map((c) => (
                <TouchableOpacity key={c} testID={`add-ccy-${c}`} onPress={() => openAddCurrency(c)} style={styles.optRow}>
                  <CountryFlag currency={c} size={22} />
                  <TText variant="body" weight="semiBold" style={{ flex: 1, marginLeft: 12 }}>{c}</TText>
                  <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Modal — convertir entre ses portefeuilles : 2 cartes empilées
          (Vous convertissez ⇅ Vous recevez), devises repliées, calcul auto */}
      <Modal visible={convModal} transparent animationType="slide" onRequestClose={() => setConvModal(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.sheetOverlay} onPress={() => setConvModal(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold">{t("wallet.convert")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2, marginBottom: 14 }}>
              Échanger de l'argent entre vos portefeuilles
            </TText>

            {/* Carte 1 — Vous convertissez */}
            <View style={styles.convCard}>
              <TouchableOpacity activeOpacity={0.8} style={styles.convCardHead}
                onPress={() => { setShowFromPicker((v) => !v); setShowToPicker(false); }}>
                <CountryFlag currency={convFrom} size={26} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="label" weight="bold">{ccy(convFrom)}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>
                    Solde : {formatMoney(srcWallet?.balance || 0, convFrom)}
                  </TText>
                </View>
                <Ionicons name={showFromPicker ? "chevron-up" : "chevron-down"} size={16} color={colors.neutrals.textSecondary} />
              </TouchableOpacity>
              {showFromPicker && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                  {wallets.filter((w: any) => w.currency !== convFrom).map((w: any) => (
                    <TouchableOpacity key={w.currency} testID={`conv-from-${w.currency}`}
                      onPress={() => { setConvFrom(w.currency); if (convTo === w.currency) setConvTo(""); setConvQuote(null); setShowFromPicker(false); }}
                      style={styles.convPick}>
                      <CountryFlag currency={w.currency} size={16} />
                      <TText variant="label" weight="bold" style={{ marginLeft: 6 }}>
                        {currencyLabel(w.currency)} · {formatMoney(w.balance || 0, w.currency, { withCurrency: false })}
                      </TText>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <View style={styles.convAmountRow}>
                <TextInput
                  testID="conv-amount"
                  value={convAmount}
                  onChangeText={(v: string) => setConvAmount(v.replace(",", "."))}
                  keyboardType="decimal-pad"
                  placeholder="0,00"
                  placeholderTextColor={colors.neutrals.textSecondary}
                  style={styles.convAmountInput}
                />
                <TText variant="subtitle" weight="extraBold" color={colors.neutrals.textSecondary}>
                  {CURRENCY_SYMBOLS[convFrom] || convFrom}
                </TText>
              </View>
            </View>

            {/* Flèche de sens */}
            <View style={{ alignItems: "center", marginVertical: 6 }}>
              <View style={styles.convArrowCircle}>
                <Ionicons name="arrow-down" size={16} color="white" />
              </View>
            </View>

            {/* Carte 2 — Vous recevez */}
            <View style={styles.convCard}>
              <TouchableOpacity activeOpacity={0.8} style={styles.convCardHead}
                onPress={() => { setShowToPicker((v) => !v); setShowFromPicker(false); }}>
                {convTo
                  ? <CountryFlag currency={convTo} size={26} />
                  : <View style={styles.convToPlaceholder}><Ionicons name="globe-outline" size={16} color={colors.neutrals.textSecondary} /></View>}
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="label" weight="bold" color={convTo ? colors.neutrals.textPrimary : colors.neutrals.textSecondary}>
                    {convTo || "Choisir la devise"}
                  </TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{t("home.receiveCcy")}</TText>
                </View>
                <Ionicons name={showToPicker ? "chevron-up" : "chevron-down"} size={16} color={colors.neutrals.textSecondary} />
              </TouchableOpacity>
              {showToPicker && (
                // Uniquement SES portefeuilles : impossible de convertir vers
                // une devise non ouverte — zéro erreur possible.
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                  {wallets.filter((w: any) => w.currency !== convFrom && w.currency !== convTo).map((w: any) => (
                    <TouchableOpacity key={w.currency} testID={`conv-to-${w.currency}`}
                      onPress={() => { setConvTo(w.currency); setConvQuote(null); setShowToPicker(false); }}
                      style={styles.convPick}>
                      <CountryFlag currency={w.currency} size={16} />
                      <TText variant="label" weight="bold" style={{ marginLeft: 6 }}>{currencyLabel(w.currency)}</TText>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <View style={styles.convAmountRow}>
                {convBusy ? (
                  <TText variant="subtitle" weight="extraBold" color={colors.neutrals.textSecondary}>…</TText>
                ) : (
                  <TText variant="subtitle" weight="extraBold" color={convQuote ? colors.accent.base : colors.neutrals.textSecondary}>
                    {convQuote ? formatMoney(convQuote.credited, convQuote.to, { withCurrency: false }) : "0,00"}
                  </TText>
                )}
                <TText variant="subtitle" weight="extraBold" color={colors.neutrals.textSecondary}>
                  {convTo ? (CURRENCY_SYMBOLS[convTo] || convTo) : ""}
                </TText>
              </View>
            </View>

            {wallets.length < 2 && (
              <TouchableOpacity activeOpacity={0.8} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, padding: 10, borderRadius: radii.lg, backgroundColor: colors.overlays.primarySoft }}
                onPress={() => { setConvModal(false); setAddCurModal(true); }}>
                <Ionicons name="information-circle-outline" size={18} color={colors.accent.base} />
                <TText variant="caption" color={colors.accent.base} style={{ flex: 1 }}>
                  Il vous faut un 2ᵉ portefeuille pour convertir — touchez ici pour en ouvrir un
                </TText>
              </TouchableOpacity>
            )}
            {convQuote ? (
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 10 }}>
                1 {convQuote.from} = {convQuote.rate} {convQuote.to}
              </TText>
            ) : null}
            {convErr ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8 }}>{convErr}</TText> : null}
            <Button
              title={convQuote ? `Convertir ${convQuote.amount} ${convQuote.from} en ${convQuote.to}` : "Convertir"}
              icon="swap-horizontal" style={{ marginTop: 14 }}
              disabled={!convQuote} onPress={() => setConvPinModal(true)} />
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

      {/* Modal R16 — « Virer → Caisse » : débit wallet → crédit caisse
          au taux réel côté backend. PIN requis comme toute sortie de fonds. */}
      <Modal visible={caisseModal} transparent animationType="slide" onRequestClose={() => setCaisseModal(false)}>
        <TouchableOpacity activeOpacity={1} style={styles.sheetOverlay} onPress={() => setCaisseModal(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]}>
            <TText variant="subtitle" weight="extraBold">Virer vers la caisse</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2, marginBottom: 14 }}>
              Alimenter votre caisse depuis ce portefeuille — conversion au taux réel
            </TText>
            <View style={styles.convAmountRow}>
              <TextInput
                testID="caisse-amount"
                value={caisseAmount}
                onChangeText={(v: string) => setCaisseAmount(v.replace(",", "."))}
                keyboardType="decimal-pad"
                placeholder="0,00"
                placeholderTextColor={colors.neutrals.textSecondary}
                style={styles.convAmountInput}
              />
              <TText variant="subtitle" weight="extraBold" color={colors.neutrals.textSecondary}>
                {CURRENCY_SYMBOLS[selWallet?.currency || ""] || selWallet?.currency}
              </TText>
            </View>
            <Button
              title={`Créditer la caisse depuis ${selWallet?.currency || ""}`}
              onPress={() => setCaissePinModal(true)}
              disabled={!(parseFloat(caisseAmount || "0") > 0)}
            />
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <PinGate
        visible={caissePinModal}
        title="Virer vers la caisse"
        subtitle={`${caisseAmount || "0"} ${selWallet?.currency || ""}`}
        onSuccess={() => {}}
        returnPinToCaller={doCaisse}
        submitError={caisseErr}
        onCancel={() => setCaissePinModal(false)}
        allowBiometric
      />
    </View>
  );
}

function MenuRow({ icon, label, onPress, last }: { icon: any; label: string; onPress: () => void; last?: boolean }) {
  const colors = useThemedPaybidColors();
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
  rowBorder: { borderBottomWidth: 1, borderBottomColor: "#E8D9CC" },
});

const makeStyles = (colors: typeof paybidColors) => StyleSheet.create({
  bg: { flex: 1, backgroundColor: "#4E1E00" },
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl + 20 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  avatarBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.20)", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  balanceBox: { marginTop: spacing.lg },
  walletRow: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  card: { flex: 1, backgroundColor: colors.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: 30 },
  quickRow: { flexDirection: "row", justifyContent: "space-between", gap: 4 },
  quickBtn: { flex: 1, alignItems: "center", backgroundColor: "transparent", paddingVertical: 8 },
  quickIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  secHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.lg, marginBottom: 8, marginHorizontal: 4 },
  toutesChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.55)", borderWidth: 1, borderColor: colors.neutrals.border },
  filterDD: { marginHorizontal: 4, marginBottom: 8, borderRadius: radii.lg, backgroundColor: "white", borderWidth: 1, borderColor: colors.neutrals.border, overflow: "hidden" },
  filterDDRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border },
  periodRow: { flexDirection: "row", gap: 6, marginBottom: 10, paddingHorizontal: 4 },
  pChip: { flex: 1, paddingVertical: 7, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.55)", borderWidth: 1, borderColor: colors.neutrals.border, alignItems: "center" },
  pChipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
  seeAll: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 12, marginTop: 8, gap: 4 },
  menuOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "flex-end", paddingTop: 60, paddingRight: 10 },
  menuCard: { backgroundColor: "white", borderRadius: radii.lg, minWidth: 180, overflow: "hidden", elevation: 6, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  listBox: { backgroundColor: "transparent" },
  tx: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 4 },
  txAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  ccyRow: { marginTop: spacing.md, flexGrow: 0 },
  ccyCard: { width: 140, padding: 14, borderRadius: radii.xl, backgroundColor: "rgba(255,255,255,0.10)" },
  ccyCardActive: { backgroundColor: "rgba(255,255,255,0.16)" },
  ccyCardLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  ccyEyeCircle: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  ccyCardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  ccyBadge: { width: 22, height: 22, borderRadius: 6, backgroundColor: "#3D1C0A", alignItems: "center", justifyContent: "center" },
  ccySym: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: "#EFE0D2" },
  ccySymCircle: { width: 30, height: 30, borderRadius: 15, backgroundColor: "white", alignItems: "center", justifyContent: "center" },
  ccyCardAdd: { width: 96, borderRadius: radii.xl, borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.55)", alignItems: "center", justifyContent: "center", paddingVertical: 22 },
  sheetOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl, maxHeight: "75%" },
  optRow: { flexDirection: "row", alignItems: "center", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border },
  quoteBox: { marginTop: 12, padding: spacing.md, borderRadius: radii.lg, backgroundColor: colors.accent.base + "12", borderWidth: 1, borderColor: colors.accent.base + "30" },
  convCard: { borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface, padding: spacing.md },
  convCardHead: { flexDirection: "row", alignItems: "center" },
  convAmountRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12, borderTopWidth: 1, borderTopColor: colors.neutrals.border, paddingTop: 10 },
  convAmountInput: { flex: 1, fontSize: 22, fontWeight: "800", color: colors.neutrals.textPrimary, padding: 0 },
  convArrowCircle: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent.base, alignItems: "center", justifyContent: "center" },
  convToPlaceholder: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  convPick: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.overlays.primarySoft, borderWidth: 1, borderColor: colors.neutrals.border },
});
