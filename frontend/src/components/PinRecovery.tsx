/**
 * PinRecovery — flux « Code PIN oublié ? » depuis l'écran de verrouillage.
 * Étape 1 : vérification d'identité (email, téléphone ou date de naissance)
 * Étape 2 : nouveau PIN + confirmation → reset via /auth/pin/reset.
 */
import React, { useState } from "react";
import { Modal, View, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { Button } from "./Button";
import { api, apiError } from "../api";
import { showToast } from "../toastBus";
import { spacing, radii } from "../theme";
import { useThemedColors } from "../themeContext";

export function PinRecovery({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const [step, setStep] = useState<1 | 2>(1);
  const [identity, setIdentity] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => { setStep(1); setIdentity(""); setPin(""); setPin2(""); setResetToken(""); setErr(null); };
  const close = () => { reset(); onClose(); };

  const verify = async () => {
    setBusy(true); setErr(null);
    try {
      const { data } = await api.post("/auth/pin/forgot-verify", { value: identity.trim() });
      setResetToken(data.reset_token);
      setStep(2);
    } catch (e: any) {
      setErr(apiError(e));
    } finally { setBusy(false); }
  };

  const submit = async () => {
    if (pin !== pin2) { setErr("Les deux codes PIN ne correspondent pas"); return; }
    setBusy(true); setErr(null);
    try {
      await api.post("/auth/pin/reset", { reset_token: resetToken, new_pin: pin });
      showToast("Code PIN réinitialisé — entrez votre nouveau code pour déverrouiller", "success");
      reset();
      onDone();
    } catch (e: any) {
      setErr(apiError(e));
    } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.bg}>
        <View style={styles.card}>
          <View style={styles.head}>
            <TText variant="title" weight="extraBold">{step === 1 ? "PIN oublié" : "Nouveau code PIN"}</TText>
            <TouchableOpacity onPress={close} style={{ padding: 4 }}><Ionicons name="close" size={22} color={colors.neutrals.textPrimary} /></TouchableOpacity>
          </View>
          {err ? (
            <View style={styles.errBox}><Ionicons name="alert-circle" size={16} color={colors.status.error} /><TText variant="caption" color={colors.status.error} style={{ flex: 1, marginLeft: 8 }}>{err}</TText></View>
          ) : null}
          {step === 1 ? (
            <>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md, lineHeight: 19 }}>
                Vérifiez votre identité — saisissez votre <TText weight="bold">email</TText>, votre <TText weight="bold">numéro de téléphone</TText> ou votre <TText weight="bold">date de naissance</TText> (AAAA-MM-JJ) telle qu'enregistrée sur votre compte.
              </TText>
              <TextInput
                value={identity} onChangeText={setIdentity} autoCapitalize="none"
                placeholder="email / téléphone / date de naissance"
                style={styles.input} placeholderTextColor={colors.neutrals.textTertiary}
              />
              <Button title="Vérifier mon identité" icon="shield-checkmark" loading={busy} disabled={identity.trim().length < 4} onPress={verify} />
            </>
          ) : (
            <>
              <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
                Identité vérifiée — choisissez votre nouveau code PIN à 6 chiffres.
              </TText>
              <TextInput value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry placeholder="Nouveau PIN (6 chiffres)" style={[styles.input, styles.pin]} placeholderTextColor={colors.neutrals.textTertiary} />
              <TextInput value={pin2} onChangeText={(v) => setPin2(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" secureTextEntry placeholder="Confirmer le PIN" style={[styles.input, styles.pin]} placeholderTextColor={colors.neutrals.textTertiary} />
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
  input: { borderWidth: 1, borderColor: c.neutrals.border, borderRadius: radii.lg, padding: 14, marginBottom: spacing.md, color: c.neutrals.textPrimary, backgroundColor: c.neutrals.background },
  pin: { fontSize: 22, letterSpacing: 8, textAlign: "center", fontWeight: "700" },
});
