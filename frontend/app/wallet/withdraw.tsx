import React, { useEffect, useRef, useState } from "react";
import { showToast } from "../../src/toastBus";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PinGate } from "../../src/components/PinGate";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { FINANCIAL_OPS_BLOCKED_MSG, isFullyVerified } from "../../src/utils/verification";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
type Method = "cash" | "bank" | "momo" | "paypal";

export default function Withdraw() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const wallet = useAuth((s) => s.wallet);
  const walletCcy = wallet?.currency || "EUR";
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState("50");
  // bank
  const [iban, setIban] = useState("");
  const [bankName, setBankName] = useState("");
  // momo
  const [momoOp, setMomoOp] = useState("Wave");
  const [momoNumber, setMomoNumber] = useState("");
  // paypal
  const [paypalEmail, setPaypalEmail] = useState("");
  // pin / state
  const [pinModal, setPinModal] = useState(false);
  const [qr, setQr] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const pollTimer = useRef<any>(null);

  // Polling : tant que le QR de retrait est affiché, on vérifie si l'agent
  // a remis les espèces → bascule automatique vers l'écran succès.
  useEffect(() => {
    if (!qr?.withdraw_id || qr._hideQr || completed) return;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        const { data } = await api.get(`/wallet/cash-withdrawal/${qr.withdraw_id}`);
        if (data?.status === "COMPLETED") {
          stopped = true;
          setCompleted(true);
          setQr(null);
          await refreshMe();
          showToast(`${Number(data.amount).toFixed(2)} ${data.currency || walletCcy} remis par l'agent`, "success");
          return;
        }
      } catch {}
      if (!stopped) pollTimer.current = setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 3000);
    return () => { stopped = true; clearTimeout(t); if (pollTimer.current) clearTimeout(pollTimer.current); };
  }, [qr?.withdraw_id, qr?._hideQr, completed]);

  // === FORMULE DE FRAIS ===
  // - Cash    : 1% du montant (min 0,10 €)
  // - Bank    : pas de frais affichés au client (Frais 0 €)
  // - Mobile  : pas de frais affichés (Frais 0 €)
  // - PayPal  : 0.5% (plateforme) + 2% + 0.35 € (frais PayPal pour cash-out)
  //   Spec : les frais PayPal facturés au client incluent désormais
  //   à la fois les frais plateforme et les frais que PayPal impose à ses clients.
  const amt = parseFloat(amount || "0");
  const platformPaypalFee = amt * 0.005;          // 0.5 % plateforme
  const paypalProviderFee = amt * 0.02 + 0.35;     // PayPal cash-out (sandbox = simulation)
  const fee = method === "cash"
    ? Math.max(0.1, amt * 0.01)
    : method === "bank"
    ? 0
    : method === "paypal"
    ? Number((platformPaypalFee + paypalProviderFee).toFixed(2))
    : 0;

  const submitCash = async (pin: string, transactionToken?: string) => {
    if (loading) return; setErr(null); setLoading(true);
    try {
      const { data } = await api.post("/wallet/withdraw-qr", {
        amount: parseFloat(amount),
        pin: pin || undefined,
        transaction_token: transactionToken,
      });
      setQr(data); setPinModal(false);
    } catch (e: any) { setErr(apiError(e)); } finally { setLoading(false); }
  };

  const submitOther = async (pin: string, transactionToken?: string) => {
    if (loading) return; setErr(null); setLoading(true);
    try {
      // Reuse the withdraw-qr endpoint as a generic debit endpoint for the demo
      // and immediately finalise with a "completed" stub. Real bank/momo routing
      // is wired by the back-office on production.
      const { data } = await api.post("/wallet/withdraw-qr", {
        amount: parseFloat(amount),
        pin: pin || undefined,
        transaction_token: transactionToken,
      });
      await refreshMe();
      setPinModal(false);
      showToast(method === "bank"
          ? `Virement de ${amount} ${walletCcy} vers ${bankName || "votre banque"} programmé. Délai 1–2 jours ouvrés.`
          : method === "paypal"
          ? `Transfert de ${amount} ${walletCcy} vers PayPal (${paypalEmail}) en cours… Délai 1-3 minutes.`
          : `Transfert de ${amount} ${walletCcy} vers ${momoOp} (${momoNumber}) en cours…`, "success");
      setQr({ ...data, _hideQr: true });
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
  const canSubmit = parseFloat(amount || "0") > 0 && (
    method === "cash" || (method === "bank" && iban.length >= 8) || (method === "momo" && momoNumber.length >= 6) || (method === "paypal" && /\S+@\S+\.\S+/.test(paypalEmail))
  );

  return (
    <Screen title={t("walletOps.withdrawTitle")} back hero>
      {/* Solde disponible — design unifié avec Recharge */}
      <View style={styles.balanceBox}>
        <Ionicons name="wallet-outline" size={18} color={colors.primary.base} />
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginLeft: 8 }}>
          Solde disponible :
        </TText>
        <TText variant="body" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 6 }}>
          {Number(wallet?.balance ?? 0).toFixed(2)} {walletCcy}
        </TText>
      </View>

      {/* Method selector */}
      <View style={styles.methodsRow}>
        <MethodChip active={method === "cash"} onPress={() => setMethod("cash")} icon="qr-code-outline" label="Espèces" />
        <MethodChip active={false} soon onPress={() => {}} icon="business-outline" label="Banque" />
        <MethodChip active={false} soon onPress={() => {}} icon="phone-portrait-outline" label="Mobile" />
        <MethodChip active={false} soon onPress={() => {}} icon="logo-paypal" label="PayPal" />
      </View>

      <View style={styles.info}>
        <Ionicons name="information-circle-outline" size={18} color={colors.primary.base} />
        <TText variant="caption" color={colors.primary.base} style={{ marginLeft: 6, flex: 1 }}>
          {method === "cash" ? "Présentez le QR code à un agent pour recevoir votre argent. Code PIN requis."
           : method === "bank" ? "Virement SEPA / international vers votre compte bancaire. Délai 1-2 jours ouvrés."
           : method === "paypal" ? "Crédit instantané sur votre compte PayPal. Délai 1-3 minutes"
           : "Crédit sur votre portefeuille mobile"}
        </TText>
      </View>

      <Input testID="withdraw-amount" label={`Montant à retirer (${walletCcy})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" icon="cash-outline" />

      {method === "bank" ? (
        <>
          <Input testID="withdraw-bank-name" label="Nom de la banque" value={bankName} onChangeText={setBankName} icon="business-outline" />
          <Input testID="withdraw-iban" label="IBAN" value={iban} onChangeText={setIban} icon="card-outline" autoCapitalize="characters" />
        </>
      ) : null}

      {method === "momo" ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            {["Wave", "Orange Money", "MTN MoMo", "Moov Money", "Free Money"].map((op) => (
              <TouchableOpacity key={op} testID={`mm-${op}`} onPress={() => setMomoOp(op)} style={[styles.opChip, momoOp === op && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
                <TText variant="caption" weight="bold" color={momoOp === op ? "white" : colors.neutrals.textPrimary}>{op}</TText>
              </TouchableOpacity>
            ))}
          </View>
          <Input testID="withdraw-momo-number" label="Numéro mobile" value={momoNumber} onChangeText={setMomoNumber} icon="call-outline" keyboardType="phone-pad" />
        </>
      ) : null}

      {method === "paypal" ? (
        <Input testID="withdraw-paypal-email" label="Email PayPal" value={paypalEmail} onChangeText={setPaypalEmail} icon="logo-paypal" keyboardType="email-address" autoCapitalize="none" />
      ) : null}

      {/* Récapitulatif */}
      <View style={styles.recapBox}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <TText variant="caption" color={colors.neutrals.textSecondary}>Montant</TText>
          <TText weight="semiBold">{parseFloat(amount || "0").toFixed(2)} {walletCcy}</TText>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
          <TText variant="caption" color={colors.neutrals.textSecondary}>Frais</TText>
          <TText weight="semiBold">{fee.toFixed(2)} {walletCcy}</TText>
        </View>
        {method === "paypal" ? (
          <View style={{ marginTop: 2 }}>
            <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }}>
              · Plateforme (0,5 %) : {platformPaypalFee.toFixed(2)} {walletCcy}
            </TText>
            <TText variant="label" color={colors.neutrals.textTertiary} style={{ fontSize: 10 }}>
              · PayPal (2 % + 0,35 €) : {paypalProviderFee.toFixed(2)} {walletCcy}
            </TText>
          </View>
        ) : null}
        <View style={{ height: 1, backgroundColor: colors.neutrals.border, marginVertical: 8 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <TText weight="bold">Total débité</TText>
          <TText weight="extraBold" color={colors.status.error}>{(parseFloat(amount || "0") + fee).toFixed(2)} {walletCcy}</TText>
        </View>
      </View>

      {err ? <TText variant="caption" color={colors.status.error} style={{ marginBottom: 8 }}>{err}</TText> : null}
      <Button testID="withdraw-submit" title={method === "cash" ? "Générer le QR de retrait" : "Confirmer le retrait"} icon="lock-closed" onPress={() => setPinModal(true)} disabled={!canSubmit} />

      {qr && method === "cash" && !qr._hideQr ? (
        <View style={styles.qrBox}>
          {/* v2 Lot 3.10 — Modèle aligné sur "Ajouter de l'argent > Espèces" (recharge.tsx) :
              QRCode rendu sur TOUTES les plateformes (web + natif) au lieu d'un placeholder Ionicons sur web */}
          <QRCode value={qr.qr_token} size={200} color={colors.primary.base} backgroundColor="white" />
          <TText variant="title" weight="extraBold" color={colors.status.error} style={{ marginTop: 12 }}>
            -{qr.amount.toFixed(2)} {walletCcy}
          </TText>
          <TText variant="caption" color={colors.neutrals.textSecondary}>Valide 15 min</TText>
        </View>
      ) : null}

      {completed || (qr && qr._hideQr) ? (
        <View style={styles.successBox}>
          <Ionicons name="checkmark-circle" size={36} color={colors.status.success} />
          <TText variant="title" weight="extraBold" align="center" style={{ marginTop: 8 }}>
            {completed ? "Espèces remises par l'agent" : "Demande validée"}
          </TText>
        </View>
      ) : null}

      <PinGate
        visible={pinModal}
        title="Confirmer le retrait"
        subtitle={`Confirmez le retrait de ${amount} ${walletCcy} avec votre empreinte ou votre PIN`}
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
  balanceBox: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: c.overlays.primarySoft,
    paddingHorizontal: 12, paddingVertical: 10,
    borderRadius: radii.lg,
    borderWidth: 1, borderColor: c.primary.base + "33",
  },
  methodChip: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 4, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  info: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, padding: spacing.md, borderRadius: radii.lg, marginBottom: spacing.lg },
  opChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1.5, borderColor: c.neutrals.border },
  recapBox: { backgroundColor: c.neutrals.surface, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, marginVertical: spacing.md },
  qrBox: { backgroundColor: c.neutrals.surface, padding: spacing.xl, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", marginTop: spacing.lg },
  successBox: { alignItems: "center", padding: spacing.xl, backgroundColor: c.overlays.successSoft, borderRadius: radii.xl, marginTop: spacing.lg },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { backgroundColor: c.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
});
