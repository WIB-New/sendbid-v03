/**
 * /paybid/agency/cashin.tsx — Encaissement client (recharger compte d'un client).
 *
 * Flux réciproque (logique métier) : l'agent saisit le montant reçu en espèces,
 * génère un QR dynamique → le client le scanne sur SENDBID et valide par PIN.
 * Fallback : saisie directe de l'ID client + PIN agent (client absent/éloigné).
 */
import React, { useState, useEffect, useRef } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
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
import { paymentFeedback } from "../../../src/scanFeedback";
import { api, apiError } from "../../../src/api";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney } from "../../../src/utils/money";
import { useThemedPaybidColors } from "../../../src/themeContext";
import WebShell from "../../../src/components/WebShell";

export default function PaybidAgencyCashin() {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [mode, setMode] = useState<"qr" | "id">("qr");
  const [clientId, setClientId] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [finPinModal, setFinPinModal] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Flux QR : intent généré + polling de validation client
  const [intent, setIntent] = useState<{ id: string; qr_token: string; amount: number; currency: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [validatedBy, setValidatedBy] = useState<string | null>(null);
  const [clientProfileId, setClientProfileId] = useState<string | null>(null);
  const [validatedHint, setValidatedHint] = useState<string | null>(null);
  const [source, setSource] = useState("Espèces");
  // Canal direct — code de confirmation envoyé au téléphone du client
  // (téléphone basique / app indisponible) : l'agent saisit le code lu par
  // le client, qui tient lieu de validation.
  const [otpInfo, setOtpInfo] = useState<{ channel: string; phone: string } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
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
          showToast("QR expiré — générez-en un nouveau.", "info");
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
      const r = await api.post("/agent/cashin/init", { amount: n, payment_source: source.trim() || "Espèces" }, { __silent: true } as any);
      setIntent({ id: r.data.intent_id, qr_token: r.data.qr_token, amount: r.data.amount, currency: r.data.currency });
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  // Mode direct (ID client) — le client ne scanne pas : il reçoit une
  // notification et doit VALIDER dans SENDBID par son PIN (double signature
  // conservée — plus de crédit immédiat agent-seul).
  const submitDirect = async () => {
    if (busy) return;
    const n = parseFloat(amount.replace(",", "."));
    setBusy(true); setErr(null);
    try {
      const r = await api.post("/agent/cashin/init-direct", {
        profile_id: clientId.trim().toUpperCase(), amount: n,
        payment_source: source.trim() || "Espèces",
      });
      setIntent({ id: r.data.intent_id, qr_token: null as any, amount: r.data.amount, currency: r.data.currency });
      setValidatedBy(null);
      // Le nom du client identifié est connu dès l'init — on l'affiche dans
      // l'attente ET dans le récap si le poll ne le renvoie pas.
      setClientProfileId(r.data.client_profile_id || null);
      setDone(null);
      setValidatedHint(r.data.client_name || null);
      showToast(`Notification envoyée à ${r.data.client_name || "au client"} — en attente de sa validation.`, "success");
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  const openDirect = () => {
    const n = parseFloat(amount.replace(",", "."));
    if (!clientId.trim()) { showToast("Veuillez saisir l'ID du client", "error"); return; }
    if (!Number.isFinite(n) || n <= 0) { showToast("Montant invalide", "error"); return; }
    setErr(null); submitDirect();
  };

  const finalize = async (pin: string, transactionToken?: string) => {
    if (!intent || busy) return;
    setBusy(true); setErr(null);
    try {
      await api.post(`/agent/cashin/${intent.id}/finalize`, {
        pin: pin || undefined, transaction_token: transactionToken,
      });
      setDone(validatedBy || "Client");
      setValidatedBy(null);
      paymentFeedback();
      showToast("Encaissement finalisé — wallet client crédité.", "success");
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setBusy(false); }
  };

  // Envoie le code de confirmation au téléphone du client (PhoneVerify
  // d'abord — Telegram/WhatsApp/Signal/SMS — puis repli SMS).
  const sendOtp = async () => {
    if (!intent || otpBusy) return;
    setOtpBusy(true); setErr(null);
    try {
      const r = await api.post(`/agent/cashin/${intent.id}/send-otp`);
      setOtpInfo({ channel: r.data.channel_label || r.data.channel, phone: r.data.phone_masked });
      showToast(`Code envoyé par ${r.data.channel_label || "SMS"} au ${r.data.phone_masked}`, "success");
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setOtpBusy(false); }
  };

  // Le client lit le code à l'agent — il tient lieu de validation PIN.
  const verifyOtp = async () => {
    if (!intent || otpBusy || !otpCode.trim()) return;
    setOtpBusy(true); setErr(null);
    try {
      const r = await api.post(`/agent/cashin/${intent.id}/verify-otp`, { code: otpCode.trim() }, { __silent: true } as any);
      setValidatedBy(r.data.client_name || "Client");
      setClientProfileId(r.data.client_profile_id || clientProfileId);
      paymentFeedback();
    } catch (e: any) {
      const msg = apiError(e); setErr(msg); showToast(msg, "error");
    } finally { setOtpBusy(false); }
  };

  const cancel = async () => {
    if (!intent) { reset(); return; }
    try { await api.post(`/agent/cashin/${intent.id}/cancel`, {}); } catch { /* déjà clôturé */ }
    showToast("Opération annulée.", "info");
    reset();
  };

  const reset = () => { setIntent(null); setDone(null); setValidatedBy(null); setClientProfileId(null); setValidatedHint(null); setAmount(""); setClientId(""); setOtpInfo(null); setOtpCode(""); };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>Encaisser</TText>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.brownCard, { backgroundColor: "#54280f" }]}>
          <Ionicons name="arrow-down-circle" size={36} color="white" />
          <TText weight="extraBold" color="white" style={{ fontSize: 16, marginTop: 8 }}>Recharger un compte client</TText>
          <TText variant="caption" color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>
            Le client donne des espèces et valide par son PIN — zéro erreur de saisie.
          </TText>
        </View>

        {done ? (
          <ResultModal
            visible
            type="success"
            title="Encaissement confirmé"
            message={`Validé par ${done} — espèces ajoutées à votre caisse.`}
            details={[
              { label: "Montant", value: `${formatMoney(intent?.amount || 0)} ${intent?.currency}` },
              { label: "Client", value: done },
            ]}
            primaryAction={{ label: "Nouvel encaissement", onPress: reset }}
            secondaryAction={{ label: "Retour", onPress: () => goBack(router) }}
            onClose={reset}
            colors={paybidColors}
          />
        ) : intent && validatedBy ? (
          <View style={styles.formCard}>
            <View style={{ alignItems: "center", marginBottom: 12 }}>
              <Ionicons name="person-circle" size={44} color={paybidColors.primary.base} />
              <TText variant="subtitle" weight="extraBold" style={{ marginTop: 6 }}>Récapitulatif</TText>
            </View>
            {/* Récap complet (spec) : montant, client + compte, moyen de
                paiement, guichet — puis PIN agent pour finaliser. */}
            {[
              { l: "Montant à créditer", v: `${formatMoney(intent.amount)} ${intent.currency}` },
              { l: "Client", v: validatedBy },
              { l: "Compte client", v: clientProfileId || "—" },
              { l: "Moyen de paiement", v: source || "Espèces" },
            ].map((r) => (
              <View key={r.l} style={styles.recapRow}>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{r.l}</TText>
                <TText variant="body" weight="bold" color={paybidColors.neutrals.textPrimary}>{r.v}</TText>
              </View>
            ))}
            <Button title="Finaliser la transaction" icon="lock-closed" loading={busy} onPress={() => setFinPinModal(true)} style={{ marginTop: 16, backgroundColor: paybidColors.status.success }} />
            <Button title="Annuler l'opération" variant="ghost" onPress={cancel} style={{ marginTop: 8 }} />
          </View>
        ) : intent ? (
          <View style={[styles.formCard, { alignItems: "center" }]}>
            <TText variant="subtitle" weight="extraBold">{formatMoney(intent.amount)} {intent.currency}</TText>
            {intent.qr_token ? (
              <>
                <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
                  Présentez ce QR au client — il le scanne et valide par son PIN.
                </TText>
                <View style={styles.qrBox}>
                  <QRCode value={intent.qr_token} size={210} />
                </View>
                <View style={styles.waitRow}>
                  <Ionicons name="time-outline" size={16} color={paybidColors.primary.base} />
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                    En attente de la validation client… (valide 5 min)
                  </TText>
                </View>
              </>
            ) : (
              <>
                {/* Canal direct : pas de QR — le client valide dans son app. */}
                <Ionicons name="paper-plane" size={40} color={paybidColors.primary.base} style={{ marginTop: 10 }} />
                <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
                  Notification envoyée{validatedHint ? ` à ${validatedHint}` : " au client"} — il doit valider le dépôt dans SENDBID par son PIN.
                </TText>
                <View style={styles.waitRow}>
                  <Ionicons name="time-outline" size={16} color={paybidColors.primary.base} />
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                    En attente de la validation client… (valide 15 min)
                  </TText>
                </View>
                {/* Secours : client sans app — code par SMS/WhatsApp/etc. */}
                <View style={{ width: "100%", marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: paybidColors.neutrals.border }}>
                  <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center">
                    Client sans application ? Envoyez-lui un code de confirmation.
                  </TText>
                  {!otpInfo ? (
                    <Button title="Envoyer un code au client" icon="chatbubble-ellipses-outline" loading={otpBusy} onPress={sendOtp} style={{ marginTop: 8 }} />
                  ) : (
                    <>
                      <TText variant="caption" color={paybidColors.status.success} align="center" style={{ marginTop: 8 }}>
                        Code envoyé par {otpInfo.channel} au {otpInfo.phone} — saisissez le code lu par le client.
                      </TText>
                      <Input label="Code de confirmation" value={otpCode} onChangeText={setOtpCode} icon="keypad" keyboardType="number-pad" placeholder="000000" />
                      <Button title="Valider le code" icon="checkmark-circle" loading={otpBusy} disabled={!otpCode.trim()} onPress={verifyOtp} style={{ marginTop: 8, backgroundColor: paybidColors.status.success }} />
                      <Button title="Renvoyer le code" variant="ghost" loading={otpBusy} onPress={sendOtp} style={{ marginTop: 4 }} />
                    </>
                  )}
                </View>
              </>
            )}
            <Button title="Annuler" variant="ghost" onPress={cancel} style={{ marginTop: 10 }} />
          </View>
        ) : (
          <View style={styles.formCard}>
            <View style={styles.modeRow}>
              <TouchableOpacity style={[styles.modeBtn, mode === "qr" && styles.modeBtnOn]} onPress={() => setMode("qr")}>
                <Ionicons name="qr-code" size={18} color={mode === "qr" ? "white" : paybidColors.neutrals.textSecondary} />
                <TText weight="bold" color={mode === "qr" ? "white" : paybidColors.neutrals.textSecondary} style={{ marginLeft: 6, fontSize: 13 }}>QR client</TText>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modeBtn, mode === "id" && styles.modeBtnOn]} onPress={() => setMode("id")}>
                <Ionicons name="finger-print" size={18} color={mode === "id" ? "white" : paybidColors.neutrals.textSecondary} />
                <TText weight="bold" color={mode === "id" ? "white" : paybidColors.neutrals.textSecondary} style={{ marginLeft: 6, fontSize: 13 }}>ID client</TText>
              </TouchableOpacity>
            </View>
            {mode === "id" ? (
              <Input label="ID profil client (ex: SB-ABC123)" value={clientId} onChangeText={setClientId} icon="finger-print" autoCapitalize="characters" />
            ) : (
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 10 }}>
                Saisissez le montant reçu — le client s'identifie en scannant votre QR.
              </TText>
            )}
            <View style={{ marginTop: mode === "id" ? 10 : 0 }}>
              <Input label="Montant reçu en espèces" value={amount} onChangeText={setAmount} icon="cash" keyboardType="decimal-pad" placeholder="0,00" />
            </View>
            <Input label="Source de paiement" value={source} onChangeText={setSource} icon="receipt-outline" placeholder="Espèces" />
            {mode === "qr" ? (
              <Button title="Générer le QR de recharge" icon="qr-code" loading={busy} disabled={!amount} onPress={genQr} style={{ marginTop: 14, backgroundColor: paybidColors.status.success }} />
            ) : (
              <Button title="Notifier le client" icon="paper-plane" loading={busy} disabled={!clientId || !amount} onPress={openDirect} style={{ marginTop: 14, backgroundColor: paybidColors.status.success }} />
            )}
          </View>
        )}
      </ScrollView>
      {/* PIN agent — signature de la finalisation (double validation spec) */}
      <PinGate
        visible={finPinModal}
        title="Finaliser l'encaissement"
        subtitle={`${formatMoney(intent?.amount || 0)} ${intent?.currency || ""} → ${validatedBy || "client"}`}
        onSuccess={() => {}}
        returnPinToCaller={(pin, token) => { setFinPinModal(false); finalize(pin, token); }}
        submitError={err}
        onCancel={() => setFinPinModal(false)}
        allowBiometric
      />
      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  brownCard: { padding: spacing.lg, borderRadius: radii.xxl, marginBottom: spacing.md, alignItems: "flex-start" },
  formCard: { backgroundColor: c.neutrals.surface, padding: spacing.lg, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  modeRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  modeBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 10, borderRadius: radii.lg, backgroundColor: c.neutrals.background },
  modeBtnOn: { backgroundColor: c.primary.base },
  qrBox: { backgroundColor: "white", padding: 16, borderRadius: radii.lg, marginTop: 14, alignSelf: "center" },
  waitRow: { flexDirection: "row", alignItems: "center", marginTop: 14 },
  recapRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
});
