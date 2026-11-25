import React, { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, Platform, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, ScrollView, Alert } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import QRCode from "react-native-qrcode-svg";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { paymentFeedback } from "../../src/scanFeedback";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { useAuth } from "../../src/store";
import { FINANCIAL_OPS_BLOCKED_MSG, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
type Method = "cash" | "card" | "momo" | "paypal";

// Branding par opérateur (même source que withdraw/payment-methods) :
// couleur + icône pour reconnaissance immédiate des comptes enregistrés.
const OP_BRANDS: Record<string, { color: string; icon: string }> = {
  wave: { color: "#1DCDFE", icon: "water" },
  orangemoney: { color: "#FF7900", icon: "flash" },
  orange: { color: "#FF7900", icon: "flash" },
  mtnmomo: { color: "#FFCC00", icon: "phone-portrait" },
  mtn: { color: "#FFCC00", icon: "phone-portrait" },
  moovmoney: { color: "#0066CC", icon: "planet" },
  moov: { color: "#0066CC", icon: "planet" },
  freemoney: { color: "#E2001A", icon: "gift" },
  free: { color: "#E2001A", icon: "gift" },
  airtelmoney: { color: "#ED1C24", icon: "radio" },
  airtel: { color: "#ED1C24", icon: "radio" },
  mpesa: { color: "#4BB543", icon: "leaf" },
  tigopesa: { color: "#0033A0", icon: "cash" },
  tigo: { color: "#0033A0", icon: "cash" },
  vodafonecash: { color: "#E60000", icon: "wallet" },
  vodafone: { color: "#E60000", icon: "wallet" },
  expressunion: { color: "#0072CE", icon: "send" },
  default: { color: "#5B6B7C", icon: "phone-portrait" },
};
type Pkg = { id: string; amount: number; label: string };

// Canaux de recharge : l'espèces via agent/agence est le canal PRINCIPAL
// (modèle SENDBID — encaissement réciproque QR avec PAYBID), complété par
// les canaux digitaux quand ils sont configurés.
const METHODS: { key: Method; label: string; icon: any; desc: string; available: boolean }[] = [
  { key: "cash", label: "Agent", icon: "storefront-outline", desc: "Déposez des espèces chez un agent ou une agence — présentez votre QR ou scannez le sien.", available: true },
  { key: "card", label: "Carte", icon: "card-outline", desc: "Visa / Mastercard / 3DS via Stripe", available: true },
  { key: "momo", label: "Mobile", icon: "phone-portrait-outline", desc: "Orange Money, MTN MoMo, Wave — disponible si le canal est configuré.", available: false },
  { key: "paypal", label: "PayPal", icon: "logo-paypal", desc: "Recharge sécurisée via PayPal", available: true },
];

// Plafonds mensuels par tier KYC (cf. /app/frontend/app/kyc/index.tsx)
// Affichage du montant maximum admissible pour une carte selon le KYC client.
const KYC_MAX_BY_TIER: Record<number, number> = { 0: 200, 1: 2000, 2: 10000, 3: 50000 };

const ORIGIN = (process.env.EXPO_PUBLIC_BACKEND_URL || "").replace(/\/$/, "");

export default function Recharge() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const insets = useSafeAreaInsets();
  const styles = makeStyles(colors);
  const router = useRouter();
  const refreshMe = useAuth((s) => s.refreshMe);
  const user = useAuth((s) => s.user);
  const wallet = useAuth((s) => s.wallet);
  // Devise ciblée par la carte sélectionnée dans l'onglet Portefeuille
  // (?currency=XXX) — sinon le portefeuille principal.
  const params = useLocalSearchParams<{ currency?: string }>();
  const walletCcy = (params.currency as string) || wallet?.currency || "EUR";
  const kycTier: number = Number((user as any)?.kyc_tier ?? 0);
  const [cardLimits, setCardLimits] = useState<{ min: number; max: number }>({ min: 5, max: 500 });
  // Stripe désactivé côté serveur (clé absente) → on masque l'option Carte
  // au lieu de laisser l'utilisateur échouer sur un 503 générique.
  const [cardEnabled, setCardEnabled] = useState<boolean | null>(null);
  // Cartes enregistrées — réutilisables dans le flux de recharge.
  const [savedCards, setSavedCards] = useState<any[]>([]);
  const [selectedCard, setSelectedCard] = useState<any | null>(null);
  // Comptes PayPal enregistrés — même logique que les cartes.
  const [savedPaypals, setSavedPaypals] = useState<any[]>([]);
  const [savedMomos, setSavedMomos] = useState<any[]>([]);
  const [selectedMomo, setSelectedMomo] = useState<any | null>(null);
  const [selectedPaypal, setSelectedPaypal] = useState<any | null>(null);
  useEffect(() => {
    api.get("/payments/availability").then((r) => setPaypalEnabled(!!r.data?.paypal)).catch(() => setPaypalEnabled(false));
    api.get("/payments/packages").then((r) => {
      const c = r?.data?.custom;
      if (c && typeof c.min === "number" && typeof c.max === "number") setCardLimits({ min: c.min, max: c.max });
      setCardEnabled(r?.data?.enabled !== false);
    }).catch(() => setCardEnabled(null));
    api.get("/payment-methods").then((r) => {
      const cards = (r.data || []).filter((m: any) => m.type === "card");
      setSavedCards(cards);
      if (cards.length) setSelectedCard(cards[0]);
      const ppls = (r.data || []).filter((m: any) => m.type === "paypal");
      setSavedPaypals(ppls);
      if (ppls.length) setSelectedPaypal(ppls[0]);
      const mm = (r.data || []).filter((m: any) => m.type === "momo");
      setSavedMomos(mm);
      if (mm.length) setSelectedMomo(mm[0]);
    }).catch(() => {});
  }, []);
  const cardMax: number = Math.min(KYC_MAX_BY_TIER[kycTier] ?? cardLimits.max, cardLimits.max); // cap admin-configurable (platform_settings)
  // Estimation FX : la carte est débitée en EUR mais le crédit arrive en devise du wallet (XAF…)
  const [fxRate, setFxRate] = useState<number | null>(null);
  useEffect(() => {
    if (walletCcy === "EUR") { setFxRate(null); return; }
    api.get(`/transfers/fx-rate`, { params: { from_currency: "EUR", to_currency: walletCcy } })
      .then((r) => setFxRate(Number(r.data?.rate) || null))
      .catch(() => setFxRate(null));
  }, [walletCcy]);
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState("100");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Card / Stripe
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [selectedPkg, setSelectedPkg] = useState<string>("");
  const [customAmount, setCustomAmount] = useState("");
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [paid, setPaid] = useState<{ amount: number; currency?: string } | null>(null);
  const pollTimer = useRef<any>(null);
  // Canal momo — récupéré du backend : le bouton ne s'active que si
  // la collecte est réellement configurée (provider + clés).
  const [momoEnabled, setMomoEnabled] = useState(false);
  const [paypalEnabled, setPaypalEnabled] = useState(false);
  const [momoCheckoutUrl, setMomoCheckoutUrl] = useState<string | null>(null);
  const [momoPendingTx, setMomoPendingTx] = useState<string | null>(null);
  const [momoPinModal, setMomoPinModal] = useState(false);
  useEffect(() => {
    api.get("/momo/status").then((r) => setMomoEnabled(!!r.data?.collect_enabled)).catch(() => setMomoEnabled(false));
  }, []);
  // Poll statut collecte — COMPLETED → crédit + succès ; FAILED → échec honnête.
  useEffect(() => {
    if (!momoPendingTx) return;
    let stopped = false;
    const tick = async () => {
      try {
        const { data } = await api.get(`/momo/recharge/${momoPendingTx}`);
        if (data?.status === "COMPLETED") {
          stopped = true; setMomoPendingTx(null); setMomoCheckoutUrl(null);
          await refreshMe(); paymentFeedback();
          setPaid({ amount: parseFloat(amount), currency: walletCcy });
        } else if (data?.status === "FAILED") {
          stopped = true; setMomoPendingTx(null); setMomoCheckoutUrl(null);
          setErr("La collecte mobile money a échoué — réessayez ou changez de moyen de paiement.");
        }
      } catch {}
      if (!stopped) setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(t); };
  }, [momoPendingTx]);
  // Momo — momoOp/momoNumber suivent le compte sélectionné (selectedMomo) ;
  // le default "Wave" affichait un mauvais opérateur dans le récap/bouton
  // quand le compte enregistré utilisait provider/label au lieu d'operator.
  const [momoOp, setMomoOp] = useState("Wave");
  const [momoNumber, setMomoNumber] = useState("");
  useEffect(() => {
    if (!selectedMomo) return;
    setMomoOp(selectedMomo.operator || selectedMomo.provider || selectedMomo.label || "Mobile Money");
    if (selectedMomo.phone) setMomoNumber(selectedMomo.phone);
  }, [selectedMomo]);
  // PayPal — vrai flow Sandbox
  const [pplOrderId, setPplOrderId] = useState<string | null>(null);
  const [pplApproveUrl, setPplApproveUrl] = useState<string | null>(null);
  const [pplApproved, setPplApproved] = useState(false);
  const [pplPinModal, setPplPinModal] = useState(false);
  // Cash QR — vrai flow backend
  const [cashQrToken, setCashQrToken] = useState<string | null>(null);
  const [cashQrExpiresAt, setCashQrExpiresAt] = useState<string | null>(null);
  const [cashDepositId, setCashDepositId] = useState<string | null>(null);
  const [cashPinModal, setCashPinModal] = useState(false);
  // Dépôts préparés par un agent sur mon ID (canal direct — pas de QR à
  // scanner : la validation PIN reste exigée, double signature conservée).
  const [pendingCashins, setPendingCashins] = useState<any[]>([]);
  const [pendingPinFor, setPendingPinFor] = useState<string | null>(null);
  useEffect(() => {
    api.get("/wallet/cashin/pending").then((r) => setPendingCashins(r.data?.items || [])).catch(() => {});
  }, [paid]);
  const confirmPendingCashin = async (pin?: string, transactionToken?: string) => {
    if (!pendingPinFor) return;
    setErr(null); setLoading(true);
    try {
      const { data } = await api.post("/wallet/cashin/confirm", {
        intent_id: pendingPinFor, pin: pin || undefined, transaction_token: transactionToken,
      });
      setPendingPinFor(null);
      setPendingCashins((l) => l.filter((i) => i.id !== pendingPinFor));
      showToast("Dépôt validé — l'agent finalise la remise.", "success");
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  useEffect(() => {
    api.get("/payments/availability").then((r) => setPaypalEnabled(!!r.data?.paypal)).catch(() => setPaypalEnabled(false));
    api.get("/payments/packages").then((r) => {
      setPackages(r.data?.packages || []);
      if (r.data?.packages?.length) setSelectedPkg(r.data.packages[1]?.id || r.data.packages[0].id);
    }).catch(() => {});
    return () => { if (pollTimer.current) clearTimeout(pollTimer.current); };
  }, []);

  const startCard = async () => {
    setErr(null); setPaid(null);
    if (!isFullyVerified(user)) { setErr(FINANCIAL_OPS_BLOCKED_MSG); return; }
    if (cardEnabled === false) { setErr("Le paiement par carte n'est pas encore activé sur ce compte. Veuillez utiliser une autre méthode disponible ou réessayer plus tard."); return; }
    setLoading(true);
    try {
      const body: any = { origin_url: ORIGIN };
      if (selectedPkg === "custom") {
        const v = parseFloat(customAmount.replace(",", ".")); if (!v) throw new Error("Montant invalide"); body.amount = v;
      } else { body.package_id = selectedPkg; }
      const { data } = await api.post("/payments/checkout/session", body);
      setSessionId(data.session_id); setCheckoutUrl(data.url);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const pollStatus = async (sid: string, attempts = 0) => {
    if (attempts > 30) { setPolling(false); setErr("Vérification expirée"); return; }
    try {
      const { data } = await api.get(`/payments/checkout/status/${sid}`);
      if (data.payment_status === "paid") { setPolling(false); setPaid({ amount: data.amount, currency: data.currency || walletCcy }); paymentFeedback(); await refreshMe(); return; }
      if (data.status === "expired") { setPolling(false); setErr("Session expirée"); return; }
    } catch {}
    pollTimer.current = setTimeout(() => pollStatus(sid, attempts + 1), 2000);
  };

  const onWebViewNavChange = (event: { url: string }) => {
    if (!sessionId) return;
    const u = event.url || "";
    if (u.includes("cancelled=1")) { setCheckoutUrl(null); setErr("Paiement annulé."); return; }
    if (u.includes("session_id=")) { setCheckoutUrl(null); setPolling(true); pollStatus(sessionId); }
  };

  const submitMomo = async (pin?: string, transactionToken?: string) => {
    setErr(null);
    if (!isFullyVerified(user)) { setErr(FINANCIAL_OPS_BLOCKED_MSG); return; }
    setLoading(true);
    try {
      // VRAIE collecte via l'agrégateur — /momo/recharge initie le paiement
      // (checkout_url à ouvrir, ou push USSD sur le téléphone du client).
      const { data } = await api.post("/momo/recharge", {
        amount: parseFloat(amount), phone: momoNumber, operator: momoOp,
        pin: pin || undefined, transaction_token: transactionToken,
      });
      if (data.checkout_url) {
        // Le provider héberge la page de paiement — l'app l'ouvre puis poll le statut.
        setMomoCheckoutUrl(data.checkout_url);
      } else {
        // USSD push (MTN requesttopay…) — on attend la confirmation webhook.
        showToast("Confirmez le paiement sur votre téléphone.", "success");
      }
      setMomoPendingTx(data.tx_id);
      setMomoPinModal(false);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const submitPaypal = async () => {
    setErr(null);
    if (!isFullyVerified(user)) { setErr(FINANCIAL_OPS_BLOCKED_MSG); return; }
    setLoading(true);
    try {
      const a = parseFloat(amount.replace(",", "."));
      if (!a || a <= 0) throw new Error("Montant invalide");
      const { data } = await api.post("/paypal/order", { amount: a });
      setPplOrderId(data.order_id);
      setPplApproveUrl(data.approve_url);
      setPplApproved(false);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const onPaypalWebViewNav = (event: { url: string }) => {
    const u = event.url || "";
    if (u.includes("/paypal/cancel")) {
      setPplApproveUrl(null); setPplOrderId(null); setErr("Paiement PayPal annulé");
      return;
    }
    if (u.includes("/paypal/return")) {
      setPplApproveUrl(null); setPplApproved(true); setPplPinModal(true);
    }
  };

  const capturePaypal = async (pin: string, transactionToken?: string) => {
    if (!pplOrderId) return;
    setErr(null); setLoading(true);
    try {
      const { data } = await api.post("/paypal/capture", {
        order_id: pplOrderId,
        pin: pin || undefined,
        transaction_token: transactionToken,
      });
      await refreshMe();
      setPplPinModal(false); setPplApproved(false); setPplOrderId(null);
      paymentFeedback(); // bip + vibration : paiement PayPal capturé
      setPaid({ amount: data.amount, currency: data.currency || walletCcy });
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  // Polling du dépôt espèces : tant que le QR est affiché, on vérifie toutes
  // les 3 s si l'agent a encaissé → bascule automatique vers l'écran succès.
  useEffect(() => {
    if (!cashDepositId || paid) return;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        const { data } = await api.get(`/wallet/cash-deposit/${cashDepositId}`);
        if (data?.status === "COMPLETED") {
          stopped = true;
          setCashQrToken(null);
          setCashDepositId(null);
          await refreshMe();
          setPaid({ amount: Number(data.amount), currency: data.currency || walletCcy });
          showToast(`+${Number(data.amount).toFixed(2)} ${data.currency || walletCcy} crédités par l'agent`, "success");
          return;
        }
        if (data?.status === "EXPIRED") { stopped = true; setCashQrToken(null); setErr("QR expiré — générez-en un nouveau."); return; }
      } catch {}
      if (!stopped) pollTimer.current = setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(t); if (pollTimer.current) clearTimeout(pollTimer.current); };
  }, [cashDepositId, paid]);

  const startCashQr = async () => {
    setErr(null);
    setCashPinModal(true);
  };

  const confirmCashQr = async (pin: string, transactionToken?: string) => {
    setErr(null); setLoading(true);
    try {
      const a = parseFloat(amount.replace(",", "."));
      if (!a || a <= 0) throw new Error("Montant invalide");
      const { data } = await api.post("/wallet/recharge-qr", {
        amount: a,
        currency: walletCcy,
        pin: pin || undefined,
        transaction_token: transactionToken,
      });
      setCashQrToken(data.qr_token);
      setCashQrExpiresAt(data.expires_at);
      setCashDepositId(data.deposit_id || null);
      setCashPinModal(false);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  return (
    <Screen title="Ajouter de l'argent" back hero scroll={false}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
          {/* Méthode picker — chips horizontaux comme RETRAIT */}
          <View style={styles.methodsRow}>
            {METHODS.map((m) => {
              const available = m.key === "card" ? cardEnabled !== false : m.key === "paypal" ? paypalEnabled : m.available;
              return (
              <TouchableOpacity
                key={m.key}
                testID={`recharge-chip-${m.key}`}
                disabled={!available}
                onPress={() => { setMethod(m.key); setErr(null); }}
                style={[
                  styles.methodChip,
                  method === m.key && available && { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
                  !available && { opacity: 0.45 },
                ]}
              >
                <View style={{ alignItems: "center" }}>
                  <View style={{ flexDirection: "row", alignItems: "center" }}>
                    <Ionicons name={m.icon} size={16} color={method === m.key && available ? "white" : colors.primary.base} />
                    <TText
                      variant="label"
                      weight="bold"
                      color={method === m.key && available ? "white" : colors.neutrals.textPrimary}
                      style={{ marginLeft: 5 }}
                      numberOfLines={1}
                    >
                      {m.label}
                    </TText>
                  </View>
                  {!available ? (
                    <TText variant="label" color={colors.neutrals.textSecondary} style={{ fontSize: 9, marginTop: 1 }} numberOfLines={1}>
                      Bientôt
                    </TText>
                  ) : null}
                </View>
              </TouchableOpacity>
              );
            })}
          </View>

          {/* Description du mode actif */}
          <View style={styles.info}>
            <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
            <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
              {METHODS.find((x) => x.key === method)?.desc}
            </TText>
          </View>

          {paid ? (
            <View style={styles.successBox}>
              <Ionicons name="checkmark-circle" size={36} color={colors.status.success} />
              <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 8 }}>Recharge confirmée</TText>
              <TText variant="body" color={colors.neutrals.textSecondary} align="center">+{paid.amount.toFixed(2)} {paid.currency || walletCcy} crédités</TText>
            </View>
          ) : (
            <View style={{ marginTop: spacing.lg }}>
              {method === "card" ? (
                <>
                  {/* Cartes enregistrées — sélection rapide ou ajout d'une nouvelle carte */}
                  <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                    Carte utilisée
                  </TText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                    {savedCards.map((c: any) => {
                      const active = selectedCard?.id === c.id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          testID={`recharge-card-${c.id}`}
                          onPress={() => setSelectedCard(c)}
                          style={[styles.savedCardChip, active && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                        >
                          <Ionicons name="card" size={16} color={colors.primary.base} />
                          <TText variant="label" weight="bold" style={{ marginLeft: 6 }}>
                            {(c.brand || "Carte").toUpperCase()} •••• {c.last4}
                          </TText>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      testID="recharge-add-card"
                      onPress={() => router.push("/payment-methods/add-card" as any)}
                      style={[styles.savedCardChip, { borderStyle: "dashed" }]}
                    >
                      <Ionicons name="add" size={16} color={colors.primary.base} />
                      <TText variant="label" weight="bold" color={colors.primary.base} style={{ marginLeft: 6 }}>
                        {savedCards.length ? "Nouvelle carte" : "Ajouter une carte"}
                      </TText>
                    </TouchableOpacity>
                  </View>
                  <Input
                    testID="recharge-card-amount"
                    label="Montant à débiter sur la carte (EUR)"
                    value={customAmount}
                    onChangeText={(v) => { setCustomAmount(v); setSelectedPkg("custom"); }}
                    keyboardType="decimal-pad"
                    icon="cash-outline"
                    placeholder="Ex : 50.00"
                    hint={`Montant compris entre ${cardLimits.min} € et ${cardMax} € (débit carte en EUR)`}
                  />
                  {walletCcy !== "EUR" ? (
                    <View style={[styles.info, { marginTop: 4, marginBottom: 8, backgroundColor: colors.overlays.successSoft }]}>
                      <Ionicons name="swap-horizontal-outline" size={18} color={colors.status.success} />
                      <TText variant="caption" color={colors.neutrals.textPrimary} style={{ marginLeft: 6, flex: 1 }}>
                        {fxRate && parseFloat((customAmount || "0").replace(",", ".")) > 0
                          ? `≈ ${(parseFloat(customAmount.replace(",", ".")) * fxRate).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${walletCcy} crédités sur votre wallet`
                          : `Votre wallet est en ${walletCcy} — le montant EUR débité sera converti automatiquement`}
                      </TText>
                    </View>
                  ) : null}
                  <Button testID="recharge-pay-card" title={polling ? "Vérification…" : "Payer par carte"} onPress={startCard} loading={loading || polling} icon="card" />
                </>
              ) : method === "momo" ? (
                <>
                  {/* Comptes momo enregistrés — chips de marque comme RETRAIT,
                      reconnaissance immédiate (icône + couleur + ••••numéro). */}
                  {savedMomos.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 8, paddingBottom: 10 }}>
                      {savedMomos.map((m: any) => {
                        const brand = OP_BRANDS[String(m.operator || m.provider || "").toLowerCase().replace(/[\s_-]+/g, "")] || OP_BRANDS.default;
                        const sel = selectedMomo?.id === m.id;
                        return (
                          <TouchableOpacity key={m.id} onPress={() => { setSelectedMomo(m); setMomoOp(m.operator || m.provider || m.label || "Mobile Money"); if (m.phone) setMomoNumber(m.phone); }}
                            style={[styles.opChipBrand, sel && { borderColor: brand.color, backgroundColor: brand.color + "14" }]}>
                            <View style={[styles.opIconWrap, { backgroundColor: brand.color }]}>
                              <Ionicons name={brand.icon as any} size={14} color="white" />
                            </View>
                            <View>
                              <TText variant="caption" weight="extraBold" color={colors.neutrals.textPrimary} numberOfLines={1}>{m.operator || m.label || "Compte"}</TText>
                              {m.phone ? <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }} numberOfLines={1}>•••• {String(m.phone).slice(-4)}</TText> : null}
                            </View>
                            {sel ? <Ionicons name="checkmark-circle" size={16} color={brand.color} /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                  <Input label="Numéro mobile" value={momoNumber} onChangeText={setMomoNumber} icon="call-outline" keyboardType="phone-pad" />
                  <Input label={`Montant (${walletCcy})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" />
                  {/* État canal : collecte configurée → bouton actif ; sinon
                      bandeau honnête + bouton grisé (jamais de faux succès). */}
                  {momoEnabled ? (
                    momoPendingTx ? (
                      <View style={{ backgroundColor: colors.overlays.infoSoft, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Ionicons name="time-outline" size={16} color={colors.status.info} />
                        <TText variant="caption" color={colors.status.info} style={{ flex: 1 }}>
                          {momoCheckoutUrl ? "Paiement en cours — confirmez sur la page du provider." : "Confirmez le paiement sur votre téléphone (push USSD)."}
                        </TText>
                      </View>
                    ) : null
                  ) : (
                    <View style={{ backgroundColor: colors.overlays.infoSoft, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Ionicons name="time-outline" size={16} color={colors.status.info} />
                      <TText variant="caption" color={colors.status.info} style={{ flex: 1 }}>
                        La recharge mobile money sera activée prochainement — vos comptes sont prêts et seront utilisables dès l'activation.
                      </TText>
                    </View>
                  )}
                  {momoCheckoutUrl ? (
                    <Button title="Ouvrir la page de paiement" icon="open-outline" onPress={() => { WebBrowser.openBrowserAsync(momoCheckoutUrl).catch(() => {}); }} style={{ marginBottom: spacing.sm, backgroundColor: colors.primary.base }} />
                  ) : null}
                  <Button title={`Recharger via ${momoOp}`} onPress={() => setMomoPinModal(true)} loading={loading} disabled={!momoEnabled || !momoNumber || !!momoPendingTx || parseFloat(amount || "0") <= 0} icon="phone-portrait-outline" />
                </>
              ) : method === "paypal" ? (
                <>
                  {/* Comptes PayPal enregistrés — même UX que les cartes */}
                  <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                    Compte PayPal utilisé
                  </TText>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                    {savedPaypals.map((p: any) => {
                      const active = selectedPaypal?.id === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          testID={`recharge-paypal-${p.id}`}
                          onPress={() => setSelectedPaypal(p)}
                          style={[styles.savedCardChip, active && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                        >
                          <Ionicons name="logo-paypal" size={16} color={colors.primary.base} />
                          <TText variant="label" weight="bold" style={{ marginLeft: 6 }} numberOfLines={1}>
                            {p.email || "PayPal"}
                          </TText>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      testID="recharge-add-paypal"
                      onPress={() => router.push("/payment-methods" as any)}
                      style={[styles.savedCardChip, { borderStyle: "dashed" }]}
                    >
                      <Ionicons name="add" size={16} color={colors.primary.base} />
                      <TText variant="label" weight="bold" color={colors.primary.base} style={{ marginLeft: 6 }}>
                        {savedPaypals.length ? "Nouveau compte" : "Ajouter un compte PayPal"}
                      </TText>
                    </TouchableOpacity>
                  </View>
                  <Input label="Montant débité (EUR)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" />
                  {walletCcy !== "EUR" ? (
                    <View style={[styles.info, { marginTop: 4, marginBottom: 8, backgroundColor: colors.overlays.successSoft }]}>
                      <Ionicons name="swap-horizontal-outline" size={18} color={colors.status.success} />
                      <TText variant="caption" color={colors.neutrals.textPrimary} style={{ marginLeft: 6, flex: 1 }}>
                        {fxRate && parseFloat((amount || "0").replace(",", ".")) > 0
                          ? `≈ ${(parseFloat(amount.replace(",", ".")) * fxRate).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${walletCcy} crédités sur votre wallet`
                          : `Votre wallet est en ${walletCcy} — le montant EUR débité sera converti automatiquement`}
                      </TText>
                    </View>
                  ) : null}
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 8, marginTop: 4 }}>
                    Frais plateforme : 0%. Frais PayPal à prévoir
                  </TText>
                  <Button testID="recharge-pay-paypal" title="Payer avec PayPal" onPress={submitPaypal} loading={loading} disabled={parseFloat(amount) <= 0} icon="logo-paypal" />
                </>
              ) : method === "cash" ? (
                <>
                  {/* Dépôts préparés par un agent sur mon ID — validation
                      PIN obligatoire (canal direct de la spec). */}
                  {pendingCashins.length > 0 ? (
                    <View style={{ marginBottom: 12 }}>
                      <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                        Dépôts en attente de votre validation
                      </TText>
                      {pendingCashins.map((i: any) => (
                        <View key={i.id} style={{ flexDirection: "row", alignItems: "center", backgroundColor: colors.overlays?.infoSoft || "#EFF6FF", borderRadius: radii.lg, padding: spacing.md, marginBottom: 6 }}>
                          <Ionicons name="storefront" size={18} color={colors.primary.base} />
                          <View style={{ flex: 1, marginLeft: 8 }}>
                            <TText variant="body" weight="bold">{i.amount} {i.currency}</TText>
                            <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                              {i.agent_name || "Agent"}{i.agency_name ? ` · ${i.agency_name}` : ""}{i.payment_source ? ` · ${i.payment_source}` : ""}
                            </TText>
                          </View>
                          <Button title="Valider" onPress={() => setPendingPinFor(i.id)} style={{ paddingHorizontal: 14, paddingVertical: 6 }} />
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {/* Flux réciproque (spec métier) : l'AGENT génère le QR après
                      encaissement des espèces, le client scanne + valide par PIN,
                      l'agent finalise → crédit instantané. */}
                  <View style={[styles.info, { marginBottom: 12 }]}>
                    <Ionicons name="people-outline" size={18} color={colors.primary.base} />
                    <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
                      Chez un agent ou une agence : remettez les espèces, l'agent génère un QR — scannez-le et validez par PIN.
                    </TText>
                  </View>
                  <Button
                    testID="recharge-cash-scan"
                    title="Scanner le QR de l'agent"
                    icon="scan"
                    onPress={() => router.push("/wallet/cashin-agent" as any)}
                  />
                  <Input label={`Montant à déposer (${walletCcy})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" style={{ marginTop: 12 }} />
                  {cashQrToken ? (
                    <View style={styles.qrBox}>
                      <QRCode value={cashQrToken} size={200} color={colors.primary.base} backgroundColor="white" />
                      <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12 }}>
                        Présentez ce QR à un agent SENDBID
                      </TText>
                      <TText variant="caption" weight="bold" color={colors.status.success} align="center" style={{ marginTop: 4 }}>
                        Montant : {parseFloat(amount).toFixed(2)} {walletCcy}
                      </TText>
                      {cashQrExpiresAt ? (
                        <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 2 }}>
                          Expire : {new Date(cashQrExpiresAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                        </TText>
                      ) : null}
                      <Button title="Générer un nouveau QR" icon="refresh" variant="outline" onPress={() => { setCashQrToken(null); setCashQrExpiresAt(null); }} style={{ marginTop: 12 }} />
                    </View>
                  ) : (
                    <Button
                      testID="recharge-cash-qr"
                      title="Ou présentez votre QR à l'agent"
                      icon="qr-code"
                      variant="outline"
                      onPress={startCashQr}
                      disabled={parseFloat(amount) <= 0}
                    />
                  )}
                </>
              ) : null}
              {err ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8 }}>{err}</TText> : null}

              {/* B2: Lien modification des limites */}
              <TouchableOpacity
                testID="recharge-limits"
                style={styles.limitsRow}
                onPress={() => router.push("/limits" as any)}
              >
                <Ionicons name="speedometer-outline" size={18} color={colors.primary.base} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="caption" weight="bold" color={colors.primary.base}>Modifier mes limites de recharge</TText>
                  <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                    Augmenter vos plafonds mensuels/annuels (nécessite KYC Tier 2)
                  </TText>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.primary.base} />
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={!!checkoutUrl} animationType="slide" onRequestClose={() => setCheckoutUrl(null)}>
        <View style={{ flex: 1, backgroundColor: colors.neutrals.surface }}>
          <View style={[styles.modalHeader, { paddingTop: insets.top + spacing.sm }]}>
            <TouchableOpacity onPress={() => setCheckoutUrl(null)} style={{ padding: 8 }}><Ionicons name="close" size={24} color={colors.neutrals.textPrimary} /></TouchableOpacity>
            <TText variant="subtitle" weight="bold" style={{ flex: 1, textAlign: "center" }}>Paiement sécurisé</TText>
            <View style={{ width: 40 }} />
          </View>
          {checkoutUrl ? (Platform.OS === "web" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
              <Ionicons name="card" size={48} color={colors.primary.base} />
              <TText variant="body" align="center" style={{ marginTop: 12 }}>Paiement Stripe sécurisé in-app</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
                La fenêtre se fermera automatiquement après le paiement.
              </TText>
              <Button
                title="Continuer vers Stripe"
                icon="lock-closed"
                style={{ marginTop: 16 }}
                onPress={async () => {
                  try {
                    // Session navigateur in-app (modal sécurisé sur natif, popup avec auto-close sur web)
                    const r = await WebBrowser.openAuthSessionAsync(checkoutUrl, `${ORIGIN}/api/payments/return`);
                    if (r.type === "success" || r.type === "dismiss") {
                      setCheckoutUrl(null);
                      try { refreshMe(); } catch {}
                    }
                  } catch (e) { console.warn("stripe browser err", e); }
                }}
              />
            </View>
          ) : (
            <WebView source={{ uri: checkoutUrl }} onNavigationStateChange={onWebViewNavChange} startInLoadingState renderLoading={() => (<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={colors.primary.base} /></View>)} />
          )) : null}
        </View>
      </Modal>

      {/* PayPal WebView */}
      <Modal visible={!!pplApproveUrl} animationType="slide" onRequestClose={() => { setPplApproveUrl(null); setPplOrderId(null); }}>
        <View style={{ flex: 1, backgroundColor: colors.neutrals.surface }}>
          <View style={[styles.modalHeader, { paddingTop: insets.top + spacing.sm }]}>
            <TouchableOpacity onPress={() => { setPplApproveUrl(null); setPplOrderId(null); }} style={{ padding: 8 }}>
              <Ionicons name="close" size={24} color={colors.neutrals.textPrimary} />
            </TouchableOpacity>
            <TText variant="subtitle" weight="bold" style={{ flex: 1, textAlign: "center" }}>PayPal</TText>
            <View style={{ width: 40 }} />
          </View>
          {pplApproveUrl ? (Platform.OS === "web" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
              <Ionicons name="logo-paypal" size={48} color="#003087" />
              <TText variant="body" align="center" style={{ marginTop: 12 }}>Paiement PayPal sécurisé in-app</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
                La fenêtre se fermera automatiquement après l&apos;approbation.
              </TText>
              <Button
                title="Continuer vers PayPal"
                icon="lock-closed"
                style={{ marginTop: 16 }}
                onPress={async () => {
                  try {
                    const r = await WebBrowser.openAuthSessionAsync(pplApproveUrl, `${ORIGIN}/api/paypal/return`);
                    if (r.type === "success" || r.type === "dismiss") {
                      setPplApproveUrl(null);
                      setPplPinModal(true);
                    }
                  } catch (e) { console.warn("paypal browser err", e); }
                }}
              />
              <Button title="J'ai approuvé — Continuer" variant="outline" style={{ marginTop: 8 }} onPress={() => { setPplApproveUrl(null); setPplPinModal(true); }} />
            </View>
          ) : (
            <WebView source={{ uri: pplApproveUrl }} onNavigationStateChange={onPaypalWebViewNav} startInLoadingState
              renderLoading={() => (<View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#003087" /></View>)} />
          )) : null}
        </View>
      </Modal>

      {/* PIN modal for PayPal capture */}
      <PinGate
        visible={pplPinModal}
        title="Confirmer la recharge PayPal"
        subtitle="Confirmez avec votre empreinte digitale ou votre code PIN"
        onSuccess={() => {}}
        returnPinToCaller={capturePaypal}
        submitError={err}
        onCancel={() => setPplPinModal(false)}
        allowBiometric
      />

      {/* PIN modal for Cash QR generation */}
      <PinGate
        visible={cashPinModal}
        title="Confirmer le dépôt en espèces"
        subtitle="Confirmez avec votre empreinte ou votre PIN pour générer le QR sécurisé"
        onSuccess={() => {}}
        returnPinToCaller={confirmCashQr}
        submitError={err}
        onCancel={() => setCashPinModal(false)}
        allowBiometric
      />

      {/* PIN modal for agent-initiated direct cash-in */}
      <PinGate
        visible={!!pendingPinFor}
        title="Confirmer le dépôt agent"
        subtitle="Validez uniquement si vous avez remis les espèces à l'agent"
        onSuccess={() => {}}
        returnPinToCaller={confirmPendingCashin}
        submitError={err}
        onCancel={() => setPendingPinFor(null)}
        allowBiometric
      />

      {/* PIN modal for mobile money collection */}
      <PinGate
        visible={momoPinModal}
        title="Confirmer la recharge mobile"
        subtitle={`Confirmez la recharge de ${amount} ${walletCcy} vers ${momoOp} (${momoNumber})`}
        onSuccess={() => {}}
        returnPinToCaller={submitMomo}
        submitError={err}
        onCancel={() => setMomoPinModal(false)}
        allowBiometric
      />
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  methodsRow: { flexDirection: "row", gap: 6, marginBottom: spacing.md },
  balanceBox: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: c.overlays.primarySoft,
    paddingHorizontal: 12, paddingVertical: 10,
    borderRadius: radii.lg,
    borderWidth: 1, borderColor: c.primary.base + "33",
    marginBottom: spacing.md,
  },
  methodChip: {
    flex: 1,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    paddingHorizontal: 6, paddingVertical: 10,
    borderRadius: radii.full,
    backgroundColor: c.neutrals.surface,
    borderWidth: 1.5, borderColor: c.neutrals.border,
  },
  info: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: c.overlays.primarySoft, padding: spacing.md,
    borderRadius: radii.lg, marginBottom: spacing.lg,
  },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1.5, borderColor: c.neutrals.border, marginBottom: 8 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  pkgGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: spacing.md },
  pkgCard: { width: "48%", padding: spacing.md, borderRadius: radii.lg, borderWidth: 1.5, borderColor: c.neutrals.border, backgroundColor: c.neutrals.surface, alignItems: "center", justifyContent: "center", minHeight: 88 },
  pkgCardActive: { backgroundColor: c.primary.base, borderColor: c.primary.base },
  qrBox: { backgroundColor: c.neutrals.surface, padding: spacing.xl, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", marginTop: spacing.lg },
  successBox: { backgroundColor: c.overlays.successSoft, padding: spacing.xl, borderRadius: radii.xl, alignItems: "center", marginTop: spacing.lg },
  opChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  opChipBrand: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radii.md, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border, minWidth: 150 },
  opIconWrap: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  savedCardChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 9, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  modalHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: c.neutrals.border },
  limitsRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, padding: 14, borderRadius: radii.lg, marginTop: spacing.lg, borderWidth: 1, borderColor: c.primary.base + "33" },
  cashInfoBox: { flexDirection: "row", alignItems: "flex-start", backgroundColor: c.overlays.successSoft, borderWidth: 1, borderColor: c.accent.base, borderRadius: radii.xl, padding: spacing.md, marginBottom: spacing.md },
  pinSheetBg: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  pinSheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
});
