import React, { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, Platform, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, ScrollView } from "react-native";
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
import { goBack } from "../../src/utils/goBack";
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

// Opérateurs proposables en saisie manuelle du numéro (sans compte enregistré).
const MOMO_OPERATORS: { key: string; label: string }[] = [
  { key: "orange", label: "Orange Money" },
  { key: "mtn", label: "MTN MoMo" },
  { key: "wave", label: "Wave" },
  { key: "moov", label: "Moov Money" },
  { key: "free", label: "Free Money" },
  { key: "airtel", label: "Airtel Money" },
];
const normOp = (s: string) => String(s || "").toLowerCase().replace(/[\s_-]+/g, "");
// Canaux de recharge : l'espèces via agent/agence est le canal PRINCIPAL
// (modèle SENDBID — encaissement réciproque QR avec PAYBID), complété par
// les canaux digitaux quand ils sont configurés.
const METHODS: { key: Method; label: string; icon: any; desc: string; available: boolean }[] = [
  { key: "cash", label: "Espèces", icon: "storefront-outline", desc: "Déposez des espèces chez un agent ou une agence — présentez votre QR ou scannez le sien.", available: true },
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
  // Comptes Mobile Money enregistrés — réutilisables dans le flux de recharge
  // (les cartes/PayPal ne sont PAS listées : la saisie se fait sur la page
  // hébergée du provider, le choix local n'aurait aucun effet).
  const [savedMomos, setSavedMomos] = useState<any[]>([]);
  const [selectedMomo, setSelectedMomo] = useState<any | null>(null);
  useEffect(() => {
    // __silent sur tous ces chargements : leurs catch gèrent déjà l'état
    // (ou affichent leur propre toast) — l'intercepteur axios ne doit pas
    // toaster « introuvable » en plus (ex : endpoints pas encore déployés).
    api.get("/payments/availability", { __silent: true } as any).then((r) => { setPaypalEnabled(!!r.data?.paypal); setAvail(r.data || {}); }).catch(() => setPaypalEnabled(false));
    api.get("/payments/packages", { __silent: true } as any).then((r) => {
      const c = r?.data?.custom;
      if (c && typeof c.min === "number" && typeof c.max === "number") setCardLimits({ min: c.min, max: c.max });
      setCardEnabled(r?.data?.enabled !== false);
    }).catch(() => setCardEnabled(null));
    api.get("/momo/status", { __silent: true } as any).then((r) => setMomoEnabled(!!r.data?.collect_enabled)).catch(() => setMomoEnabled(false));
    api.get("/payment-methods", { __silent: true } as any).then((r) => {
      const mm = (r.data || []).filter((m: any) => m.type === "momo");
      setSavedMomos(mm);
      if (mm.length) setSelectedMomo(mm[0]);
    }).catch(() => {
      // Échec non bloquant mais jamais silencieux : l'utilisateur sait que
      // ses comptes enregistrés ne se sont pas chargés.
      showToast("Vos comptes enregistrés n'ont pas pu être chargés — saisie manuelle disponible.", "info");
    });
  }, []);
  const cardMax: number = Math.min(KYC_MAX_BY_TIER[kycTier] ?? cardLimits.max, cardLimits.max); // cap admin-configurable (platform_settings)
  // Estimation FX : la carte est débitée en EUR mais le crédit arrive en devise du wallet (XAF…)
  const [fxRate, setFxRate] = useState<number | null>(null);
  useEffect(() => {
    if (walletCcy === "EUR") { setFxRate(null); return; }
    api.get(`/transfers/fx-rate`, { params: { from_currency: "EUR", to_currency: walletCcy }, __silent: true } as any)
      .then((r) => setFxRate(Number(r.data?.rate) || null))
      .catch(() => setFxRate(null));
  }, [walletCcy]);
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Card / Stripe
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
  // Dispo par pays du user (règle boss) : momo/paypal masqués si le pays ne
  // les prend pas — espèces reste toujours proposé.
  const [avail, setAvail] = useState<{ paypal?: boolean; momo?: boolean }>({});
  // Méthode masquée par la dispo pays → retour sur Espèces.
  useEffect(() => {
    if ((method === "momo" && avail.momo === false) || (method === "paypal" && avail.paypal === false)) {
      setMethod("cash");
    }
  }, [avail, method]);
  const [momoCheckoutUrl, setMomoCheckoutUrl] = useState<string | null>(null);
  const [momoPendingTx, setMomoPendingTx] = useState<string | null>(null);
  const [momoPinModal, setMomoPinModal] = useState(false);
  // Poll statut collecte — COMPLETED → crédit + succès ; FAILED → échec honnête.
  // Plafond ~5 min : sans limite, un webhook jamais reçu laissait l'écran
  // « en cours » tourner indéfiniment sans rien dire à l'utilisateur.
  useEffect(() => {
    if (!momoPendingTx) return;
    let stopped = false;
    let attempts = 0;
    const tick = async () => {
      try {
        const { data } = await api.get(`/momo/recharge/${momoPendingTx}`, { __silent: true } as any);
        if (data?.status === "COMPLETED") {
          stopped = true; setMomoPendingTx(null); setMomoCheckoutUrl(null);
          await refreshMe(); paymentFeedback();
          setPaid({ amount: parseFloat(amount.replace(",", ".")), currency: walletCcy });
        } else if (data?.status === "FAILED") {
          stopped = true; setMomoPendingTx(null); setMomoCheckoutUrl(null);
          setErr("La collecte mobile money a échoué — réessayez ou changez de moyen de paiement.");
        }
      } catch {}
      attempts += 1;
      if (!stopped && attempts >= 100) {
        stopped = true; setMomoPendingTx(null); setMomoCheckoutUrl(null);
        setErr("La confirmation prend plus de temps que prévu — si vous avez validé le paiement sur votre téléphone, il apparaîtra dans vos opérations. Sinon réessayez.");
        return;
      }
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
    api.get("/wallet/cashin/pending", { __silent: true } as any).then((r) => setPendingCashins(r.data?.items || [])).catch(() => {
      // Un dépôt préparé par un agent pourrait passer inaperçu — on prévient.
      showToast("Impossible de vérifier vos dépôts en attente — rechargez la page.", "info");
    });
  }, [paid]);
  const confirmPendingCashin = async (pin?: string, transactionToken?: string) => {
    if (!pendingPinFor) return;
    setErr(null); setLoading(true);
    try {
      const { data } = await api.post("/wallet/cashin/confirm", {
        intent_id: pendingPinFor, pin: pin || undefined, transaction_token: transactionToken,
      }, { __silent: true } as any);
      setPendingPinFor(null);
      setPendingCashins((l) => l.filter((i) => i.id !== pendingPinFor));
      showToast("Dépôt validé — l'agent finalise la remise.", "success");
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  useEffect(() => {
    return () => { if (pollTimer.current) clearTimeout(pollTimer.current); };
  }, []);

  const startCard = async () => {
    setErr(null); setPaid(null);
    if (!isFullyVerified(user)) { setErr(FINANCIAL_OPS_BLOCKED_MSG); return; }
    if (cardEnabled === false) { setErr("Le paiement par carte n'est pas encore activé sur ce compte. Veuillez utiliser une autre méthode disponible ou réessayer plus tard."); return; }
    const v = parseFloat(customAmount.replace(",", "."));
    if (!v || v <= 0) { setErr("Saisissez un montant valide"); return; }
    if (v < cardLimits.min || v > cardMax) { setErr(`Montant compris entre ${cardLimits.min} € et ${cardMax} €`); return; }
    setLoading(true);
    try {
      const { data } = await api.post("/payments/checkout/session", { origin_url: ORIGIN, amount: v }, { __silent: true } as any);
      setSessionId(data.session_id); setCheckoutUrl(data.url);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const pollStatus = async (sid: string, attempts = 0) => {
    // ~5 min : un 3DS lent dépasse les anciens 60 s et affichait un faux
    // échec alors que le webhook créditait plus tard.
    if (attempts > 150) { setPolling(false); setErr("Vérification en cours — votre crédit arrivera automatiquement, vérifiez votre solde dans quelques minutes."); return; }
    try {
      const { data } = await api.get(`/payments/checkout/status/${sid}`, { __silent: true } as any);
      if (data.payment_status === "paid") { setPolling(false); setPaid({ amount: data.amount, currency: data.currency || walletCcy }); paymentFeedback(); await refreshMe(); return; }
      if (data.status === "expired") { setPolling(false); setErr("Session expirée"); return; }
    } catch {}
    pollTimer.current = setTimeout(() => pollStatus(sid, attempts + 1), 2000);
  };

  const onWebViewNavChange = (event: { url: string }) => {
    if (!sessionId) return;
    const u = event.url || "";
    if (u.includes("cancelled=1") || u.includes("/payments/cancel")) { setCheckoutUrl(null); setErr("Paiement annulé."); return; }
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
        amount: parseFloat(amount.replace(",", ".")), phone: momoNumber, operator: momoOp,
        pin: pin || undefined, transaction_token: transactionToken,
      }, { __silent: true } as any);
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

  // Lien d'approbation conservé pour rouvrir la fenêtre PayPal si la
  // capture est refusée (ORDER_NOT_APPROVED — fenêtre fermée trop tôt).
  const pplApproveLink = useRef<string | null>(null);

  const submitPaypal = async () => {
    setErr(null);
    if (!isFullyVerified(user)) { setErr(FINANCIAL_OPS_BLOCKED_MSG); return; }
    setLoading(true);
    try {
      const a = parseFloat(amount.replace(",", "."));
      if (!a || a <= 0) throw new Error("Montant invalide");
      const { data } = await api.post("/paypal/order", { amount: a }, { __silent: true } as any);
      setPplOrderId(data.order_id);
      setPplApproveUrl(data.approve_url);
      pplApproveLink.current = data.approve_url;
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  // Vérification RÉELLE du statut chez PayPal avant d'ouvrir le PIN — une
  // redirection retour ne prouve pas l'approbation (fenêtre fermée tôt).
  // Sans endpoint déployé → true : la capture tranche comme avant.
  const verifyPplApproved = async (): Promise<boolean> => {
    if (!pplOrderId) return false;
    try {
      const { data } = await api.get(`/paypal/order/${pplOrderId}/status`, { __silent: true } as any);
      return !!data?.approved;
    } catch { return true; }
  };

  // Appelé quand le navigateur/WebView signale un retour PayPal : on vérifie
  // l'approbation réelle — sinon on rouvre la fenêtre d'approbation au lieu
  // d'échouer plus tard sur ORDER_NOT_APPROVED.
  const onPaypalReturn = async () => {
    const ok = await verifyPplApproved();
    if (ok) { setPplApproveUrl(null); setPplPinModal(true); return; }
    setPplApproveUrl(pplApproveLink.current);
    showToast("Paiement non encore approuvé — cliquez « Confirmer » dans PayPal.", "info");
  };

  const onPaypalWebViewNav = (event: { url: string }) => {
    const u = event.url || "";
    if (u.includes("/paypal/cancel")) {
      setPplApproveUrl(null); setPplOrderId(null); pplApproveLink.current = null; setErr("Paiement PayPal annulé");
      return;
    }
    if (u.includes("/paypal/return")) {
      onPaypalReturn();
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
      }, { __silent: true } as any);
      await refreshMe();
      setPplPinModal(false); setPplOrderId(null); pplApproveLink.current = null;
      paymentFeedback(); // bip + vibration : paiement PayPal capturé
      setPaid({ amount: data.amount, currency: data.currency || walletCcy });
    } catch (e: any) {
      setErr(apiError(e));
      setPplPinModal(false);
      // 402 = paiement non finalisé chez PayPal (pas approuvé, moyen refusé,
      // fonds insuffisants…) → on rouvre la fenêtre d'approbation pour que
      // l'utilisateur puisse confirmer ou choisir un autre moyen dans PayPal.
      if (e?.response?.status === 402 && pplApproveLink.current) {
        setPplApproveUrl(pplApproveLink.current);
      }
    } finally { setLoading(false); }
  };

  // Polling du dépôt espèces : tant que le QR est affiché, on vérifie toutes
  // les 3 s si l'agent a encaissé → bascule automatique vers l'écran succès.
  useEffect(() => {
    if (!cashDepositId || paid) return;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        const { data } = await api.get(`/wallet/cash-deposit/${cashDepositId}`, { __silent: true } as any);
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
    if (!isFullyVerified(user)) { setErr(FINANCIAL_OPS_BLOCKED_MSG); return; }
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
      }, { __silent: true } as any);
      setCashQrToken(data.qr_token);
      setCashQrExpiresAt(data.expires_at);
      setCashDepositId(data.deposit_id || null);
      setCashPinModal(false);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  return (
    <Screen title="Ajouter de l'argent" back hero scroll={false}>
      <KeyboardAvoidingView behavior={"padding"} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxxl + insets.bottom }}>
          {/* Méthode picker — chips horizontaux comme RETRAIT */}
          <View style={styles.methodsRow}>
            {METHODS.filter((m) => {
              // Règle pays : une méthode non supportée par le pays du user
              // est masquée entièrement — pas seulement grisée.
              if (m.key === "paypal" && avail.paypal === false) return false;
              if (m.key === "momo" && avail.momo === false) return false;
              return true;
            }).map((m) => {
              const available = m.key === "card" ? cardEnabled !== false : m.key === "paypal" ? paypalEnabled : m.key === "momo" ? momoEnabled : m.available;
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
              <Button title="Retour au portefeuille" icon="wallet-outline" onPress={() => goBack(router)} style={{ marginTop: spacing.lg, alignSelf: "stretch" }} />
            </View>
          ) : (
            <View style={{ marginTop: spacing.lg }}>
              {method === "card" ? (
                <>
                  {/* Pas de sélecteur de carte ici : la saisie se fait sur la
                      page sécurisée Stripe (3DS) — afficher les cartes
                      enregistrées laisserait croire qu'elles seront débitées. */}
                  <Input
                    testID="recharge-card-amount"
                    label="Montant à débiter sur la carte (EUR)"
                    value={customAmount}
                    onChangeText={setCustomAmount}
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
                  <Button testID="recharge-pay-card" title={polling ? "Vérification…" : "Payer par carte"} onPress={startCard} loading={loading || polling} disabled={!(parseFloat(customAmount.replace(",", ".")) > 0)} icon="card" />
                </>
              ) : method === "momo" ? (
                <>
                  {/* Comptes momo enregistrés — chips de marque comme RETRAIT,
                      reconnaissance immédiate (icône + couleur + ••••numéro). */}
                  {savedMomos.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 8, paddingBottom: 10 }}>
                      {savedMomos.map((m: any) => {
                        const brand = OP_BRANDS[normOp(m.operator || m.provider || "")] || OP_BRANDS.default;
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
                  {/* Opérateur — en saisie manuelle le choix détermine le provider
                      appelé côté backend (sans compte enregistré on ne peut pas
                      le deviner du numéro). */}
                  <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                    Opérateur
                  </TText>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 8, paddingBottom: 10 }}>
                    {MOMO_OPERATORS.map((op) => {
                      const brand = OP_BRANDS[op.key] || OP_BRANDS.default;
                      const active = normOp(momoOp) === op.key || normOp(momoOp).startsWith(op.key);
                      return (
                        <TouchableOpacity
                          key={op.key}
                          onPress={() => { setMomoOp(op.label); setSelectedMomo(null); }}
                          style={[styles.opChipBrand, { minWidth: 0 }, active && { borderColor: brand.color, backgroundColor: brand.color + "14" }]}
                        >
                          <View style={[styles.opIconWrap, { backgroundColor: brand.color }]}>
                            <Ionicons name={brand.icon as any} size={14} color="white" />
                          </View>
                          <TText variant="caption" weight={active ? "extraBold" : "semiBold"} color={colors.neutrals.textPrimary} numberOfLines={1}>{op.label}</TText>
                          {active ? <Ionicons name="checkmark-circle" size={16} color={brand.color} /> : null}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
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
                    <Button title="Ouvrir la page de paiement" icon="open-outline" onPress={() => { WebBrowser.openBrowserAsync(momoCheckoutUrl).catch(() => showToast("Impossible d'ouvrir la page de paiement — réessayez.", "error")); }} style={{ marginBottom: spacing.sm, backgroundColor: colors.primary.base }} />
                  ) : null}
                  <Button title={`Recharger via ${momoOp}`} onPress={() => setMomoPinModal(true)} loading={loading} disabled={!momoEnabled || !momoNumber || !!momoPendingTx || !(parseFloat(amount.replace(",", ".")) > 0)} icon="phone-portrait-outline" />
                </>
              ) : method === "paypal" ? (
                <>
                  {/* Pas de sélecteur de compte : la connexion PayPal se fait
                      sur leur page hébergée — le compte choisi ici ne serait
                      de toute façon pas celui débité. */}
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
                    Frais plateforme : 0,5% — frais PayPal éventuels en sus
                  </TText>
                  <Button testID="recharge-pay-paypal" title="Payer avec PayPal" onPress={submitPaypal} loading={loading} disabled={!(parseFloat(amount.replace(",", ".")) > 0)} icon="logo-paypal" />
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
                  {cashQrToken ? (
                    <View style={styles.qrBox}>
                      <QRCode value={cashQrToken} size={200} color={colors.primary.base} backgroundColor="white" />
                      <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12 }}>
                        Présentez ce QR à un agent partenaire
                      </TText>
                      <TText variant="caption" weight="bold" color={colors.status.success} align="center" style={{ marginTop: 4 }}>
                        Montant : {parseFloat(amount).toFixed(2)} {walletCcy}
                      </TText>
                      {cashQrExpiresAt ? (
                        <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 2 }}>
                          Expire : {new Date(cashQrExpiresAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                        </TText>
                      ) : null}
                      <Button title="Générer un nouveau QR" icon="refresh" variant="outline" onPress={() => { setCashQrToken(null); setCashQrExpiresAt(null); setCashDepositId(null); }} style={{ marginTop: 12 }} />
                    </View>
                  ) : (
                    <View style={styles.cashCard}>
                      {/* Option 1 — le client scanne le QR affiché par l'agent */}
                      <TouchableOpacity testID="recharge-cash-scan" style={styles.cashOption} onPress={() => router.push("/wallet/cashin-agent" as any)} activeOpacity={0.7}>
                        <View style={styles.cashOptionIcon}>
                          <Ionicons name="scan" size={20} color={colors.primary.base} />
                        </View>
                        <View style={{ flex: 1, marginLeft: spacing.md }}>
                          <TText variant="body" weight="bold">Scanner le QR de l'agent</TText>
                          <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                            L'agent affiche son code — scannez et déposez
                          </TText>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                      </TouchableOpacity>

                      <View style={styles.cashDivider}>
                        <View style={styles.cashDividerLine} />
                        <TText variant="label" weight="bold" color={colors.neutrals.textTertiary} style={{ marginHorizontal: spacing.sm }}>OU</TText>
                        <View style={styles.cashDividerLine} />
                      </View>

                      {/* Option 2 — le client présente SON QR à l'agent */}
                      <TText variant="label" weight="bold" color={colors.neutrals.textSecondary}>Présentez votre QR à l'agent</TText>
                      <Input label={`Montant à déposer (${walletCcy})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" />
                      <Button
                        testID="recharge-cash-qr"
                        title="Générer mon QR"
                        icon="qr-code"
                        variant="outline"
                        onPress={startCashQr}
                        disabled={!(parseFloat(amount.replace(",", ".")) > 0)}
                      />
                    </View>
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
        <View style={{ flex: 1, backgroundColor: colors.neutrals.surface, paddingBottom: insets.bottom }}>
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
                    setCheckoutUrl(null);
                    // La vérité est serveur, pas le type de fermeture du
                    // navigateur (popup fermée tôt, redirect manqué…) — un
                    // paiement payé affiche le succès même en « dismiss ».
                    if (sessionId) {
                      if (r.type === "success") { setPolling(true); pollStatus(sessionId); return; }
                      try {
                        const { data } = await api.get(`/payments/checkout/status/${sessionId}`, { __silent: true } as any);
                        if (data?.payment_status === "paid") {
                          paymentFeedback(); await refreshMe();
                          setPaid({ amount: data.amount, currency: data.currency || walletCcy });
                          return;
                        }
                      } catch {}
                      setErr("Paiement annulé ou incomplet — aucun montant débité.");
                    }
                  } catch (e) {
                    // Toast : la modale est ouverte, une erreur inline serait
                    // masquée derrière elle.
                    showToast("Impossible d'ouvrir la page de paiement Stripe — réessayez.", "error");
                  }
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
                    setPplApproveUrl(null);
                    if (r.type === "success") {
                      // Retour détecté ≠ approbation — on vérifie le statut
                      // réel chez PayPal avant d'ouvrir le PIN.
                      onPaypalReturn();
                    } else {
                      // Dismiss : l'utilisateur a peut-être approuvé puis
                      // fermé la popup — on vérifie avant de déclarer annulé.
                      const ok = await verifyPplApproved();
                      if (ok) { onPaypalReturn(); }
                      else {
                        setPplOrderId(null); pplApproveLink.current = null;
                        setErr("Paiement PayPal annulé");
                      }
                    }
                  } catch (e) {
                    showToast("Impossible d'ouvrir la page PayPal — réessayez.", "error");
                  }
                }}
              />
              <Button title="J'ai approuvé — Continuer" variant="outline" style={{ marginTop: 8 }} onPress={onPaypalReturn} />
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
  qrBox: { backgroundColor: c.neutrals.surface, padding: spacing.xl, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", marginTop: spacing.lg },
  successBox: { backgroundColor: c.overlays.successSoft, padding: spacing.xl, borderRadius: radii.xl, alignItems: "center", marginTop: spacing.lg },
  opChipBrand: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radii.md, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border, minWidth: 150 },
  opIconWrap: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  modalHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: c.neutrals.border },
  limitsRow: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, padding: 14, borderRadius: radii.lg, marginTop: spacing.lg, borderWidth: 1, borderColor: c.primary.base + "33" },
  cashCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.lg },
  cashOption: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.xs },
  cashOptionIcon: { width: 44, height: 44, borderRadius: radii.lg, backgroundColor: c.overlays.primarySoft, alignItems: "center", justifyContent: "center" },
  cashDivider: { flexDirection: "row", alignItems: "center", marginVertical: spacing.lg },
  cashDividerLine: { flex: 1, height: 1, backgroundColor: c.neutrals.border },
});
