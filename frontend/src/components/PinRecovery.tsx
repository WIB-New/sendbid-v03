/**
 * PinRecovery — flux « Code PIN oublié ? » depuis l'écran de verrouillage.
 * Étape 1 : envoi d'un code OTP à l'email enregistré du compte
 * Étape 2 : saisie du code → jeton de reset
 * Étape 3 : nouveau PIN + confirmation → /auth/pin/reset.
 */
import React, { useEffect, useRef, useState } from "react";
import { Modal, View, StyleSheet, TouchableOpacity, TextInput } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { Button } from "./Button";
import { api, apiError } from "../api";
import { showToast } from "../toastBus";
import { spacing, radii } from "../theme";
import { useThemedColors } from "../themeContext";
import { useAuth } from "../store";

export function PinRecovery({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const user = useAuth((st) => st.user);
  // Email masqué montré AVANT l'envoi — l'utilisateur sait où part le code.
  const userEmail = String(user?.email || "");
  const maskedEmail = userEmail.includes("@")
    ? userEmail[0] + "•••" + userEmail.slice(userEmail.indexOf("@"))
    : "";
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [emailHint, setEmailHint] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Compte à rebours : 10 min de validité du code + cooldown 60 s avant renvoi.
  const [expiresIn, setExpiresIn] = useState(600);
  const [resendIn, setResendIn] = useState(60);
  const timer = useRef<any>(null);

  useEffect(() => {
    if (step !== 2) { if (timer.current) clearInterval(timer.current); return; }
    timer.current = setInterval(() => {
      setExpiresIn((s) => Math.max(0, s - 1));
      setResendIn((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(timer.current);
  }, [step]);

  const reset = () => { setStep(1); setEmailHint(""); setCode(""); setPin(""); setPin2(""); setResetToken(""); setErr(null); setExpiresIn(600); setResendIn(60); };
  const close = () => { reset(); onClose(); };

  const sendCode = async () => {
    setBusy(true); setErr(null);
    try {
      const { data } = await api.post("/auth/pin/forgot-send", {});
      setEmailHint(data.email_hint || "votre email");
      setExpiresIn(600); setResendIn(60);
      setStep(2);
    } catch (e: any) { setErr(apiError(e)); } finally { setBusy(false); }
  };

  const verify = async () => {
    setBusy(true); setErr(null);
    try {
      const { data } = await api.post("/auth/pin/forgot-verify", { code: code.trim() });
      setResetToken(data.reset_token);
      setStep(3);
    } catch (e: any) { setErr(apiError(e)); } finally { setBusy(false); }
  };

  const submit = async () => {
    if (pin !== pin2) { setErr("Les deux codes PIN ne correspondent pas"); return; }
    setBusy(true); setErr(null);
    try {
      await api.post("/auth/pin/reset", { reset_token: resetToken, new_pin: pin });
      showToast("Code PIN réinitialisé — entrez votre nouveau code pour déverrouiller", "success");
      reset();
      onDone();
    } catch (e: any) { setErr(apiError(e)); } finally { setBusy(false); }
  };

  const titles = { 1: "PIN oublié", 2: "Code de vérification", 3: "Nouveau code PIN" } as const;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.bg}>
        <View style={styles.card}>
          <View style={styles.head}>
            <TText variant="title" weight="extraBold">{titles[step]}</TText>
            <TouchableOpacity onPress={close} style={{ padding: 4 }}><Ionicons name="close" size={22} color={colors.neutrals.textPrimary} /></TouchableOpacity>
          </View>
          {err ? (
            <View style={styles.errBox}><Ionicons name="alert-circle" size={16} color={colors.status.error} /><TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>{err}</TText></View>
          ) : null}
          {step === 1 ? (
            <>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.sm, lineHeight: 19 }}>
                Pour votre sécurité, nous allons envoyer un code de vérification à l'adresse email enregistrée sur votre compte.
              </TText>
              {maskedEmail ? (
                <View style={styles.emailChip}>
                  <Ionicons name="mail-outline" size={16} color={colors.primary.base} />
                  <TText variant="caption" weight="bold" color={colors.primary.base} style={{ marginLeft: 8 }}>{maskedEmail}</TText>
                </View>
              ) : null}
              <Button title="Envoyer le code par email" icon="mail" loading={busy} onPress={sendCode} />
            </>
          ) : step === 2 ? (
            <>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.sm, lineHeight: 19 }}>
                Un code à 6 chiffres a été envoyé à <TText weight="bold">{emailHint}</TText>.
              </TText>
              <TText variant="caption" weight="extraBold" color={expiresIn > 0 ? colors.primary.base : colors.status.error} align="center" style={{ marginBottom: spacing.md, fontSize: 15 }}>
                {expiresIn > 0 ? `Expire dans ${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, "0")}` : "Code expiré — renvoyez-en un nouveau"}
              </TText>
              <TextInput
                value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad" placeholder="Code à 6 chiffres"
                style={[styles.input, styles.big]} placeholderTextColor={colors.neutrals.textTertiary}
              />
              <Button title="Vérifier le code" icon="shield-checkmark" loading={busy} disabled={code.length !== 6} onPress={verify} />
              <TouchableOpacity onPress={sendCode} disabled={busy || resendIn > 0} style={{ marginTop: spacing.sm, alignItems: "center" }}>
                <TText variant="caption" weight="semiBold" color={resendIn > 0 ? colors.neutrals.textTertiary : colors.primary.base}>
                  {resendIn > 0 ? `Renvoyer le code (${resendIn}s)` : "Renvoyer le code"}
                </TText>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
                Identité vérifiée — choisissez votre nouveau code PIN à 6 chiffres.
              </TText>
              <TextInput value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry placeholder="Nouveau PIN (6 chiffres)" style={[styles.input, styles.big]} placeholderTextColor={colors.neutrals.textTertiary} />
              <TextInput value={pin2} onChangeText={(v) => setPin2(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry placeholder="Confirmer le PIN" style={[styles.input, styles.big]} placeholderTextColor={colors.neutrals.textTertiary} />
              <Button title="Réinitialiser mon PIN" icon="checkmark-circle" loading={busy} disabled={pin.length !== 6 || pin2.length !== 6} onPress={submit} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (c: any) => StyleSheet.create({
  bg: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: spacing.lg },
  card: { backgroundColor: c.neutrals.surface, borderRadius: radii.xxl, padding: spacing.lg },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  errBox: { flexDirection: "row", alignItems: "center", padding: 10, borderRadius: radii.lg, backgroundColor: c.overlays.errorSoft, borderWidth: 1, borderColor: c.status.error + "44", marginBottom: spacing.sm },
  emailChip: { flexDirection: "row", alignItems: "center", alignSelf: "center", paddingVertical: 8, paddingHorizontal: 14, borderRadius: radii.full, backgroundColor: c.overlays.infoSoft, marginBottom: spacing.md },
  input: { borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, padding: 14, marginBottom: spacing.md, color: c.neutrals.textPrimary, backgroundColor: c.neutrals.background },
  big: { fontSize: 22, letterSpacing: 8, textAlign: "center", fontWeight: "700" },
});
