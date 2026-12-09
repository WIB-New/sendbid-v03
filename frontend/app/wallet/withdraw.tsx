import React, { useEffect, useRef, useState } from "react";
import { showToast } from "../../src/toastBus";
import { t, useLocale, localeTag } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform, ScrollView, Animated, TextInput,
  BackHandler,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { StepIndicator } from "../../src/components/StepIndicator";
import { FadeSlideIn } from "../../src/components/FadeSlideIn";
import ResultModal from "../../src/components/ResultModal";
import { paymentFeedback } from "../../src/scanFeedback";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { financialOpsBlockedMsg, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { currencyLabel } from "../../src/utils/money";
type Method = "cash" | "bank" | "momo" | "paypal";

// Branding par opérateur (même source que payment-methods) : couleur + icône
// pour différencier immédiatement les comptes enregistrés.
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

export default function Withdraw() {
  useLocale((st) => st.locale);
  const router = useRouter();
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const wallet = useAuth((s) => s.wallet);
  // Devise du portefeuille débité — fournie par la carte sélectionnée
  // dans l'onglet Portefeuille (?currency=XXX), sinon principal.
  const params = useLocalSearchParams<{ currency?: string }>();
  const walletCcy = (params.currency as string) || wallet?.currency || "EUR";
  // Formatage nombres/dates selon la locale active (fr-FR, en-GB…).
  const loc = localeTag();
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState("");
  // bank
  const [iban, setIban] = useState("");
  const [bankName, setBankName] = useState("");
  // momo — activé uniquement si un portefeuille mobile est enregistré
  const [momoOp, setMomoOp] = useState("Wave");
  const [momoNumber, setMomoNumber] = useState("");
  const [momoMethod, setMomoMethod] = useState<any | null>(null);
  const [momoMethods, setMomoMethods] = useState<any[]>([]);
  const [paypalMethods, setPaypalMethods] = useState<any[]>([]);
  const [bankMethods, setBankMethods] = useState<any[]>([]);
  // Canal payout mobile money — /momo/status expose payouts_enabled : la
  // chip Mobile n'est active que si l'agrégateur peut réellement payer.
  const [momoPayoutEnabled, setMomoPayoutEnabled] = useState<boolean | null>(null);
  // Méthodes filtrées par pays du user (règle boss : chaque pays n'affiche
  // que ses moyens supportés — espèces reste toujours dispo).
  const [avail, setAvail] = useState<{ paypal?: boolean; momo?: boolean }>({});
  // paypal
  const [paypalEmail, setPaypalEmail] = useState("");
  // pin / state
  const [pinModal, setPinModal] = useState(false);
  const [qr, setQr] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Résultat du retrait : succès / échec / en cours (payout programmé)
  const [result, setResult] = useState<"success" | "failed" | "pending" | null>(null);
  const [pendingMsg, setPendingMsg] = useState("");
  const pollTimer = useRef<any>(null);

  // Prérequis Mobile : un compte momo enregistré dans "Moyens de paiement".
  // L'option reste grisée tant qu'aucun compte n'existe ; dès qu'il y en a
  // un, on dégrise ET on pré-remplit opérateur + numéro.
  useEffect(() => {
    api.get("/momo/status", { __silent: true } as any).then((r) => setMomoPayoutEnabled(!!r.data?.payouts_enabled)).catch(() => setMomoPayoutEnabled(false));
    api.get("/payments/availability", { __silent: true } as any).then((r) => setAvail(r.data || {})).catch(() => setAvail({}));
    api.get("/payment-methods", { __silent: true } as any).then((r) => {
      const momos = (r.data || []).filter((m: any) => m.type === "momo");
      setMomoMethods(momos);
      const momo = momos[0];
      if (momo) {
        setMomoMethod(momo);
        // Tolérant : l'opérateur peut être stocké "mtn_momo", "MTN MoMo",
        // "mtn momo"… on normalise pour pré-sélectionner le bon chip.
        const norm = String(momo.operator || "").toLowerCase().replace(/[\s_-]+/g, "");
        const OP_MAP: Record<string, string> = {
          wave: "Wave", orangemoney: "Orange Money", orange: "Orange Money",
          mtnmomo: "MTN MoMo", mtn: "MTN MoMo",
          moovmoney: "Moov Money", moov: "Moov Money",
          freemoney: "Free Money", free: "Free Money",
          airtelmoney: "Airtel Money", airtel: "Airtel Money",
          mpesa: "M-Pesa", tigopesa: "Tigo Pesa", tigo: "Tigo Pesa",
          vodafonecash: "Vodafone Cash", vodafone: "Vodafone Cash",
          expressunion: "Express Union",
        };
        setMomoOp(OP_MAP[norm] || momo.operator || "Wave");
        if (momo.phone) setMomoNumber(momo.phone);
      }
      // Même logique pour PayPal + banque : tous les moyens enregistrés
      // sont proposés et pré-remplissent le formulaire.
      const ppls = (r.data || []).filter((m: any) => m.type === "paypal");
      setPaypalMethods(ppls);
      if (ppls[0]?.email) setPaypalEmail(ppls[0].email);
      const banks = (r.data || []).filter((m: any) => m.type === "bank");
      setBankMethods(banks);
      if (banks[0]) { setIban(banks[0].iban || ""); setBankName(banks[0].bank_name || banks[0].bank || banks[0].label || ""); }
    }).catch(() => {
      showToast(t("withdrawFlow.toastMethodsFail"), "info");
    });
  }, []);

  // Méthode masquée par la dispo pays → on rebascule sur Espèces.
  useEffect(() => {
    if ((method === "momo" && avail.momo === false) || (method === "paypal" && avail.paypal === false)) {
      setMethod("cash");
    }
  }, [avail, method]);

  // Polling : tant que le QR de retrait est affiché, on suit son statut —
  // COMPLETED → écran succès ; EXPIRED/FAILED → écran échec + régénérer.
  useEffect(() => {
    if (!qr?.withdraw_id || result) return;
    let stopped = false;
    let attempts = 0;
    const tick = async () => {
      if (stopped) return;
      try {
        const { data } = await api.get(`/wallet/cash-withdrawal/${qr.withdraw_id}`, { __silent: true } as any);
        if (data?.status === "COMPLETED") {
          stopped = true;
          setResult("success");
          setQr(null);
          await refreshMe();
          paymentFeedback();
          return;
        }
        if (["EXPIRED", "FAILED", "CANCELLED"].includes(data?.status)) {
          stopped = true;
          setResult("failed");
          setQr(null);
          setErr(null);
          return;
        }
      } catch {}
      attempts += 1;
      // ~16 min : couvre la durée de vie du QR (15 min) même si le backend
      // devient injoignable — jamais de poll infini silencieux.
      if (!stopped && attempts >= 320) {
        stopped = true; setResult("failed"); setQr(null);
        return;
      }
      if (!stopped) pollTimer.current = setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(t); if (pollTimer.current) clearTimeout(pollTimer.current); };
  }, [qr?.withdraw_id, result]);

  // === FRAIS RÉELS ===
  // Le montant affiché vient du devis serveur /wallet/withdraw-quote — le
  // MÊME code qui débite. La formule locale n'est qu'une estimation
  // instantanée affichée pendant le chargement du devis (préfixée « ≈ »).
  // Rappels backend (commissions.json) : cash = 0 (débit = montant exact),
  // bank = forfait 1 EUR converti, momo = 1 % min 0,5, paypal = 0,5 % + 2 % + 0,35 EUR.
  const amt = parseFloat((amount || "0").replace(",", "."));
  const [quote, setQuote] = useState<{ fee: number; total: number; min_amount?: number | null } | null>(null);
  const [fxRate, setFxRate] = useState<number | null>(null);
  useEffect(() => {
    if (walletCcy === "EUR") { setFxRate(1); return; }
    api.get(`/transfers/fx-rate`, { params: { from_currency: "EUR", to_currency: walletCcy }, __silent: true } as any)
      .then((r) => setFxRate(Number(r.data?.rate) || null))
      .catch(() => setFxRate(null));
  }, [walletCcy]);
  useEffect(() => {
    setQuote(null);
    if (!(amt > 0)) return;
    const t = setTimeout(() => {
      // __silent : endpoint pas encore déployé en prod → 404 ; l'estimation
      // « ≈ » s'affiche en attendant, pas de toast « introuvable ».
      api.get("/wallet/withdraw-quote", { params: { method, amount: amt, currency: walletCcy }, __silent: true } as any)
        .then((r) => setQuote(r.data))
        .catch(() => setQuote(null)); // l'estimation « ≈ » reste affichée
    }, 350);
    return () => clearTimeout(t);
  }, [method, amt, walletCcy]);

  const rate = fxRate ?? 1;
  const momoMin = ["XAF", "XOF"].includes(walletCcy) ? 50 : 5;
  const feeEstimate = method === "cash"
    ? 0
    : method === "momo"
    ? Math.max(0.5, amt * 0.01)
    : method === "bank"
    ? 1 * rate
    : method === "paypal"
    ? Number((amt * 0.005 + amt * 0.02 + 0.35 * rate).toFixed(2))
    : 0;
  const feeIsQuote = !!quote && Number.isFinite(quote.fee);
  const fee = feeIsQuote ? quote.fee : feeEstimate;
  const platformPaypalFee = amt * 0.005;
  const paypalProviderFee = amt * 0.02 + 0.35 * rate;
  // Solde du portefeuille de la devise affichée — check avant PIN pour
  // éviter de découvrir « solde insuffisant » après la saisie.
  const currentWallet = wallet ? (((wallet as any).wallets || []).find((x: any) => x.currency === walletCcy) || wallet) : null;
  const insufficient = currentWallet?.balance != null && amt + fee > currentWallet.balance;

  const submitCash = async (pin: string, transactionToken?: string) => {
    if (loading) return; setErr(null); setLoading(true);
    try {
      const { data } = await api.post("/wallet/withdraw-qr", {
        amount: amt,
        currency: walletCcy,
        pin: pin || undefined,
        transaction_token: transactionToken,
      }, { __silent: true } as any);
      setQr(data); setPinModal(false);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const submitOther = async (pin: string, transactionToken?: string) => {
    if (loading) return; setErr(null); setLoading(true);
    try {
      // Tous les retraits non-espèces passent par /wallet/withdraw (vrai
      // payout_request traité ops/provider) — plus de toast : le résultat
      // s'affiche via ResultModal comme tous les autres états.
      const details =
        method === "momo" ? { operator: momoOp, phone: momoNumber }
        : method === "paypal" ? { email: paypalEmail }
        : { iban, holder: user?.full_name || t("withdrawFlow.holder"), bank: bankName };
      const { data } = await api.post("/wallet/withdraw", {
        amount: amt,
        method: method === "bank" ? "bank" : method,
        details,
        currency: walletCcy,
        pin: pin || undefined,
        transaction_token: transactionToken,
      }, { __silent: true } as any);
      await refreshMe();
      setPinModal(false);
      paymentFeedback();
      setPendingMsg(method === "momo"
          ? t("withdrawFlow.pendingMomo", { amount: amt.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy), op: momoOp, phone: momoNumber })
          : method === "paypal"
          ? t("withdrawFlow.pendingPaypal", { amount: amt.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy), email: paypalEmail })
          : t("withdrawFlow.pendingBank", { amount: amt.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy), bank: bankName || t("withdrawFlow.bankDefault") }));
      setResult("pending");
      setQr(null);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const submit = (pin: string, transactionToken?: string) => {
    if (!isFullyVerified(user)) {
      setErr(financialOpsBlockedMsg());
      return;
    }
    // IMPORTANT : retourner la promesse — sinon PinGate réactive "Valider"
    // immédiatement et un double-tap soumet deux fois.
    return method === "cash" ? submitCash(pin, transactionToken) : submitOther(pin, transactionToken);
  };
  const canSubmit = amt > 0 && !insufficient && (
    method === "cash" || (method === "bank" && iban.replace(/\s+/g, "").length >= 14)
    || (method === "momo" && momoNumber.replace(/\D/g, "").length >= 6 && amt >= momoMin)
    || (method === "paypal" && /\S+@\S+\.\S+/.test(paypalEmail))
  );


  // ── Tunnel guidé (même parcours que la recharge) ──
  // Étape 1 : montant — validé en direct (solde, minimums, statut compte)
  // Étape 2 : mode de retrait — filtré strictement (pays, canal, montant)
  // Étape 3 : validation — récapitulatif + destination + PIN
  const insets = useSafeAreaInsets();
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
  // Transitions animées — identiques à la recharge : glissement directionnel.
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

  // Règle produit : erreurs en toast, jamais de bandeau permanent.
  useEffect(() => {
    if (!err) return;
    showToast(err, "error");
  }, [err]);

  const balance = currentWallet?.balance ?? 0;
  const overBalance = amt > 0 && amt > balance;
  const step1Valid = isFullyVerified(user) && amt > 0 && !overBalance;

  // Filtrage boss STRICT : seules les méthodes réellement utilisables sont
  // affichées — pays supporté, canal actif, montant compatible. Un mode
  // indisponible n'apparaît pas du tout (jamais de fausse promesse).
  const METHODS_W: { key: Method; label: string; icon: any; desc: string }[] = [
    { key: "cash", label: t("withdrawFlow.mCash"), icon: "qr-code-outline", desc: t("withdrawFlow.mCashDesc") },
    { key: "bank", label: t("withdrawFlow.mBank"), icon: "business-outline", desc: t("withdrawFlow.mBankDesc") },
    { key: "momo", label: t("withdrawFlow.mMomo"), icon: "phone-portrait-outline", desc: t("withdrawFlow.mMomoDesc") },
    { key: "paypal", label: "PayPal", icon: "logo-paypal", desc: t("withdrawFlow.mPaypalDesc") },
  ];
  const METHOD_EVALS = METHODS_W.map((m) => {
    if (m.key === "cash" || m.key === "bank") return { key: m.key, eligible: true };
    if (m.key === "momo") {
      if (avail.momo === false) return { key: m.key, eligible: false };
      if (momoPayoutEnabled === false) return { key: m.key, eligible: false };
      if (amt < momoMin) return { key: m.key, eligible: false };
      return { key: m.key, eligible: true };
    }
    if (avail.paypal === false) return { key: m.key, eligible: false };
    return { key: m.key, eligible: true };
  }).filter((ev) => ev.eligible);

  return (
    <Screen title={t("walletOps.withdrawTitle")} back onBack={step === 1 ? undefined : () => { setErr(null); setStep((step - 1) as 1 | 2 | 3); }} hero scroll={false}>
      <View style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: spacing.xxxl + insets.bottom }}>
          {!(qr && method === "cash") ? <StepIndicator testID="withdraw-steps" step={step} total={3} /> : null}

          <Animated.View style={{ opacity: stepFade, transform: [{ translateX: stepSlide }] }}>
          {qr && method === "cash" ? (
            /* QR espèces — remplace le tunnel le temps de la remise */
            <FadeSlideIn style={styles.qrBox}>
              <QRCode value={qr.qr_token} size={200} color={colors.primary.base} backgroundColor="white" />
              <TText variant="title" weight="extraBold" color={colors.status.error} style={{ marginTop: 12 }}>
                -{qr.amount.toFixed(2)} {currencyLabel(walletCcy)}
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>{t("withdrawFlow.qrValid")}</TText>
            </FadeSlideIn>
          ) : animStep === 1 ? (
            <>
              {/* ══ ÉTAPE 1 — MONTANT ══ */}
              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginBottom: 6, marginTop: spacing.lg }}>
                {t("withdrawFlow.amountTitle")}
              </TText>
              <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginBottom: spacing.xxl }}>
                {t("withdrawFlow.balanceAvail", { balance: balance.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
              </TText>

              {!isFullyVerified(user) ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="shield-half-outline" size={18} color={colors.status.error} />
                  <View style={{ flex: 1, marginLeft: 8 }}>
                    <TText variant="caption" weight="bold" color={colors.status.error}>{t("withdrawFlow.notVerified")}</TText>
                    <TText variant="label" color={colors.neutrals.textPrimary} style={{ marginTop: 2 }}>{financialOpsBlockedMsg()}</TText>
                    <TouchableOpacity onPress={() => router.push("/personal-info" as any)} style={{ marginTop: 6 }}>
                      <TText variant="label" weight="extraBold" color={colors.primary.base}>{t("withdrawFlow.verifyCta")}</TText>
                    </TouchableOpacity>
                  </View>
                </FadeSlideIn>
              ) : null}

              {/* Hero montant — même saisie centrée que la recharge */}
              <View style={styles.amountCard}>
              <View style={styles.heroAmountWrap}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
                  <TextInput
                    testID="withdraw-amount"
                    value={amount}
                    onChangeText={(v: string) => { setAmount(v.replace(",", ".")); setErr(null); }}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={colors.neutrals.textTertiary}
                    autoFocus={Platform.OS !== "web"}
                    style={[styles.heroAmountInput, {
                      color: amt > 0 ? colors.primary.base : colors.neutrals.textTertiary,
                      width: Math.max(46, amount.length * 27 + 8),
                    }]}
                  />
                  <TText variant="title" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                    {currencyLabel(walletCcy)}
                  </TText>
                </View>
              </View>

              {/* Montants rapides */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10, marginBottom: spacing.xxl }}>
                {(walletCcy === "EUR" ? [10, 20, 50, 100] : [5000, 10000, 25000, 50000]).map((v) => (
                  <TouchableOpacity
                    key={v}
                    testID={`withdraw-quick-${v}`}
                    onPress={() => { setAmount(String(v)); setErr(null); }}
                    style={[styles.quickChip, amt === v && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                  >
                    <TText variant="caption" weight="bold" color={amt === v ? colors.primary.base : colors.neutrals.textPrimary}>
                      {v.toLocaleString(loc)}
                    </TText>
                  </TouchableOpacity>
                ))}
                {/* MAX — remplit le solde disponible (frais déduits côté serveur) */}
                {balance > 0 ? (
                  <TouchableOpacity
                    testID="withdraw-quick-max"
                    onPress={() => { setAmount(String(Math.floor(balance * 100) / 100)); setErr(null); }}
                    style={[styles.quickChip, { borderColor: colors.accent.base }]}
                  >
                    <TText variant="caption" weight="extraBold" color={colors.accent.base}>
                      {t("withdrawFlow.maxChip")}
                    </TText>
                  </TouchableOpacity>
                ) : null}
              </View>
              </View>

              {/* Validation EN DIRECT — solde, minimums, statut */}
              {amount.trim().length > 0 && !(amt > 0) ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.status.error} />
                  <TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>
                    {t("withdrawFlow.invalidAmount")}
                  </TText>
                </FadeSlideIn>
              ) : null}

              {overBalance ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.status.error} />
                  <TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>
                    {t("withdrawFlow.insufficient", { balance: balance.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
                  </TText>
                </FadeSlideIn>
              ) : null}

              {amt > 0 && !overBalance && amt < momoMin ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.infoSoft }]}>
                  <Ionicons name="information-circle-outline" size={18} color={colors.status.info} />
                  <TText variant="caption" color={colors.neutrals.textPrimary} style={{ flex: 1, marginLeft: 8 }}>
                    {t("withdrawFlow.belowMomoMin", { min: momoMin.toLocaleString(loc), ccy: currencyLabel(walletCcy) })}
                  </TText>
                </FadeSlideIn>
              ) : null}

              <Button
                testID="withdraw-step1-next"
                title={t("common.continue")}
                icon="arrow-forward"
                onPress={() => { setErr(null); setStep(2); }}
                disabled={!step1Valid}
                style={{ marginTop: spacing.xl }}
              />
            </>
          ) : animStep === 2 ? (
            <>
              {/* ══ ÉTAPE 2 — MODE DE RETRAIT (filtré strictement) ══ */}
              <TouchableOpacity testID="withdraw-back-1" onPress={() => setStep(1)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: spacing.sm }}>
                <Ionicons name="chevron-back" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="semiBold" color={colors.primary.base}>
                  {t("withdrawFlow.modify", { amount: amt.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
                </TText>
              </TouchableOpacity>

              <TText variant="subtitle" weight="extraBold" align="center" style={{ marginBottom: spacing.xl, marginTop: spacing.md }}>
                {t("withdrawFlow.methodTitle")}
              </TText>

              {METHOD_EVALS.map((ev, idx) => {
                const m = METHODS_W.find((x) => x.key === ev.key)!;
                return (
                  <FadeSlideIn key={ev.key} delay={idx * 90}>
                  <TouchableOpacity
                    testID={`withdraw-method-${ev.key}`}
                    onPress={() => { setMethod(ev.key); setErr(null); setStep(3); }}
                    activeOpacity={0.6}
                    style={styles.methodCard}
                  >
                    <View style={[styles.methodIconWrap, { backgroundColor: colors.overlays.primarySoft }]}>
                      <Ionicons name={m.icon} size={20} color={colors.primary.base} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.md }}>
                      <TText variant="body" weight="bold" color={colors.neutrals.textPrimary}>{m.label}</TText>
                      <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>{m.desc}</TText>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
                  </TouchableOpacity>
                  </FadeSlideIn>
                );
              })}

              <View style={styles.info}>
                <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
                <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
                  {t("withdrawFlow.methodsNote")}
                </TText>
              </View>
            </>
          ) : (
            <>
              {/* ══ ÉTAPE 3 — VALIDATION ══ */}
              <TouchableOpacity testID="withdraw-back-2" onPress={() => { setStep(2); setErr(null); }} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", marginBottom: spacing.lg }}>
                <Ionicons name="chevron-back" size={18} color={colors.primary.base} />
                <TText variant="caption" weight="semiBold" color={colors.primary.base}>
                  {t("withdrawFlow.modify", { amount: amt.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: `${currencyLabel(walletCcy)} · ${METHODS_W.find((x) => x.key === method)?.label}` })}
                </TText>
              </TouchableOpacity>

              {/* Destination selon le mode — comptes enregistrés pré-remplissent */}
              {method === "bank" ? (
                <>
                  {bankMethods.length > 0 ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                      {bankMethods.map((b: any) => {
                        const active = (b.iban || "").replace(/\s+/g, "") === iban.replace(/\s+/g, "") && !!b.iban;
                        return (
                          <TouchableOpacity
                            key={b.id || b.iban}
                            onPress={() => { setIban(b.iban || ""); setBankName(b.bank_name || b.bank || b.label || ""); setErr(null); }}
                            style={[styles.bankChip, active && { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft }]}
                          >
                            <Ionicons name="business-outline" size={15} color={colors.primary.base} />
                            <TText variant="label" weight="bold" style={{ marginLeft: 6 }} numberOfLines={1}>
                              {b.bank_name || b.bank || t("withdrawFlow.bankDefault")} •••• {String(b.iban || "").slice(-4)}
                            </TText>
                            {active ? <Ionicons name="checkmark-circle" size={15} color={colors.primary.base} style={{ marginLeft: 4 }} /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}
                  <Input testID="withdraw-bank-name" label={t("withdrawFlow.bankName")} value={bankName} onChangeText={setBankName} icon="business-outline" placeholder="Banque Atlantique Sénégal" />
                  <Input testID="withdraw-iban" label="IBAN" value={iban} onChangeText={setIban} icon="card-outline" autoCapitalize="characters" placeholder="SN08 SN01 0152 0000 0012 3456 78" />
                </>
              ) : null}

              {method === "momo" ? (
                <>
                  {momoMethods.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 8, paddingBottom: 10 }}>
                      {momoMethods.map((m) => {
                        const sel = momoMethod?.id === m.id;
                        const brand = OP_BRANDS[String(m.operator || "").toLowerCase().replace(/[\s_-]+/g, "")] || OP_BRANDS.default;
                        return (
                          <TouchableOpacity
                            key={m.id}
                            onPress={() => {
                              setMomoMethod(m);
                              const norm = String(m.operator || "").toLowerCase().replace(/[\s_-]+/g, "");
                              const OP_MAP: Record<string, string> = {
                                wave: "Wave", orangemoney: "Orange Money", orange: "Orange Money",
                                mtnmomo: "MTN MoMo", mtn: "MTN MoMo", moovmoney: "Moov Money", moov: "Moov Money",
                                freemoney: "Free Money", free: "Free Money", airtelmoney: "Airtel Money", airtel: "Airtel Money",
                                mpesa: "M-Pesa", tigopesa: "Tigo Pesa", tigo: "Tigo Pesa",
                                vodafonecash: "Vodafone Cash", vodafone: "Vodafone Cash",
                                expressunion: "Express Union",
                              };
                              setMomoOp(OP_MAP[norm] || m.operator || "Wave");
                              if (m.phone) setMomoNumber(m.phone);
                            }}
                            style={[styles.opChipBrand, sel && { borderColor: brand.color, backgroundColor: brand.color + "14" }]}
                          >
                            <View style={[styles.opIconWrap, { backgroundColor: brand.color }]}>
                              <Ionicons name={brand.icon as any} size={14} color="white" />
                            </View>
                            <View style={{ flex: 1 }}>
                              <TText variant="caption" weight="extraBold" color={colors.neutrals.textPrimary} numberOfLines={1}>
                                {m.operator || m.label || t("withdrawFlow.mMomo")}
                              </TText>
                              {m.phone ? (
                                <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }} numberOfLines={1}>
                                  {m.phone.slice(0, 2) !== "••" ? `•••• ${String(m.phone).slice(-4)}` : m.phone}
                                </TText>
                              ) : null}
                            </View>
                            {sel ? <Ionicons name="checkmark-circle" size={16} color={brand.color} /> : null}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  ) : null}
                  {momoMethods.length === 0 ? (
                    <>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
                        {["Wave", "Orange Money", "MTN MoMo", "Moov Money", "Free Money"].map((op) => (
                          <TouchableOpacity key={op} testID={`mm-${op}`} onPress={() => setMomoOp(op)} style={[styles.opChip, momoOp === op && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
                            <TText variant="caption" weight="bold" color={momoOp === op ? "white" : colors.neutrals.textPrimary}>{op}</TText>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TouchableOpacity onPress={() => router.push("/payment-methods" as any)} style={{ marginBottom: 6 }}>
                        <TText variant="label" color={colors.primary.base} weight="semiBold">
                          {t("withdrawFlow.registerWallets")}
                        </TText>
                      </TouchableOpacity>
                    </>
                  ) : null}
                  <Input testID="withdraw-momo-number" label={t("withdrawFlow.mobileNumber")} value={momoNumber} onChangeText={setMomoNumber} icon="call-outline" keyboardType="phone-pad" placeholder="77 123 45 67" />
                </>
              ) : null}

              {method === "paypal" ? (
                <>
                  {paypalMethods.length > 1 ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                      {paypalMethods.map((m) => {
                        const sel = paypalEmail === m.email;
                        return (
                          <TouchableOpacity key={m.id} onPress={() => setPaypalEmail(m.email || "")}
                            style={[styles.opChip, sel && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
                            <Ionicons name="logo-paypal" size={12} color={sel ? "white" : "#003087"} style={{ marginRight: 4 }} />
                            <TText variant="caption" weight="bold" color={sel ? "white" : colors.neutrals.textPrimary}>{m.label || "PayPal"}</TText>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : null}
                  <Input testID="withdraw-paypal-email" label={t("withdrawFlow.paypalEmail")} value={paypalEmail} onChangeText={setPaypalEmail} icon="logo-paypal" keyboardType="email-address" autoCapitalize="none" placeholder="you@example.com" />
                </>
              ) : null}

              {method === "cash" ? (
                <View style={[styles.info, { marginBottom: spacing.md }]}>
                  <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
                  <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
                    {t("withdrawFlow.cashInfo")}
                  </TText>
                </View>
              ) : null}

              {/* Récapitulatif — montant, frais, total avant validation */}
              <FadeSlideIn style={styles.recapBox}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{t("withdrawFlow.recapAmount")}</TText>
                  <TText weight="semiBold">{amt.toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currencyLabel(walletCcy)}</TText>
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{t("withdrawFlow.recapFees")}</TText>
                  <TText weight="semiBold">{feeIsQuote ? "" : "≈ "}{fee.toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currencyLabel(walletCcy)}</TText>
                </View>
                {method === "paypal" ? (
                  <View style={{ marginTop: 2 }}>
                    <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }}>
                      {t("withdrawFlow.feePlatform", { amount: platformPaypalFee.toFixed(2), ccy: currencyLabel(walletCcy) })}
                    </TText>
                    <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }}>
                      {t("withdrawFlow.feePaypal", { amount: paypalProviderFee.toFixed(2), ccy: currencyLabel(walletCcy) })}
                    </TText>
                  </View>
                ) : null}
                <View style={{ height: 1, backgroundColor: colors.neutrals.border, marginVertical: 8 }} />
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <TText weight="bold">{t("withdrawFlow.recapTotal")}</TText>
                  <TText weight="extraBold" color={colors.status.error}>{(amt + fee).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currencyLabel(walletCcy)}</TText>
                </View>
              </FadeSlideIn>

              {insufficient && amt > 0 ? (
                <FadeSlideIn style={[styles.alertBox, { backgroundColor: colors.overlays.errorSoft }]}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.status.error} />
                  <TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>
                    {t("withdrawFlow.insufficientFees", { balance: balance.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
                  </TText>
                </FadeSlideIn>
              ) : null}

              <Button
                testID="withdraw-submit"
                title={method === "cash" ? t("withdrawFlow.submitCash") : t("withdrawFlow.submitOther")}
                icon="lock-closed"
                onPress={() => setPinModal(true)}
                disabled={!canSubmit}
                style={{ marginTop: spacing.md }}
              />
            </>
          )}
          </Animated.View>
        </ScrollView>
      </View>

      {/* Résultats — ResultModal réutilisable : succès, échec, payout programmé */}
      <ResultModal
        visible={result === "success"}
        onClose={() => router.replace("/(tabs)/wallet" as any)}
        type="success"
        title={t("withdrawFlow.successTitle")}
        message={t("withdrawFlow.successMsg", { amount: Number(qr?.amount || amount || 0).toFixed(2), ccy: currencyLabel(walletCcy) })}
        primaryAction={{ label: t("withdrawFlow.viewOps"), icon: "list", onPress: () => router.replace("/(tabs)/wallet" as any) }}
        secondaryAction={{ label: t("withdrawFlow.newWithdraw"), icon: "add", onPress: () => { setResult(null); setQr(null); setStep(1); setAmount(""); } }}
        colors={colors}
      />
      <ResultModal
        visible={result === "failed"}
        onClose={() => setResult(null)}
        type="error"
        title={t("withdrawFlow.failedTitle")}
        message={t("withdrawFlow.failedMsg")}
        primaryAction={{ label: t("withdrawFlow.regenQr"), icon: "refresh", onPress: () => { setResult(null); setPinModal(true); } }}
        secondaryAction={{ label: t("common.close"), onPress: () => setResult(null) }}
        colors={colors}
      />
      <ResultModal
        visible={result === "pending"}
        onClose={() => router.replace("/(tabs)/wallet" as any)}
        type="info"
        title={t("withdrawFlow.pendingTitle")}
        message={pendingMsg}
        primaryAction={{ label: t("withdrawFlow.viewOps"), icon: "list", onPress: () => router.replace("/(tabs)/wallet" as any) }}
        secondaryAction={{ label: t("common.close"), onPress: () => setResult(null) }}
        colors={colors}
      />

      <PinGate
        visible={pinModal}
        title={t("withdrawFlow.pinTitle")}
        subtitle={t("withdrawFlow.pinSub", { amount: amt.toLocaleString(loc, { maximumFractionDigits: 2 }), ccy: currencyLabel(walletCcy) })}
        onSuccess={() => {}}
        returnPinToCaller={submit}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  amountCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl, marginBottom: spacing.xl, shadowColor: "#022a6b", shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
    heroAmountWrap: { alignItems: "center", marginBottom: spacing.xl, paddingVertical: spacing.lg },
  heroAmountInput: { fontSize: 42, fontWeight: "800", textAlign: "center", padding: 0 },
  quickChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  alertBox: { flexDirection: "row", alignItems: "flex-start", padding: spacing.lg, borderRadius: radii.lg, marginBottom: spacing.lg },
  methodCard: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: spacing.md, marginBottom: spacing.lg, shadowColor: "#022a6b", shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  methodIconWrap: { width: 40, height: 40, borderRadius: radii.lg, alignItems: "center", justifyContent: "center" },
  methodsRow: { flexDirection: "row", gap: 6, marginVertical: spacing.md, alignItems: "stretch" },
  methodChip: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  info: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, padding: spacing.md, borderRadius: radii.lg, marginBottom: spacing.lg },
  opChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  // Chip de marque opérateur : icône colorée + nom + numéro masqué — pro,
  // reconnaissance immédiate de l'opérateur et du compte.
  opChipBrand: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radii.md, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border, minWidth: 150 },
  opIconWrap: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  recapBox: { backgroundColor: c.neutrals.surface, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginVertical: spacing.md },
  qrBox: { backgroundColor: c.neutrals.surface, padding: spacing.xl, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", marginTop: spacing.lg },
  bankChip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 9, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
});
