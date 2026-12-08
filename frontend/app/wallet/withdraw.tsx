import React, { useEffect, useRef, useState } from "react";
import { showToast } from "../../src/toastBus";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform, ScrollView } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import ResultModal from "../../src/components/ResultModal";
import { paymentFeedback } from "../../src/scanFeedback";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { FINANCIAL_OPS_BLOCKED_MSG, isFullyVerified } from "../../src/utils/verification";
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
  const [methodsLoaded, setMethodsLoaded] = useState(false);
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
      if (banks[0]) { setIban(banks[0].iban || ""); setBankName(banks[0].bank || banks[0].label || ""); }
      setMethodsLoaded(true);
    }).catch(() => {
      setMethodsLoaded(true);
      showToast("Vos moyens enregistrés n'ont pas pu être chargés — saisie manuelle disponible.", "info");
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
    if (!qr?.withdraw_id || qr._hideQr || result) return;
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
  }, [qr?.withdraw_id, qr?._hideQr, result]);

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
        : { iban, holder: user?.full_name || "Titulaire", bank: bankName };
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
          ? `Retrait de ${amount} ${currencyLabel(walletCcy)} vers ${momoOp} (${momoNumber}) en cours — la confirmation arrive par notification.`
          : method === "paypal"
          ? `Transfert de ${amount} ${currencyLabel(walletCcy)} vers PayPal (${paypalEmail}) en cours — traité par nos équipes sous 1-3 jours ouvrés.`
          : `Virement de ${amount} ${currencyLabel(walletCcy)} vers ${bankName || "votre banque"} programmé. Délai 1–2 jours ouvrés.`);
      setResult("pending");
      setQr(null);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const submit = (pin: string, transactionToken?: string) => {
    if (!isFullyVerified(user)) {
      setErr(FINANCIAL_OPS_BLOCKED_MSG);
      return;
    }
    // IMPORTANT : retourner la promesse — sinon PinGate réactive "Valider"
    // immédiatement et un double-tap soumet deux fois.
    return method === "cash" ? submitCash(pin, transactionToken) : submitOther(pin, transactionToken);
  };
  const canSubmit = amt > 0 && !insufficient && (
    method === "cash" || (method === "bank" && iban.length >= 8)
    || (method === "momo" && momoNumber.length >= 6 && amt >= momoMin)
    || (method === "paypal" && /\S+@\S+\.\S+/.test(paypalEmail))
  );

  return (
    <Screen title={t("walletOps.withdrawTitle")} back hero footer={
      <Button testID="withdraw-submit" title={method === "cash" ? "Continuer le retrait" : "Confirmer le retrait"} icon="lock-closed" onPress={() => setPinModal(true)} disabled={!canSubmit} />
    }>
      {/* Method selector */}
      <View style={styles.methodsRow}>
        <MethodChip active={method === "cash"} onPress={() => { setMethod("cash"); setErr(null); }} icon="qr-code-outline" label="Espèces" />
        {/* Banque réactivée : le backend /wallet/withdraw supporte les
            virements (bank/sepa) — payout_request traitée par les ops. */}
        <MethodChip active={method === "bank"} onPress={() => { setMethod("bank"); setErr(null); }} icon="business-outline" label="Banque" />
        {/* Mobile : utilisable dès que le canal payout est actif — compte
            enregistré OU saisie manuelle. « Bientôt » uniquement si le
            provider n'est pas configuré (jamais pour « pas de compte »). */}
        {avail.momo !== false && (
          <MethodChip active={method === "momo"} soon={momoPayoutEnabled === false} onPress={() => { setMethod("momo"); setErr(null); }} icon="phone-portrait-outline" label="Mobile" />
        )}
        {avail.paypal !== false && (
          <MethodChip active={method === "paypal"} onPress={() => { setMethod("paypal"); setErr(null); }} icon="logo-paypal" label="PayPal" />
        )}
      </View>
      {methodsLoaded && momoMethods.length === 0 ? (
        <TouchableOpacity onPress={() => router.push("/payment-methods" as any)} style={{ marginBottom: 6 }}>
          <TText variant="label" color={colors.primary.base} weight="semiBold">
            Enregistrez vos portefeuilles (MTN, Orange, Wave…) dans Moyens de paiement pour les retrouver ici →
          </TText>
        </TouchableOpacity>
      ) : null}

      <View style={styles.info}>
        <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
        <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
          {method === "cash" ? "Créez un code et retirez vos espèces chez un agent PayBid — disponible 24h/24, 7j/7."
           : method === "bank" ? "Virement SEPA / international vers votre compte bancaire. Délai 1-2 jours ouvrés."
           : method === "paypal" ? "Virement vers votre compte PayPal. Traité par nos équipes sous 1-3 jours ouvrés."
           : "Crédit sur votre portefeuille mobile"}
        </TText>
      </View>

      <Input testID="withdraw-amount" label={`Montant à retirer (${currencyLabel(walletCcy)})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" placeholder="10 000" />

      {method === "bank" ? (
        <>
          {/* Comptes bancaires enregistrés — pré-remplissage en un tap,
              comme les comptes mobile plus bas. */}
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
                      {b.bank_name || b.bank || "Banque"} •••• {String(b.iban || "").slice(-4)}
                    </TText>
                    {active ? <Ionicons name="checkmark-circle" size={15} color={colors.primary.base} style={{ marginLeft: 4 }} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
          <Input testID="withdraw-bank-name" label="Nom de la banque" value={bankName} onChangeText={setBankName} icon="business-outline" placeholder="Banque Atlantique Sénégal" />
          <Input testID="withdraw-iban" label="IBAN" value={iban} onChangeText={setIban} icon="card-outline" autoCapitalize="characters" placeholder="SN08 SN01 0152 0000 0012 3456 78" />
        </>
      ) : null}

      {method === "momo" ? (
        <>
          {momoMethods.length > 0 ? (
            // Les opérateurs proposés = les portefeuilles ENREGISTRÉS par
            // l'utilisateur dans Moyens de paiement — chaque chip reprend les
            // couleurs + l'icône propre de l'opérateur (même source que
            // payment-methods) pour reconnaissance immédiate.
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
                        {m.operator || m.label || "Compte mobile"}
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
            // Aucun portefeuille enregistré → saisie manuelle (opérateur + numéro)
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              {["Wave", "Orange Money", "MTN MoMo", "Moov Money", "Free Money"].map((op) => (
                <TouchableOpacity key={op} testID={`mm-${op}`} onPress={() => setMomoOp(op)} style={[styles.opChip, momoOp === op && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
                  <TText variant="caption" weight="bold" color={momoOp === op ? "white" : colors.neutrals.textPrimary}>{op}</TText>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <Input testID="withdraw-momo-number" label="Numéro mobile" value={momoNumber} onChangeText={setMomoNumber} icon="call-outline" keyboardType="phone-pad" placeholder="77 123 45 67" />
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
          <Input testID="withdraw-paypal-email" label="Email PayPal" value={paypalEmail} onChangeText={setPaypalEmail} icon="logo-paypal" keyboardType="email-address" autoCapitalize="none" placeholder="vous@exemple.com" />
        </>
      ) : null}

      {/* Récapitulatif */}
      <View style={styles.recapBox}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <TText variant="caption" color={colors.neutrals.textSecondary}>Montant</TText>
          <TText weight="semiBold">{parseFloat(amount || "0").toFixed(2)} {currencyLabel(walletCcy)}</TText>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
          <TText variant="caption" color={colors.neutrals.textSecondary}>Frais</TText>
          <TText weight="semiBold">{feeIsQuote ? "" : "≈ "}{fee.toFixed(2)} {currencyLabel(walletCcy)}</TText>
        </View>
        {method === "paypal" ? (
          <View style={{ marginTop: 2 }}>
            <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }}>
              · Plateforme (0,5 %) : {platformPaypalFee.toFixed(2)} {currencyLabel(walletCcy)}
            </TText>
            <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }}>
              · PayPal (2 % + 0,35 €) : {paypalProviderFee.toFixed(2)} {currencyLabel(walletCcy)}
            </TText>
          </View>
        ) : null}
        <View style={{ height: 1, backgroundColor: colors.neutrals.border, marginVertical: 8 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <TText weight="bold">Total débité</TText>
          <TText weight="extraBold" color={colors.status.error}>{(parseFloat(amount || "0") + fee).toFixed(2)} {currencyLabel(walletCcy)}</TText>
        </View>
      </View>

      {method === "momo" && amt > 0 && amt < momoMin ? (
        <TText variant="label" color={colors.status.error} style={{ marginBottom: 8 }}>
          Montant minimum de retrait mobile : {momoMin} {currencyLabel(walletCcy)}
        </TText>
      ) : null}
      {insufficient ? (
        <TText variant="label" color={colors.status.error} style={{ marginBottom: 8 }}>
          Solde insuffisant (frais inclus) — disponible : {(currentWallet?.balance || 0).toFixed(2)} {currencyLabel(walletCcy)}
        </TText>
      ) : null}
      {err ? <TText variant="caption" color={colors.status.error} style={{ marginBottom: 8 }}>{err}</TText> : null}

      {qr && method === "cash" && !qr._hideQr ? (
        <View style={styles.qrBox}>
          {/* v2 Lot 3.10 — Modèle aligné sur "Ajouter de l'argent > Espèces" (recharge.tsx) :
              QRCode rendu sur TOUTES les plateformes (web + natif) au lieu d'un placeholder Ionicons sur web */}
          <QRCode value={qr.qr_token} size={200} color={colors.primary.base} backgroundColor="white" />
          <TText variant="title" weight="extraBold" color={colors.status.error} style={{ marginTop: 12 }}>
            -{qr.amount.toFixed(2)} {currencyLabel(walletCcy)}
          </TText>
          <TText variant="caption" color={colors.neutrals.textSecondary}>Valide 15 min</TText>
        </View>
      ) : null}

      {/* Résultat retrait — ResultModal réutilisable : icône + titre + détails
          + actions. Couvre succès (espèces remises) et échec (expiré, refusé). */}
      <ResultModal
        visible={result === "success"}
        onClose={() => router.replace("/(tabs)/wallet" as any)}
        type="success"
        title="Espèces remises"
        message={`${Number(qr?.amount || amount || 0).toFixed(2)} ${currencyLabel(walletCcy)} remis par l'agent et débités de votre wallet.`}
        primaryAction={{ label: "Voir mes opérations", icon: "list", onPress: () => router.replace("/(tabs)/wallet" as any) }}
        secondaryAction={{ label: "Nouveau retrait", icon: "add", onPress: () => { setResult(null); setQr(null); } }}
        colors={colors}
      />
      <ResultModal
        visible={result === "failed"}
        onClose={() => setResult(null)}
        type="error"
        title="Retrait non effectué"
        message="Le QR a expiré ou l'agent n'a pas pu remettre les espèces. Aucun débit — régénérez un nouveau code."
        primaryAction={{ label: "Régénérer un QR", icon: "refresh", onPress: () => { setResult(null); setPinModal(true); } }}
        secondaryAction={{ label: "Fermer", onPress: () => setResult(null) }}
        colors={colors}
      />

      {/* Payout programmé (banque/momo/paypal) — même ResultModal que les
          autres résultats : pro, centré, cohérent. */}
      <ResultModal
        visible={result === "pending"}
        onClose={() => router.replace("/(tabs)/wallet" as any)}
        type="info"
        title="Demande enregistrée"
        message={pendingMsg}
        primaryAction={{ label: "Voir mes opérations", icon: "list", onPress: () => router.replace("/(tabs)/wallet" as any) }}
        secondaryAction={{ label: "Fermer", onPress: () => setResult(null) }}
        colors={colors}
      />

      <PinGate
        visible={pinModal}
        title="Confirmer le retrait"
        subtitle={`Confirmez le retrait de ${amount} ${currencyLabel(walletCcy)} avec votre empreinte ou votre PIN`}
        onSuccess={() => {}}
        returnPinToCaller={submit}
        submitError={err}
        onCancel={() => setPinModal(false)}
        allowBiometric
      />
    </Screen>
  );
}

function MethodChip({ active, onPress, icon, label, soon }: { active: boolean; onPress: () => void; icon: any; label: string; soon?: boolean }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  return (
    <TouchableOpacity onPress={onPress} disabled={soon} style={[styles.methodChip, active && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }, soon && { opacity: 0.5 }]}>
      <View style={{ alignItems: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Ionicons name={icon} size={14} color={active ? "white" : colors.primary.base} />
          <TText variant="label" weight="bold" color={active ? "white" : colors.neutrals.textPrimary} style={{ marginLeft: 4, fontSize: 11 }} numberOfLines={1}>
            {label}
          </TText>
        </View>
        {soon ? (
          <TText variant="label" color={colors.neutrals.textSecondary} style={{ fontSize: 9, marginTop: 1 }} numberOfLines={1}>
            Bientôt
          </TText>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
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
