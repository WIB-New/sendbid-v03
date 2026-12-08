import React, { useEffect, useRef, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, Platform, TouchableOpacity, ActivityIndicator, Animated, Modal, ScrollView, TextInput } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as WebBrowser from "expo-web-browser";
import QRCode from "react-native-qrcode-svg";
import { Screen } from "../../src/components/Screen";
import { StepIndicator } from "../../src/components/StepIndicator";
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
import { currencyLabel } from "../../src/utils/money";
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

// Apparition animée (fondu + glissement léger) — utilisée pour les alertes
// qui surgissent pendant la saisie et pour les cartes qui entrent en scène
// en cascade. L'animation ne se joue qu'au montage du composant.
function FadeSlideIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: any }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 320, delay, useNativeDriver: true }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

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
  // ── Tunnel guidé (même logique que les transferts) ──
  // Étape 1 : montant — validé en direct (plafonds KYC, statut, pays)
  // Étape 2 : mode de recharge — filtré selon montant/statut/pays/dispo
  // Étape 3 : paiement — récapitulatif + validation finale
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // ── Transitions animées entre étapes (style moderne) ──
  // Glissement directionnel : avancer → la page entre par la droite ;
  // reculer → elle revient par la gauche. Fade + slide courts (320 ms).
  const [animStep, setAnimStep] = useState<1 | 2 | 3>(1);
  const stepFade = useRef(new Animated.Value(1)).current;
  const stepSlide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (step === animStep) return;
    const dir = step > animStep ? 1 : -1;
    Animated.parallel([
      Animated.timing(stepFade, { toValue: 0, duration: 110, useNativeDriver: true }),
      Animated.timing(stepSlide, { toValue: -28 * dir, duration: 110, useNativeDriver: true }),
    ]).start(() => {
      setAnimStep(step);
      stepSlide.setValue(28 * dir);
      Animated.parallel([
        Animated.timing(stepFade, { toValue: 1, duration: 210, useNativeDriver: true }),
        Animated.timing(stepSlide, { toValue: 0, duration: 210, useNativeDriver: true }),
      ]).start();
    });
  }, [step, animStep, stepFade, stepSlide]);
  const [method, setMethod] = useState<Method | null>(null);
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Montant saisi en devise du WALLET — pour les canaux débités en EUR
  // (carte, PayPal) on convertit via le taux FX affiché.
  const amountNum = parseFloat((amount || "").replace(",", ".")) || 0;
  const eurAmount = walletCcy === "EUR" ? amountNum : fxRate ? amountNum / fxRate : 0;
  // Les plafonds carte sont définis en EUR côté serveur, mais l'utilisateur
  // raisonne dans la devise de SON portefeuille — on convertit l'affichage.
  const capLabel = (eur: number) => {
    if (walletCcy === "EUR" || !fxRate) return `${eur} €`;
    return `≈ ${Math.round(eur * fxRate).toLocaleString("fr-FR")} ${currencyLabel(walletCcy)}`;
  };
  // Card / Stripe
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
  // Méthode devenue indisponible (dispo pays chargée après sélection) → on
  // revient au choix du mode plutôt que de laisser un formulaire inutilisable.
  useEffect(() => {
    if ((method === "momo" && avail.momo === false) || (method === "paypal" && avail.paypal === false)) {
      setMethod(null);
      setStep(2);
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
    // La carte est débitée en EUR — conversion depuis la devise du wallet.
    const v = eurAmount;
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
      // PayPal débite en EUR — conversion depuis la devise du wallet.
      const a = eurAmount;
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

  // ── Évaluation des méthodes pour l'étape 2 ──
  // Filtrage boss : le client ne voit activées que les méthodes réellement
  // utilisables pour SON montant, SON statut, SON pays — les autres
  // affichent la raison précise (jamais de fausse promesse).
  type MethodEval = { key: Method; eligible: boolean; reason?: string; detail?: string };
  const METHOD_EVALS: MethodEval[] = METHODS.map((m) => {
    if (m.key === "cash") {
      return { key: m.key, eligible: true, detail: m.desc };
    }
    if (m.key === "card") {
      if (cardEnabled === false) return { key: m.key, eligible: false, reason: "Paiement par carte temporairement indisponible — réessayez plus tard ou choisissez un autre mode." };
      if (walletCcy !== "EUR" && !fxRate) return { key: m.key, eligible: false, reason: "Taux de change indisponible — impossible de vérifier les limites carte pour l'instant." };
      if (eurAmount < cardLimits.min) return { key: m.key, eligible: false, reason: `Minimum ${capLabel(cardLimits.min)} par carte — augmentez le montant ou choisissez un autre mode.` };
      if (eurAmount > cardMax) return { key: m.key, eligible: false, reason: `Maximum ${capLabel(cardMax)} par carte à votre niveau de vérification (Tier ${kycTier}).` };
      return { key: m.key, eligible: true, detail: walletCcy === "EUR" ? m.desc : `Visa / Mastercard / 3DS — débit ≈ ${eurAmount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €` };
    }
    if (m.key === "momo") {
      if (avail.momo === false) return { key: m.key, eligible: false, reason: "Mobile money non disponible dans votre pays de résidence." };
      if (!momoEnabled) return { key: m.key, eligible: false, reason: "Canal en cours d'activation — bientôt disponible." };
      return { key: m.key, eligible: true };
    }
    if (avail.paypal === false) return { key: m.key, eligible: false, reason: "PayPal non disponible dans votre pays de résidence." };
    if (!paypalEnabled) return { key: m.key, eligible: false, reason: "PayPal temporairement indisponible." };
    if (walletCcy !== "EUR" && !fxRate) return { key: m.key, eligible: false, reason: "Taux de change indisponible — réessayez dans un instant." };
    return { key: m.key, eligible: true, detail: walletCcy === "EUR" ? m.desc : `Recharge sécurisée — débit ≈ ${eurAmount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €` };
  });
  return (
    <Screen title="Ajouter de l'argent" back hero scroll={false}>
      <View style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxxl + insets.bottom }}>
          {paid ? null : <StepIndicator testID="recharge-steps" step={step} total={3} />}

          <Animated.View style={{ opacity: stepFade, transform: [{ translateX: stepSlide }] }}>
          {paid ? (
            <View style={styles.successBox}>
              <Ionicons name="checkmark-circle" size={36} color={colors.status.success} />
              <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 8 }}>Recharge confirmée</TText>
              <TText variant="body" color={colors.neutrals.textSecondary} align="center">+{paid.amount.toFixed(2)} {paid.currency || walletCcy} crédités</TText>
              <Button title="Retour au portefeuille" icon="wallet-outline" onPress={() => goBack(router)} style={{ marginTop: spacing.lg, alignSelf: "stretch" }} />
            </View>
          ) : animStep === 1 ? (
            <>
              {/* ══ ÉTAPE 1 — MONTANT ══
                  Validation EN DIRECT à la saisie : statut du compte, niveau
                  KYC, plafonds. Le client sait immédiatement ce qui est
                  possible — aucune mauvaise surprise à la fin. */}
              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginBottom: 4 }}>
                Quel montant voulez-vous ajouter ?
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginBottom: spacing.md }}>
                Montant crédité sur votre portefeuille en {currencyLabel(walletCcy)}.
              </TText>

              {!isFullyVerified(user) ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="shield-half-outline" size={18} color={colors.status.error} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" weight="bold" color={colors.status.error}>
                      Compte non vérifié
                    </TText>
                    <TText variant="label" color={colors.neutrals.textPrimary} style={{ marginTop: 2 }}>
                      {FINANCIAL_OPS_BLOCKED_MSG}
                    </TText>
                    <TouchableOpacity onPress={() => router.push("/personal-info" as any)} style={{ marginTop: 6 }}>
                      <TText variant="label" weight="extraBold" color={colors.primary.base}>Vérifier mon compte →</TText>
                    </TouchableOpacity>
                  </View>
                </FadeSlideIn>
              ) : null}

              {/* Hero montant — grande saisie centrée style fintech :
                  le montant est la star de l'écran, la devise en suffixe,
                  l'équivalent EUR en direct en dessous. */}
              <View style={styles.heroAmountWrap}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <TextInput
                    testID="recharge-amount"
                    value={amount}
                    onChangeText={(v: string) => { setAmount(v.replace(",", ".")); setErr(null); }}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={colors.neutrals.textTertiary}
                    autoFocus={Platform.OS !== "web"}
                    style={[styles.heroAmountInput, {
                      color: amountNum > 0 ? colors.primary.base : colors.neutrals.textTertiary,
                      width: Math.max(64, Math.max(amount.length, 1) * 26),
                    }]}
                  />
                  <TText variant="title" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                    {currencyLabel(walletCcy)}
                  </TText>
                </View>
                {walletCcy !== "EUR" && amountNum > 0 && fxRate ? (
                  <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 2 }}>
                    ≈ {eurAmount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €
                  </TText>
                ) : null}
              </View>

              {/* Montants rapides — accélère la saisie des montants courants */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginBottom: spacing.md }}>
                {(walletCcy === "EUR" ? [10, 20, 50, 100] : [5000, 10000, 25000, 50000]).map((v) => (
                  <TouchableOpacity
                    key={v}
                    testID={`recharge-quick-${v}`}
                    onPress={() => { setAmount(String(v)); setErr(null); }}
                    style={[styles.quickChip, amountNum === v && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                  >
                    <TText variant="caption" weight="bold" color={amountNum === v ? colors.primary.base : colors.neutrals.textPrimary}>
                      {v.toLocaleString("fr-FR")}
                    </TText>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Messages de validation EN DIRECT — erreurs bloquantes,
                  avertissements, informations. Chaque niveau a sa couleur. */}
              {amount.trim().length > 0 && !(amountNum > 0) ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.status.error} />
                  <TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>
                    Saisissez un montant valide supérieur à zéro.
                  </TText>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 && walletCcy !== "EUR" && !fxRate ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.infoSoft }]}>
                  <Ionicons name="time-outline" size={18} color={colors.status.info} />
                  <TText variant="caption" color={colors.status.info} style={{ flex: 1, marginLeft: 8 }}>
                    Chargement du taux de change — les équivalents EUR seront affichés à l'étape suivante.
                  </TText>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 && eurAmount > 0 && eurAmount > cardMax ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.pendingSoft }]}>
                  <Ionicons name="warning-outline" size={18} color={colors.status.pending} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" color={colors.neutrals.textPrimary}>
                      Au-delà de {capLabel(cardMax)}, la carte bancaire ne sera pas proposée (plafond de votre niveau de vérification). Les espèces et le mobile money restent disponibles.
                    </TText>
                    <TouchableOpacity testID="recharge-limits-link" onPress={() => router.push("/limits" as any)} style={{ marginTop: 6, alignSelf: "flex-start" }}>
                      <TText variant="caption" weight="bold" color={colors.primary.base}>Augmenter mes plafonds →</TText>
                    </TouchableOpacity>
                  </View>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 && eurAmount > 0 && eurAmount < cardLimits.min ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.infoSoft }]}>
                  <Ionicons name="information-circle-outline" size={18} color={colors.status.info} />
                  <TText variant="caption" color={colors.status.info} style={{ flex: 1, marginLeft: 8 }}>
                    En dessous de {capLabel(cardLimits.min)}, la carte ne sera pas proposée — espèces et mobile money restent disponibles.
                  </TText>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.primarySoft }]}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary.base} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" color={colors.neutrals.textPrimary}>
                      Niveau de vérification : Tier {kycTier} — plafond carte {capLabel(cardMax)}/mois.
                    </TText>
                    {kycTier < 3 ? (
                      <TouchableOpacity testID="recharge-tier-link" onPress={() => router.push("/limits" as any)} style={{ marginTop: 6, alignSelf: "flex-start" }}>
                        <TText variant="caption" weight="bold" color={colors.primary.base}>Passer au niveau supérieur →</TText>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </FadeSlideIn>
              ) : null}

              <Button
                testID="recharge-step1-next"
                title="Continuer"
                icon="arrow-forward"
                onPress={() => { setErr(null); setStep(2); }}
                disabled={!isFullyVerified(user) || !(amountNum > 0)}
                style={{ marginTop: spacing.sm }}
              />
            </>
          ) : animStep === 2 ? (
            <>
              {/* ══ ÉTAPE 2 — MODE DE RECHARGE ══
                  Seules les méthodes RÉELLEMENT utilisables par ce client
                  (montant saisi, statut, KYC, pays, disponibilité serveur)
                  sont activées — les autres affichent la raison exacte. */}
              <TouchableOpacity testID="recharge-back-1" onPress={() => setStep(1)} style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.sm }}>
                <Ionicons name="chevron-back" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="semiBold" color={colors.primary.base}>
                  {amountNum.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} {currencyLabel(walletCcy)} — modifier
                </TText>
              </TouchableOpacity>

              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginBottom: spacing.lg }}>
                Choisissez votre mode de recharge
              </TText>

              {METHOD_EVALS.map((ev, idx) => {
                const m = METHODS.find((x) => x.key === ev.key)!;
                return (
                  // Entrée en cascade : chaque carte glisse en scène l'une
                  // après l'autre, et s'enfonce légèrement au toucher.
                  <FadeSlideIn key={ev.key} delay={idx * 90}>
                  <TouchableOpacity
                    testID={`recharge-method-${ev.key}`}
                    disabled={!ev.eligible}
                    onPress={() => { setMethod(ev.key); setErr(null); setStep(3); }}
                    activeOpacity={0.6}
                    style={[styles.methodCard, !ev.eligible && { opacity: 0.55 }]}
                  >
                    <View style={[styles.methodIconWrap, { backgroundColor: ev.eligible ? colors.overlays.primarySoft : colors.neutrals.surface }]}>
                      <Ionicons name={m.icon} size={20} color={ev.eligible ? colors.primary.base : colors.neutrals.textTertiary} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.md }}>
                      <TText variant="body" weight="bold" color={ev.eligible ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
                        {m.label}
                      </TText>
                      {ev.eligible ? (
                        <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                          {ev.detail || m.desc}
                        </TText>
                      ) : (
                        <TText variant="label" color={colors.status.pending} style={{ marginTop: 2 }}>
                          {ev.reason}
                        </TText>
                      )}
                    </View>
                    {ev.eligible ? (
                      <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                    ) : (
                      <Ionicons name="lock-closed-outline" size={16} color={colors.neutrals.textTertiary} />
                    )}
                  </TouchableOpacity>
                  </FadeSlideIn>
                );
              })}

              <View style={styles.info}>
                <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
                <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
                  Les modes affichés dépendent de votre montant, de votre niveau de vérification et de votre pays de résidence.
                </TText>
              </View>
            </>
          ) : (
            <>
              {/* ══ ÉTAPE 3 — PAIEMENT / VALIDATION ══ */}
              <TouchableOpacity testID="recharge-back-2" onPress={() => { setStep(2); setErr(null); }} style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.sm }}>
                <Ionicons name="chevron-back" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="semiBold" color={colors.primary.base}>
                  {amountNum.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} {currencyLabel(walletCcy)} · {METHODS.find((x) => x.key === method)?.label} — modifier
                </TText>
              </TouchableOpacity>

              {/* Récapitulatif avant validation — le client voit exactement
                  ce qui sera débité et crédité avant de confirmer. */}
              <FadeSlideIn style={styles.recapBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>Montant crédité</TText>
                  <TText variant="caption" weight="extraBold">{amountNum.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} {currencyLabel(walletCcy)}</TText>
                </View>
                {(method === "card" || method === "paypal") && eurAmount > 0 ? (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>Débité en EUR</TText>
                    <TText variant="caption" weight="bold">≈ {eurAmount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €</TText>
                  </View>
                ) : null}
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>Mode</TText>
                  <TText variant="caption" weight="bold">{METHODS.find((x) => x.key === method)?.label}</TText>
                </View>
              </FadeSlideIn>

              {method === "card" ? (
                <>
                  {/* Pas de sélecteur de carte ici : la saisie se fait sur la
                      page sécurisée Stripe (3DS) — afficher les cartes
                      enregistrées laisserait croire qu'elles seront débitées. */}
                  {walletCcy !== "EUR" ? (
                    <View style={[styles.info, { backgroundColor: colors.overlays.successSoft }]}>
                      <Ionicons name="swap-horizontal-outline" size={18} color={colors.status.success} />
                      <TText variant="caption" color={colors.neutrals.textPrimary} style={{ marginLeft: 6, flex: 1 }}>
                        Votre wallet est en {currencyLabel(walletCcy)} — le montant EUR débité sera converti automatiquement
                      </TText>
                    </View>
                  ) : null}
                  <Button testID="recharge-pay-card" title={polling ? "Vérification…" : `Payer ${eurAmount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} € par carte`} onPress={startCard} loading={loading || polling} icon="card" />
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
                  <Button title={`Recharger ${amountNum.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${currencyLabel(walletCcy)} via ${momoOp}`} onPress={() => setMomoPinModal(true)} loading={loading} disabled={!momoEnabled || !momoNumber || !!momoPendingTx} icon="phone-portrait-outline" />
                </>
              ) : method === "paypal" ? (
                <>
                  {/* Pas de sélecteur de compte : la connexion PayPal se fait
                      sur leur page hébergée — le compte choisi ici ne serait
                      de toute façon pas celui débité. */}
                  {walletCcy !== "EUR" ? (
                    <View style={[styles.info, { backgroundColor: colors.overlays.successSoft }]}>
                      <Ionicons name="swap-horizontal-outline" size={18} color={colors.status.success} />
                      <TText variant="caption" color={colors.neutrals.textPrimary} style={{ marginLeft: 6, flex: 1 }}>
                        Votre wallet est en {currencyLabel(walletCcy)} — le montant EUR débité sera converti automatiquement
                      </TText>
                    </View>
                  ) : null}
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 8, marginTop: 4 }}>
                    Frais plateforme : 0,5% — frais PayPal éventuels en sus
                  </TText>
                  <Button testID="recharge-pay-paypal" title={`Payer ${eurAmount.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} € avec PayPal`} onPress={submitPaypal} loading={loading} icon="logo-paypal" />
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
                        Montant : {amountNum.toFixed(2)} {currencyLabel(walletCcy)}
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
                      <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                        Présentez votre QR à l'agent — montant : {amountNum.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} {currencyLabel(walletCcy)}
                      </TText>
                      <Button
                        testID="recharge-cash-qr"
                        title="Générer mon QR"
                        icon="qr-code"
                        variant="outline"
                        onPress={startCashQr}
                      />
                    </View>
                  )}
                </>
              ) : null}

              {err ? <TText variant="caption" color={colors.status.error} style={{ marginTop: 8 }}>{err}</TText> : null}
            </>
          )}
          </Animated.View>
        </ScrollView>
      </View>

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
        subtitle={`Confirmez la recharge de ${amount} ${currencyLabel(walletCcy)} vers ${momoOp} (${momoNumber})`}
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
  heroAmountWrap: { alignItems: "center", marginBottom: spacing.lg, paddingVertical: spacing.md },
  heroAmountInput: { fontSize: 42, fontWeight: "800", textAlign: "center", padding: 0 },
  alertBox: { flexDirection: "row", alignItems: "flex-start", padding: spacing.md, borderRadius: radii.lg, marginBottom: spacing.md },
  quickChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  methodCard: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md, marginBottom: spacing.sm, shadowColor: "#022a6b", shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  methodIconWrap: { width: 44, height: 44, borderRadius: radii.lg, alignItems: "center", justifyContent: "center" },
  recapBox: { backgroundColor: c.overlays.primarySoft, borderRadius: radii.xl, padding: spacing.lg, marginBottom: spacing.lg },
});
