/**
 * /paybid/agency/cashin.tsx — Encaissement client (recharger compte d'un client).
 *
 * Flux (spec refonte P3) : l'agent saisit le montant reçu en espèces, génère un
 * QR dynamique → le client le scanne sur SENDBID et valide par son PIN →
 * l'agent finalise SANS PIN. Le numéro SendBid du client n'est jamais saisi.
 */
import React, { useState, useEffect, useRef } from "react";
import { t, useLocale } from "../../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, TextInput } from "react-native";
import { showToast } from "../../../src/toastBus";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import QRCode from "react-native-qrcode-svg";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { PinGate } from "../../../src/components/PinGate";
import ResultModal from "../../../src/components/ResultModal";
import ConfirmModal from "../../../src/components/ConfirmModal";
import { paymentFeedback } from "../../../src/scanFeedback";
import { api, apiError } from "../../../src/api";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney } from "../../../src/utils/money";
import { useThemedPaybidColors } from "../../../src/themeContext";
import WebShell from "../../../src/components/WebShell";
import { OperatorGate } from "../../../src/components/OperatorGate";

export default function PaybidAgencyCashin() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [finPinModal, setFinPinModal] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Flux QR : intent généré + polling de validation client
  const [intent, setIntent] = useState<{ id: string; qr_token: string; amount: number; currency: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [validatedBy, setValidatedBy] = useState<string | null>(null);
  const [clientProfileId, setClientProfileId] = useState<string | null>(null);
  const [source, setSource] = useState(t("tpl.modeCash"));
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPoll = () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  useEffect(() => () => stopPoll(), []);

  // Polling : attend que le client ait scanné et validé par PIN
  useEffect(() => {
    if (!intent) { stopPoll(); return; }
    pollRef.current = setInterval(async () => {
      try {
        const r = await api.get(`/agent/cashin/${intent.id}`, { __silent: true } as any);
        if (r.data?.status === "VALIDATED") {
          stopPoll();
          setValidatedBy(r.data?.client_name || "Client");
          setClientProfileId(r.data?.client_profile_id || null);
          paymentFeedback();
        } else if (r.data?.status === "COMPLETED") {
          stopPoll();
          setDone(r.data?.client_name || "Client");
          paymentFeedback();
        } else if (r.data?.status === "EXPIRED" || r.data?.status === "CANCELLED") {
          stopPoll();
          showToast(t("pbOps.qrExpired"), "info");
          setIntent(null); setValidatedBy(null);
        }
      } catch { /* réseau : on retentera au prochain tick */ }
    }, 3000);
    return stopPoll;
  }, [intent]);

  const genQr = async () => {
    const n = parseFloat(amount.replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) { showToast("Montant invalide", "error"); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api.post("/agent/cashin/init", { amount: n, payment_source: source.trim() || t("tpl.modeCash") }, { __silent: true } as any);
      setIntent({ id: r.data.intent_id, qr_token: r.data.qr_token, amount: r.data.amount, currency: r.data.currency });
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  // Double signature : le client a validé par son PIN (statut VALIDATED),
  // l'agent signe la finalisation par le sien.
  const finalize = async (pin: string, transactionToken?: string) => {
    if (!intent || busy) return;
    setBusy(true); setErr(null);
    try {
      await api.post(`/agent/cashin/${intent.id}/finalize`, {
        pin: pin || undefined, transaction_token: transactionToken,
      }, { __silent: true } as any);
      setDone(validatedBy || "Client");
      setValidatedBy(null);
      paymentFeedback();
      showToast(t("pbOps.cashinFinalized"), "success");
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (busy) return;
    if (!intent) { reset(); return; }
    setBusy(true); setErr(null);
    try {
      await api.post(`/agent/cashin/${intent.id}/cancel`, {}, { __silent: true } as any);
      showToast(t("pbOps.opCancelled"), "info");
      reset();
    } catch (e: any) { /* déjà clôturé */
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  const reset = () => { setIntent(null); setDone(null); setValidatedBy(null); setClientProfileId(null); setAmount(""); };

  return (
    <OperatorGate>
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 6 }}>
          <TText variant="title" weight="extraBold">Encaisser</TText>
          <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("pbOps.rechargeClientWallet")}</TText>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {err ? (
          <View style={{ flexDirection: "row", alignItems: "center", padding: spacing.md, borderRadius: radii.lg, backgroundColor: paybidColors.overlays.errorSoft, borderWidth: 1, borderColor: paybidColors.status.error, marginBottom: spacing.md }}>
            <Ionicons name="alert-circle" size={18} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{err}</TText>
          </View>
        ) : null}

        {done ? (
          <ResultModal
            visible
            type="success"
            title={t("pbOps.cashinConfirmed")}
            message={t("tpl.validatedBy", { name: done })}
            details={[
              { label: "Montant", value: formatMoney(intent?.amount || 0, intent?.currency || "XOF") },
              { label: "Client", value: done },
            ]}
            primaryAction={{ label: "Nouvel encaissement", onPress: reset }}
            secondaryAction={{ label: "Retour", onPress: () => goBack(router) }}
            onClose={reset}
            colors={paybidColors}
          />
        ) : intent && validatedBy ? (
          <View style={styles.formCard}>
            {/* Carte client vérifiée (maquette : avatar + nom + @id + badge) */}
            <View style={styles.clientCard}>
              <View style={styles.avatar}>
                <TText weight="extraBold" color="white">{(validatedBy || "C").slice(0, 1)}</TText>
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <TText variant="body" weight="extraBold">{validatedBy}</TText>
                <TText variant="label" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>
                  {clientProfileId ? `@${clientProfileId}` : "—"} · QR validé par PIN
                </TText>
              </View>
              <View style={styles.verifiedPill}>
                <Ionicons name="checkmark-circle" size={12} color={paybidColors.accent.base} />
                <TText variant="label" weight="extraBold" color={paybidColors.accent.base} style={{ marginLeft: 4 }}>{t("pbOps.verified")}</TText>
              </View>
            </View>
            {/* Récap complet : montant, client + compte, moyen de paiement —
                puis PIN agent pour signer la finalisation. */}
            {[
              { l: "Montant à créditer", v: formatMoney(intent.amount, intent.currency || "XOF") },
              { l: "Client", v: validatedBy },
              { l: "Compte client", v: clientProfileId || "—" },
              { l: "Moyen de paiement", v: source || t("tpl.modeCash") },
            ].map((r) => (
              <View key={r.l} style={styles.recapRow}>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{r.l}</TText>
                <TText variant="body" weight="bold" color={paybidColors.neutrals.textPrimary}>{r.v}</TText>
              </View>
            ))}
            <Button title={t("pbOps.finalizeTx")} icon="lock-closed" loading={busy} onPress={() => setFinPinModal(true)} style={{ marginTop: 16, backgroundColor: paybidColors.accent.base }} />
            <Button title={t("pbOps.cancelOp")} variant="ghost" onPress={() => setConfirmCancel(true)} style={{ marginTop: 8 }} />
          </View>
        ) : intent ? (
          <View style={[styles.formCard, { alignItems: "center" }]}>
            <TText variant="subtitle" weight="extraBold">{formatMoney(intent.amount, intent.currency || "XOF")}</TText>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
              Présentez ce QR au client — il le scanne et valide par son PIN.
            </TText>
            <View style={styles.qrBox}>
              <QRCode value={intent.qr_token} size={140} color="#4E1E00" />
            </View>
            <View style={styles.waitRow}>
              <Ionicons name="time-outline" size={16} color={paybidColors.primary.base} />
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                En attente de la validation client… (valide 5 min)
              </TText>
            </View>
            <Button title="Annuler" variant="ghost" onPress={() => setConfirmCancel(true)} style={{ marginTop: 10 }} />
          </View>
        ) : (
          <>
            {/* Montant — grande saisie dans carte ambrée (maquette) */}
            <TText variant="caption" weight="bold" style={{ marginBottom: 8 }}>{t("pbOps.cashReceived")}</TText>
            <View style={styles.amountCard}>
              <TextInput
                testID="cashin-amount"
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={paybidColors.neutrals.textTertiary}
                style={{ flex: 1, minWidth: 0, fontSize: 26, fontWeight: "800", color: paybidColors.neutrals.textPrimary, paddingVertical: 0 }}
              />
              {/* flexShrink: 0 — sans minWidth:0 sur l'input, le flex web
                  poussait le suffixe hors du bord droit de la carte. */}
              <TText weight="extraBold" color={paybidColors.accent.base} style={{ flexShrink: 0 }}>FCFA</TText>
            </View>
            {/* Montants rapides (maquette : chips 5k/10k/25k/50k) */}
            <View style={styles.quickRow}>
              {["5 000", "10 000", "25 000", "50 000"].map((v) => {
                const active = amount === v.replace(/\s/g, "");
                return (
                  <TouchableOpacity key={v} style={[styles.quickChip, active && styles.quickChipActive]} onPress={() => setAmount(v.replace(/\s/g, ""))}>
                    <TText variant="caption" weight="bold" color={active ? "white" : paybidColors.neutrals.textPrimary}>{v}</TText>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.sourceRow}>
              <TText variant="label" color={paybidColors.neutrals.textSecondary}>Source</TText>
              <TextInput
                testID="cashin-source"
                value={source}
                onChangeText={setSource}
                placeholder={t("pbOps.cash")}
                placeholderTextColor={paybidColors.neutrals.textTertiary}
                style={{ flex: 1, minWidth: 0, marginLeft: 10, textAlign: "right", fontWeight: "700", color: paybidColors.neutrals.textPrimary, paddingVertical: 0 }}
              />
            </View>
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.lg }}>
              Le client confirme la recharge sur son téléphone
            </TText>
            <Button
              testID="cashin-recharge"
              title="Recharger"
              icon="arrow-forward"
              loading={busy}
              disabled={!amount}
              onPress={genQr}
              style={{ marginTop: spacing.sm, backgroundColor: paybidColors.accent.base }}
            />
          </>
        )}
      </ScrollView>
      {/* PIN agent — signature de la finalisation (double validation) */}
      <PinGate
        visible={finPinModal}
        title="Finaliser l'encaissement"
        subtitle={`${formatMoney(intent?.amount || 0, intent?.currency || "XOF")} → ${validatedBy || "client"}`}
        onSuccess={() => {}}
        returnPinToCaller={(pin, token) => { setFinPinModal(false); finalize(pin, token); }}
        submitError={err}
        onCancel={() => setFinPinModal(false)}
        allowBiometric
      />
      {/* Confirmation annulation — le QR peut être en cours de scan client */}
      <ConfirmModal
        visible={confirmCancel}
        title={t("pbOps.cancelOpQ")}
        message="L'encaissement en cours sera abandonné. Le client ne pourra plus valider ce QR."
        confirmLabel={t("pbOps.cancelOp")}
        icon="close-circle-outline"
        danger
        onConfirm={() => { setConfirmCancel(false); cancel(); }}
        onCancel={() => setConfirmCancel(false)}
      />
      </WebShell>
    </SafeAreaView>
    </OperatorGate>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  clientCard: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.background, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, padding: 12, marginBottom: 10 },
  avatar: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: c.accent.base, alignItems: "center", justifyContent: "center" },
  verifiedPill: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.accentSoft, borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 },
  amountCard: { flexDirection: "row", alignItems: "center", backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1.5, borderColor: c.primary.base, paddingHorizontal: 14, paddingVertical: 10, paddingRight: 18 },
  quickRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  quickChip: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radii.md, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border },
  quickChipActive: { backgroundColor: c.accent.base, borderColor: c.accent.base },
  sourceRow: { flexDirection: "row", alignItems: "center", marginTop: 14, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: c.neutrals.border, padding: 12 },
  qrBox: { backgroundColor: "white", padding: 16, borderRadius: radii.lg, marginTop: 14, alignSelf: "center" },
  waitRow: { flexDirection: "row", alignItems: "center", marginTop: 14 },
  recapRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
