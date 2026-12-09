import React, { useEffect, useRef, useState } from "react";
import { t, useLocale, localeTag } from "../../src/i18n";
import { View, StyleSheet, Platform, TouchableOpacity, ActivityIndicator, Animated, Modal, ScrollView, TextInput,
  BackHandler,
} from "react-native";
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
import { ResultScreen } from "../../src/components/ResultScreen";
import { FadeSlideIn } from "../../src/components/FadeSlideIn";
import { api, apiError } from "../../src/api";
import { goBack } from "../../src/utils/goBack";
import { showToast } from "../../src/toastBus";
import { useAuth } from "../../src/store";
import { financialOpsBlockedMsg, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { currencyLabel, ccy } from "../../src/utils/money";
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
// Canaux de recharge — construits dans le composant pour suivre la locale
// (les labels sont traduits via t(), cf. rechargeFlow.*).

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
  // Nombres/dates formatés dans la locale active (fr-FR, en-GB…).
  const loc = localeTag();
  // Canaux de recharge : l'espèces via agent/agence est le canal PRINCIPAL
  // (modèle SENDBID — encaissement réciproque QR avec PAYBID), complété par
  // les canaux digitaux quand ils sont configurés.
  const METHODS: { key: Method; label: string; icon: any; desc: string }[] = [
    { key: "cash", label: t("rechargeFlow.mCash"), icon: "storefront-outline", desc: t("rechargeFlow.mCashDesc") },
    { key: "card", label: t("rechargeFlow.mCard"), icon: "card-outline", desc: t("rechargeFlow.mCardDesc") },
    { key: "momo", label: t("rechargeFlow.mMomo"), icon: "phone-portrait-outline", desc: t("rechargeFlow.mMomoDesc") },
    { key: "paypal", label: "PayPal", icon: "logo-paypal", desc: t("rechargeFlow.mPaypalDesc") },
  ];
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
      showToast(t("rechargeFlow.toastMethodsFail"), "info");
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

  // Bouton retour physique Android : à l'intérieur du tunnel, il revient à
  // l'étape précédente au lieu de quitter la page.
  useEffect(() => {
    if (step === 1) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setErr(null);
      setStep((step - 1) as 1 | 2 | 3);
      return true;
    });
    return () => sub.remove();
  }, [step]);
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
  // Règle produit : toute erreur (serveur ou validation) s'affiche en TOAST —
  // jamais de bandeau d'alerte permanent dans le parcours.
  useEffect(() => {
    if (!err) return;
    showToast(err, "error");
    // NB : on ne vide PAS err — il alimente aussi submitError des modales PIN
    // (affichage contextuel dans la modale). Aucun affichage inline dans le tunnel.
  }, [err]);
  const [loading, setLoading] = useState(false);
  // Montant saisi en devise du WALLET — pour les canaux débités en EUR
  // (carte, PayPal) on convertit via le taux FX affiché.
  const amountNum = parseFloat((amount || "").replace(",", ".")) || 0;
  const eurAmount = walletCcy === "EUR" ? amountNum : fxRate ? amountNum / fxRate : 0;
  // Les plafonds carte sont définis en EUR côté serveur, mais l'utilisateur
  // raisonne dans la devise de SON portefeuille — on convertit l'affichage.
  const capLabel = (eur: number) => {
    if (walletCcy === "EUR" || !fxRate) return `${eur} €`;
    return `≈ ${Math.round(eur * fxRate).toLocaleString(loc)} ${currencyLabel(walletCcy)}`;
  };
  // Card / Stripe
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [paid, setPaid] = useState<{ amount: number; currency?: string } | null>(null);
  const pollTimer = useRef<any>(null);
  // Timer dédié au poll espèces — séparé du poll carte : un même ref
  // partagé laissait un clearTimeout tuer le mauvais poll.
  const cashPollTimer = useRef<any>(null);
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
          setErr(t("rechargeFlow.errMomoFailed"));
        }
      } catch {}
      attempts += 1;
      if (!stopped && attempts >= 100) {
        stopped = true; setMomoPendingTx(null); setMomoCheckoutUrl(null);
        setErr(t("rechargeFlow.errMomoTimeout"));
        return;
      }
      if (!stopped) setTimeout(tick, 3000);
    };
    const timer = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(timer); };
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
      showToast(t("rechargeFlow.toastPendingFail"), "info");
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
      showToast(t("rechargeFlow.toastDepositOk"), "success");
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  useEffect(() => {
    return () => { if (pollTimer.current) clearTimeout(pollTimer.current); };
  }, []);

  const startCard = async () => {
    setErr(null); setPaid(null);
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    if (cardEnabled === false) { setErr(t("rechargeFlow.errCardOff")); return; }
    // La carte est débitée en EUR — conversion depuis la devise du wallet.
    const v = eurAmount;
    if (!v || v <= 0) { setErr(t("rechargeFlow.errInvalid")); return; }
    if (v < cardLimits.min || v > cardMax) { setErr(t("rechargeFlow.errRange", { min: cardLimits.min, max: cardMax })); return; }
    setLoading(true);
    try {
      const { data } = await api.post("/payments/checkout/session", { origin_url: ORIGIN, amount: v }, { __silent: true } as any);
      setSessionId(data.session_id); setCheckoutUrl(data.url);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const pollStatus = async (sid: string, attempts = 0) => {
    // ~5 min : un 3DS lent dépasse les anciens 60 s et affichait un faux
    // échec alors que le webhook créditait plus tard.
    if (attempts > 150) { setPolling(false); setErr(t("rechargeFlow.errVerifyPending")); return; }
    try {
      const { data } = await api.get(`/payments/checkout/status/${sid}`, { __silent: true } as any);
      if (data.payment_status === "paid") { setPolling(false); setPaid({ amount: data.amount, currency: data.currency || walletCcy }); paymentFeedback(); await refreshMe(); return; }
      if (data.status === "expired") { setPolling(false); setErr(t("rechargeFlow.errSessionExpired")); return; }
    } catch {}
    pollTimer.current = setTimeout(() => pollStatus(sid, attempts + 1), 2000);
  };

  const onWebViewNavChange = (event: { url: string }) => {
    if (!sessionId) return;
    const u = event.url || "";
    if (u.includes("cancelled=1") || u.includes("/payments/cancel")) { setCheckoutUrl(null); setErr(t("rechargeFlow.errCancelled")); return; }
    if (u.includes("session_id=")) { setCheckoutUrl(null); setPolling(true); pollStatus(sessionId); }
  };

  const submitMomo = async (pin?: string, transactionToken?: string) => {
    setErr(null);
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    setLoading(true);
    try {
      // VRAIE collecte via l'agrégateur — /momo/recharge initie le paiement
      // (checkout_url à ouvrir, ou push USSD sur le téléphone du client).
      const { data } = await api.post("/momo/recharge", {
        amount: parseFloat(amount.replace(",", ".")), phone: momoNumber, operator: momoOp,
        pin: pin || undefined, transaction_token: transactionToken,
      }, { __silent: true } as any);
      if (!data.tx_id) { setErr(t("rechargeFlow.errMomoFailed")); return; }
      if (data.checkout_url) {
        // Le provider héberge la page de paiement — l'app l'ouvre puis poll le statut.
        setMomoCheckoutUrl(data.checkout_url);
      } else {
        // USSD push (MTN requesttopay…) — on attend la confirmation webhook.
        showToast(t("rechargeFlow.toastConfirmPhone"), "success");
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
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    setLoading(true);
    try {
      // PayPal débite en EUR — conversion depuis la devise du wallet.
      const a = eurAmount;
      if (!a || a <= 0) { setErr(t("rechargeFlow.errInvalid")); setLoading(false); return; }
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
    showToast(t("rechargeFlow.errNotApproved"), "info");
  };

  const onPaypalWebViewNav = (event: { url: string }) => {
    const u = event.url || "";
    if (u.includes("/paypal/cancel")) {
      setPplApproveUrl(null); setPplOrderId(null); pplApproveLink.current = null; setErr(t("rechargeFlow.errPaypalCancelled"));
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
          showToast(t("rechargeFlow.toastCredited", { amount: Number(data.amount).toFixed(2), ccy: data.currency || walletCcy }), "success");
          return;
        }
        if (data?.status === "EXPIRED") { stopped = true; setCashQrToken(null); setErr(t("rechargeFlow.errQrExpired")); return; }
      } catch {}
      if (!stopped) cashPollTimer.current = setTimeout(tick, 3000);
    };
    const timer = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(timer); if (cashPollTimer.current) clearTimeout(cashPollTimer.current); };
  }, [cashDepositId, paid]);

  const startCashQr = async () => {
    setErr(null);
    if (!isFullyVerified(user)) { setErr(financialOpsBlockedMsg()); return; }
    if (!(amountNum > 0)) { setErr(t("rechargeFlow.errInvalid")); return; }
    setCashPinModal(true);
  };

  const confirmCashQr = async (pin: string, transactionToken?: string) => {
    setErr(null); setLoading(true);
    try {
      const a = parseFloat(amount.replace(",", "."));
      if (!a || a <= 0) { setErr(t("rechargeFlow.errInvalid")); setLoading(false); return; }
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
  // Filtrage boss STRICT : seules les méthodes réellement utilisables sont
  // affichées — pour SON pays, SON montant, SON statut, les services actifs.
  // Un mode indisponible n'apparaît pas du tout (jamais de fausse promesse) —
  // les raisons sont déjà expliquées à l'étape 1 en contexte.
  type MethodEval = { key: Method; eligible: boolean; reason?: string; detail?: string };
  const METHOD_EVALS: MethodEval[] = METHODS.map((m) => {
    if (m.key === "cash") {
      return { key: m.key, eligible: true, detail: m.desc };
    }
    if (m.key === "card") {
      if (cardEnabled === false) return { key: m.key, eligible: false, reason: t("rechargeFlow.mCardDown") };
      if (walletCcy !== "EUR" && !fxRate) return { key: m.key, eligible: false, reason: t("rechargeFlow.mFxDown") };
      if (eurAmount < cardLimits.min) return { key: m.key, eligible: false, reason: t("rechargeFlow.mBelowMin", { cap: capLabel(cardLimits.min) }) };
      if (eurAmount > cardMax) return { key: m.key, eligible: false, reason: t("rechargeFlow.mAboveMax", { cap: capLabel(cardMax), tier: kycTier }) };
      return { key: m.key, eligible: true, detail: walletCcy === "EUR" ? m.desc : t("rechargeFlow.mCardDebit", { amount: eurAmount.toLocaleString(loc, { maximumFractionDigits: 2 }) }) };
    }
    if (m.key === "momo") {
      if (avail.momo === false) return { key: m.key, eligible: false, reason: "__hidden__" };
      if (!momoEnabled) return { key: m.key, eligible: false, reason: t("rechargeFlow.mMomoSoon") };
      return { key: m.key, eligible: true };
    }
    if (avail.paypal === false) return { key: m.key, eligible: false, reason: "__hidden__" };
    if (!paypalEnabled) return { key: m.key, eligible: false, reason: t("rechargeFlow.mPaypalDown") };
    if (walletCcy !== "EUR" && !fxRate) return { key: m.key, eligible: false, reason: t("rechargeFlow.mFxRetry") };
    return { key: m.key, eligible: true, detail: walletCcy === "EUR" ? m.desc : t("rechargeFlow.mPaypalDebit", { amount: eurAmount.toLocaleString(loc, { maximumFractionDigits: 2 }) }) };
  }).filter((ev) => ev.eligible); // seules les méthodes UTILISABLES sont affichées — pays, service actif, montant, KYC
  return (
    <Screen title={t("rechargeFlow.title")} back onBack={paid || step === 1 ? undefined : () => { setErr(null); setStep((step - 1) as 1 | 2 | 3); }} hero scroll={false}>
      <View style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxxl + insets.bottom }}>
          {paid ? null : <StepIndicator testID="recharge-steps" step={step} total={3} />}

          <Animated.View style={{ opacity: stepFade, transform: [{ translateX: stepSlide }] }}>
          {paid ? (
            <ResultScreen
              testID="recharge-success"
              kind="success"
              title={t("rechargeFlow.successTitle")}
              message={t("rechargeFlow.successMsg", { amount: paid.amount.toFixed(2), ccy: currencyLabel(paid.currency || walletCcy) })}
              actionLabel={t("rechargeFlow.backToWallet")}
              actionIcon="wallet-outline"
              onAction={() => goBack(router)}
            />
          ) : animStep === 1 ? (
            <>
              {/* ══ ÉTAPE 1 — MONTANT ══
                  Validation EN DIRECT à la saisie : statut du compte, niveau
                  KYC, plafonds. Le client sait immédiatement ce qui est
                  possible — aucune mauvaise surprise à la fin. */}
              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginBottom: 6, marginTop: spacing.lg }}>
                {t("rechargeFlow.amountTitle")}
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginBottom: spacing.xxl }}>
                {t("rechargeFlow.amountSub", { ccy: currencyLabel(walletCcy) })}
              </TText>

              {!isFullyVerified(user) ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="shield-half-outline" size={18} color={colors.status.error} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" weight="bold" color={colors.status.error}>
                      {t("rechargeFlow.notVerified")}
                    </TText>
                    <TText variant="label" color={colors.neutrals.textPrimary} style={{ marginTop: 2 }}>
                      {financialOpsBlockedMsg()}
                    </TText>
                    <TouchableOpacity onPress={() => router.push("/personal-info" as any)} style={{ marginTop: 6 }}>
                      <TText variant="label" weight="extraBold" color={colors.primary.base}>{t("rechargeFlow.verifyCta")}</TText>
                    </TouchableOpacity>
                  </View>
                </FadeSlideIn>
              ) : null}

              {/* Hero montant — grande saisie centrée style fintech :
                  le montant est la star de l'écran, la devise en suffixe,
                  l'équivalent EUR en direct en dessous. */}
              <View style={styles.amountCard}>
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
                      width: Math.max(46, amount.length * 27 + 8),
                    }]}
                  />
                  <TText variant="title" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                    {currencyLabel(walletCcy)}
                  </TText>
                </View>
                {walletCcy !== "EUR" && amountNum > 0 && fxRate ? (
                  <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 2 }}>
                    ≈ {eurAmount.toLocaleString(loc, { maximumFractionDigits: 2 })} €
                  </TText>
                ) : null}
              </View>

              {/* Montants rapides — accélère la saisie des montants courants */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginBottom: spacing.xxl }}>
                {(walletCcy === "EUR" ? [10, 20, 50, 100] : [5000, 10000, 25000, 50000]).map((v) => (
                  <TouchableOpacity
                    key={v}
                    testID={`recharge-quick-${v}`}
                    onPress={() => { setAmount(String(v)); setErr(null); }}
                    style={[styles.quickChip, amountNum === v && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                  >
                    <TText variant="caption" weight="bold" color={amountNum === v ? colors.primary.base : colors.neutrals.textPrimary}>
                      {v.toLocaleString(loc)}
                    </TText>
                  </TouchableOpacity>
                ))}
              </View>
              </View>

              {/* Messages de validation EN DIRECT — erreurs bloquantes,
                  avertissements, informations. Chaque niveau a sa couleur. */}
              {amount.trim().length > 0 && !(amountNum > 0) ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.status.error} />
                  <TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>
                    {t("rechargeFlow.invalidAmount")}
                  </TText>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 && eurAmount > 0 && eurAmount > cardMax ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.pendingSoft }]}>
                  <Ionicons name="warning-outline" size={18} color={colors.status.pending} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" color={colors.neutrals.textPrimary}>
                      {t("rechargeFlow.aboveCardCap", { cap: capLabel(cardMax) })}
                    </TText>
                    <TouchableOpacity testID="recharge-limits-link" onPress={() => router.push("/limits" as any)} style={{ marginTop: 6, alignSelf: "flex-start" }}>
                      <TText variant="caption" weight="bold" color={colors.primary.base}>{t("rechargeFlow.raiseLimits")}</TText>
                    </TouchableOpacity>
                  </View>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 && eurAmount > 0 && eurAmount < cardLimits.min ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.infoSoft }]}>
                  <Ionicons name="information-circle-outline" size={18} color={colors.status.info} />
                  <TText variant="caption" color={colors.status.info} style={{ flex: 1, marginLeft: 8 }}>
                    {t("rechargeFlow.belowCardMin", { cap: capLabel(cardLimits.min) })}
                  </TText>
                </FadeSlideIn>
              ) : null}

              {amountNum > 0 ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.primarySoft }]}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary.base} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" color={colors.neutrals.textPrimary}>
                      {t("rechargeFlow.tierInfo", { tier: kycTier, cap: capLabel(cardMax) })}
                    </TText>
                    {kycTier < 3 ? (
                      <TouchableOpacity testID="recharge-tier-link" onPress={() => router.push("/limits" as any)} style={{ marginTop: 6, alignSelf: "flex-start" }}>
                        <TText variant="caption" weight="bold" color={colors.primary.base}>{t("rechargeFlow.tierUpgrade")}</TText>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </FadeSlideIn>
              ) : null}

              <Button
                testID="recharge-step1-next"
                title={t("common.continue")}
                icon="arrow-forward"
                onPress={() => { setErr(null); setStep(2); }}
                disabled={!isFullyVerified(user) || !(amountNum > 0)}
                style={{ marginTop: spacing.xl }}
              />
            </>
          ) : animStep === 2 ? (
            <>
              {/* ══ ÉTAPE 2 — MODE DE RECHARGE ══
                  Seules les méthodes RÉELLEMENT utilisables par ce client
                  (montant saisi, statut, KYC, pays, disponibilité serveur)
                  sont activées — les autres affichent la raison exacte. */}
              <TouchableOpacity testID="recharge-back-1" onPress={() => setStep(1)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: spacing.sm }}>
                <Ionicons name="chevron-back" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="semiBold" color={colors.primary.base}>
                  {t("rechargeFlow.modify", { amount: amountNum.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
                </TText>
              </TouchableOpacity>

              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginBottom: spacing.xl, marginTop: spacing.md }}>
                {t("rechargeFlow.methodTitle")}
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
                  {t("rechargeFlow.methodsNote")}
                </TText>
              </View>
            </>
          ) : (
            <>
              {/* ══ ÉTAPE 3 — PAIEMENT / VALIDATION ══ */}
              <TouchableOpacity testID="recharge-back-2" onPress={() => { setStep(2); setErr(null); }} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: spacing.lg }}>
                <Ionicons name="chevron-back" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="semiBold" color={colors.primary.base}>
                  {t("rechargeFlow.modify", { amount: amountNum.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: `${currencyLabel(walletCcy)} · ${METHODS.find((x) => x.key === method)?.label}` })}
                </TText>
              </TouchableOpacity>

              {/* Récapitulatif avant validation — le client voit exactement
                  ce qui sera débité et crédité avant de confirmer. */}
              <FadeSlideIn style={styles.recapBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{t("rechargeFlow.recapCredited")}</TText>
                  <TText variant="caption" weight="extraBold">{amountNum.toLocaleString(loc, { maximumFractionDigits: 2 })} {currencyLabel(walletCcy)}</TText>
                </View>
                {(method === "card" || method === "paypal") && eurAmount > 0 ? (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
                    <TText variant="caption" color={colors.neutrals.textSecondary}>{t("rechargeFlow.recapDebited")}</TText>
                    <TText variant="caption" weight="bold">≈ {eurAmount.toLocaleString(loc, { maximumFractionDigits: 2 })} €</TText>
                  </View>
                ) : null}
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{t("rechargeFlow.recapMode")}</TText>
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
                        {t("rechargeFlow.fxNote", { ccy: currencyLabel(walletCcy) })}
                      </TText>
                    </View>
                  ) : null}
                  <Button testID="recharge-pay-card" title={polling ? t("rechargeFlow.verifying") : t("rechargeFlow.payCard", { amount: eurAmount.toLocaleString(loc, { maximumFractionDigits: 2 }) })} onPress={startCard} loading={loading || polling} icon="card" />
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
                    {t("rechargeFlow.operator")}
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
                  <Input label={t("rechargeFlow.mobileNumber")} value={momoNumber} onChangeText={setMomoNumber} icon="call-outline" keyboardType="phone-pad" />
                  {/* État canal : collecte configurée → bouton actif ; sinon
                      bandeau honnête + bouton grisé (jamais de faux succès). */}
                  {momoEnabled ? (
                    momoPendingTx ? (
                      <View style={{ backgroundColor: colors.overlays.infoSoft, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Ionicons name="time-outline" size={16} color={colors.status.info} />
                        <TText variant="caption" color={colors.status.info} style={{ flex: 1 }}>
                          {momoCheckoutUrl ? t("rechargeFlow.momoPendingUrl") : t("rechargeFlow.momoPendingUssd")}
                        </TText>
                      </View>
                    ) : null
                  ) : (
                    <View style={{ backgroundColor: colors.overlays.infoSoft, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.md, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Ionicons name="time-outline" size={16} color={colors.status.info} />
                      <TText variant="caption" color={colors.status.info} style={{ flex: 1 }}>
                        {t("rechargeFlow.momoActivating")}
                      </TText>
                    </View>
                  )}
                  {momoCheckoutUrl ? (
                    <Button title={t("rechargeFlow.openPaymentPage")} icon="open-outline" onPress={() => { WebBrowser.openBrowserAsync(momoCheckoutUrl).catch(() => showToast(t("rechargeFlow.errOpenPage"), "error")); }} style={{ marginBottom: spacing.sm, backgroundColor: colors.primary.base }} />
                  ) : null}
                  <Button title={t("rechargeFlow.rechargeVia", { amount: amountNum.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy), op: momoOp })} onPress={() => setMomoPinModal(true)} loading={loading} disabled={!momoEnabled || momoNumber.replace(/\D/g, "").length < 6 || !!momoPendingTx} icon="phone-portrait-outline" />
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
                        {t("rechargeFlow.fxNote", { ccy: currencyLabel(walletCcy) })}
                      </TText>
                    </View>
                  ) : null}
                  <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: 8, marginTop: 4 }}>
                    {t("rechargeFlow.paypalFees")}
                  </TText>
                  <Button testID="recharge-pay-paypal" title={t("rechargeFlow.payPaypal", { amount: eurAmount.toLocaleString(loc, { maximumFractionDigits: 2 }) })} onPress={submitPaypal} loading={loading} icon="logo-paypal" />
                </>
              ) : method === "cash" ? (
                <>
                  {/* Dépôts préparés par un agent sur mon ID — validation
                      PIN obligatoire (canal direct de la spec). */}
                  {pendingCashins.length > 0 ? (
                    <View style={{ marginBottom: 12 }}>
                      <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                        {t("rechargeFlow.pendingDeposits")}
                      </TText>
                      {pendingCashins.map((i: any) => (
                        <View key={i.id} style={{ flexDirection: "row", alignItems: "center", backgroundColor: colors.overlays?.infoSoft || "#EFF6FF", borderRadius: radii.lg, padding: spacing.md, marginBottom: 6 }}>
                          <Ionicons name="storefront" size={18} color={colors.primary.base} />
                          <View style={{ flex: 1, marginLeft: 8 }}>
                            <TText variant="body" weight="bold">{i.amount} {ccy(i.currency)}</TText>
                            <TText variant="label" color={colors.neutrals.textSecondary} numberOfLines={1}>
                              {i.agent_name || t("rechargeFlow.agent")}{i.agency_name ? ` · ${i.agency_name}` : ""}{i.payment_source ? ` · ${i.payment_source}` : ""}
                            </TText>
                          </View>
                          <Button title={t("rechargeFlow.validate")} onPress={() => setPendingPinFor(i.id)} style={{ paddingHorizontal: 14, paddingVertical: 6 }} />
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {cashQrToken ? (
                    <View style={styles.qrBox}>
                      <QRCode value={cashQrToken} size={200} color={colors.primary.base} backgroundColor="white" />
                      <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12 }}>
                        {t("rechargeFlow.presentQr")}
                      </TText>
                      <TText variant="caption" weight="bold" color={colors.status.success} align="center" style={{ marginTop: 4 }}>
                        {t("rechargeFlow.amountColon", { amount: amountNum.toFixed(2), ccy: currencyLabel(walletCcy) })}
                      </TText>
                      {cashQrExpiresAt ? (
                        <TText variant="label" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 2 }}>
                          {t("rechargeFlow.expiresAt", { time: new Date(cashQrExpiresAt).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" }) })}
                        </TText>
                      ) : null}
                      <Button title={t("rechargeFlow.newQr")} icon="refresh" variant="outline" onPress={() => { setCashQrToken(null); setCashQrExpiresAt(null); setCashDepositId(null); }} style={{ marginTop: 12 }} />
                    </View>
                  ) : (
                    <View style={styles.cashCard}>
                      {/* Option 1 — le client scanne le QR affiché par l'agent */}
                      <TouchableOpacity testID="recharge-cash-scan" style={styles.cashOption} onPress={() => router.push("/wallet/cashin-agent" as any)} activeOpacity={0.7}>
                        <View style={styles.cashOptionIcon}>
                          <Ionicons name="scan" size={20} color={colors.primary.base} />
                        </View>
                        <View style={{ flex: 1, marginLeft: spacing.md }}>
                          <TText variant="body" weight="bold">{t("rechargeFlow.scanAgentQr")}</TText>
                          <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                            {t("rechargeFlow.scanAgentQrSub")}
                          </TText>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                      </TouchableOpacity>

                      <View style={styles.cashDivider}>
                        <View style={styles.cashDividerLine} />
                        <TText variant="label" weight="bold" color={colors.neutrals.textTertiary} style={{ marginHorizontal: spacing.sm }}>{t("rechargeFlow.or")}</TText>
                        <View style={styles.cashDividerLine} />
                      </View>

                      {/* Option 2 — le client présente SON QR à l'agent */}
                      <TText variant="label" weight="bold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                        {t("rechargeFlow.presentYourQr", { amount: amountNum.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
                      </TText>
                      <Button
                        testID="recharge-cash-qr"
                        title={t("rechargeFlow.generateMyQr")}
                        icon="qr-code"
                        variant="outline"
                        onPress={startCashQr}
                      />
                    </View>
                  )}
                </>
              ) : null}

            </>
          )}
          </Animated.View>
        </ScrollView>
      </View>

      <Modal visible={!!checkoutUrl} animationType="slide" onRequestClose={() => setCheckoutUrl(null)}>
        <View style={{ flex: 1, backgroundColor: colors.neutrals.surface, paddingBottom: insets.bottom }}>
          <View style={[styles.modalHeader, { paddingTop: insets.top + spacing.sm }]}>
            <TouchableOpacity onPress={() => setCheckoutUrl(null)} style={{ padding: 8 }}><Ionicons name="close" size={24} color={colors.neutrals.textPrimary} /></TouchableOpacity>
            <TText variant="subtitle" weight="bold" style={{ flex: 1, textAlign: "center" }}>{t("rechargeFlow.securePayment")}</TText>
            <View style={{ width: 40 }} />
          </View>
          {checkoutUrl ? (Platform.OS === "web" ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
              <Ionicons name="card" size={48} color={colors.primary.base} />
              <TText variant="body" align="center" style={{ marginTop: 12 }}>{t("rechargeFlow.stripeInapp")}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
                {t("rechargeFlow.autoClose")}
              </TText>
              <Button
                title={t("rechargeFlow.continueStripe")}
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
                      setErr(t("rechargeFlow.cancelledOrIncomplete"));
                    }
                  } catch (e) {
                    // Toast : la modale est ouverte, une erreur inline serait
                    // masquée derrière elle.
                    showToast(t("rechargeFlow.stripeOpenFail"), "error");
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
              <TText variant="body" align="center" style={{ marginTop: 12 }}>{t("rechargeFlow.paypalInapp")}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
                {t("rechargeFlow.autoCloseApproval")}
              </TText>
              <Button
                title={t("rechargeFlow.continuePaypal")}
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
                        setErr(t("rechargeFlow.errPaypalCancelled"));
                      }
                    }
                  } catch (e) {
                    showToast(t("rechargeFlow.paypalOpenFail"), "error");
                  }
                }}
              />
              <Button title={t("rechargeFlow.iApproved")} variant="outline" style={{ marginTop: 8 }} onPress={onPaypalReturn} />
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
        title={t("rechargeFlow.pinPaypalTitle")}
        subtitle={t("rechargeFlow.pinPaypalSub")}
        onSuccess={() => {}}
        returnPinToCaller={capturePaypal}
        submitError={err}
        onCancel={() => setPplPinModal(false)}
        allowBiometric
      />

      {/* PIN modal for Cash QR generation */}
      <PinGate
        visible={cashPinModal}
        title={t("rechargeFlow.pinCashTitle")}
        subtitle={t("rechargeFlow.pinCashSub")}
        onSuccess={() => {}}
        returnPinToCaller={confirmCashQr}
        submitError={err}
        onCancel={() => setCashPinModal(false)}
        allowBiometric
      />

      {/* PIN modal for agent-initiated direct cash-in */}
      <PinGate
        visible={!!pendingPinFor}
        title={t("rechargeFlow.pinAgentTitle")}
        subtitle={t("rechargeFlow.pinAgentSub")}
        onSuccess={() => {}}
        returnPinToCaller={confirmPendingCashin}
        submitError={err}
        onCancel={() => setPendingPinFor(null)}
        allowBiometric
      />

      {/* PIN modal for mobile money collection */}
      <PinGate
        visible={momoPinModal}
        title={t("rechargeFlow.pinMomoTitle")}
        subtitle={t("rechargeFlow.pinMomoSub", { amount: amountNum.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy), op: momoOp, phone: momoNumber })}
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
  amountCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl, marginBottom: spacing.xl, shadowColor: "#022a6b", shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
    heroAmountWrap: { alignItems: "center", marginBottom: spacing.xl, paddingVertical: spacing.lg },
  heroAmountInput: { fontSize: 42, fontWeight: "800", textAlign: "center", padding: 0 },
  alertBox: { flexDirection: "row", alignItems: "flex-start", padding: spacing.lg, borderRadius: radii.lg, marginBottom: spacing.lg },
  quickChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  methodCard: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md, marginBottom: spacing.lg, shadowColor: "#022a6b", shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  methodIconWrap: { width: 44, height: 44, borderRadius: radii.lg, alignItems: "center", justifyContent: "center" },
  recapBox: { backgroundColor: c.overlays.primarySoft, borderRadius: radii.xl, padding: spacing.lg, marginBottom: spacing.lg },
});
