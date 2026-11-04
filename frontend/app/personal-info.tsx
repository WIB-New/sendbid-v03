import React, { useEffect, useState } from "react";
import { showToast } from "../src/toastBus";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform } from "react-native";
import CenteredModal from "../src/components/CenteredModal";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Input } from "../src/components/Input";
import { Button } from "../src/components/Button";
import { api, apiError } from "../src/api";
import { useAuth } from "../src/store";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
// PROFIL.2 v6.4 — Email & téléphone modifiables avec procédure de vérification dédiée :
// Le bouton "Changer d'adresse email" est supprimé. Une icône "Modifier" devant
// l'email et le téléphone ouvre une procédure dédiée :
//   1) Saisie du nouveau email/téléphone
//   2) Envoi OTP / lien de confirmation
//   3) Saisie OTP pour valider
export default function PersonalInfo() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgType, setMsgType] = useState<"success" | "warning" | "info">("success");

  // États dédiés à la procédure de vérification
  const [showEmailFlow, setShowEmailFlow] = useState(false);
  const [showPhoneFlow, setShowPhoneFlow] = useState(false);
  const [showProfileOtp, setShowProfileOtp] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<1 | 2>(1); // 1 : saisie / 2 : OTP

  useEffect(() => {
    if (!user) return;
    const parts = (user.full_name || "").trim().split(/\s+/);
    setFirstName(parts.slice(0, -1).join(" ") || parts[0] || "");
    setLastName(parts.length > 1 ? parts[parts.length - 1] : "");
    setEmail(user.email || "");
    setPhone(user.phone || "");
    setAddress((user as any).address || "");
    setCity((user as any).city || "");
    setCountry((user as any).country || "");
  }, [user]);

  // Sécurité : toute modification des champs d'identité passe par un
  // code OTP envoyé sur les coordonnées actuelles du compte.
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api.post("/auth/request-profile-otp");
      setOtp("");
      setShowProfileOtp(true);
      setMsgType("info");
      setMsg("Un code de vérification vous a été envoyé par email et SMS. Saisissez-le pour confirmer la modification.");
    } catch (e: any) {
      setMsgType("info");
      setMsg(apiError(e));
    } finally { setBusy(false); }
  };

  const confirmSave = async () => {
    if (!otp || otp.length < 4) {
      showToast("Code requis — Saisissez le code reçu par email/SMS.", "error");
      return;
    }
    setBusy(true);
    try {
      await api.put("/auth/me", {
        full_name: `${firstName} ${lastName}`.trim(),
        address,
        city: city.trim() || undefined,
        country: country.trim() || undefined,
        otp,
      });
      await refreshMe();
      setShowProfileOtp(false);
      setMsgType("success");
      setMsg("Vos informations ont été enregistrées.");
    } catch (e: any) {
      setMsgType("info");
      setMsg(apiError(e));
    } finally { setBusy(false); }
  };

  // Procédure email : étape 1 saisie → étape 2 OTP
  const startEmailChange = () => { setNewEmail(email); setStep(1); setOtp(""); setShowEmailFlow(true); };
  const submitEmailStep1 = async () => {
    const trimmed = (newEmail || "").trim();
    if (!trimmed || trimmed === email) {
      showToast("Saisissez une nouvelle adresse email différente de l'actuelle.", "info");
      return;
    }
    try {
      await api.post("/auth/request-email-change", { new_email: trimmed });
      setStep(2);
      setMsgType("warning");
      setMsg(`Un lien et un code de confirmation ont été envoyés à ${trimmed}. Saisissez le code reçu pour valider la modification.`);
    } catch (e: any) {
      showToast(apiError(e), "error");
    }
  };
  const submitEmailStep2 = async () => {
    if (!otp || otp.length < 4) {
      showToast("Code requis — Saisissez le code OTP reçu par email.", "error");
      return;
    }
    try {
      await api.post("/auth/confirm-email-change", { new_email: newEmail.trim(), otp });
      await refreshMe();
      setShowEmailFlow(false);
      setMsgType("success");
      setMsg("Adresse email mise à jour avec succès.");
    } catch (e: any) {
      showToast(apiError(e), "error");
    }
  };

  // Procédure téléphone : étape 1 saisie → étape 2 OTP
  const startPhoneChange = () => { setNewPhone(phone); setStep(1); setOtp(""); setShowPhoneFlow(true); };
  const submitPhoneStep1 = async () => {
    const trimmed = (newPhone || "").trim();
    if (!trimmed || trimmed === phone) {
      showToast("Téléphone invalide — Saisissez un nouveau numéro différent de l'actuel.", "error");
      return;
    }
    try {
      await api.post("/auth/request-phone-otp", { phone: trimmed });
      setStep(2);
      setMsgType("warning");
      setMsg(`Un code OTP a été envoyé par SMS au ${trimmed}. Saisissez-le pour valider la modification.`);
    } catch (e: any) {
      showToast(apiError(e), "error");
    }
  };
  const submitPhoneStep2 = async () => {
    if (!otp || otp.length < 4) {
      showToast("Code requis — Saisissez le code OTP reçu par SMS.", "error");
      return;
    }
    try {
      await api.post("/auth/verify-phone-otp", { code: otp });
      await refreshMe();
      setShowPhoneFlow(false);
      setMsgType("success");
      setMsg("Numéro de téléphone mis à jour avec succès.");
    } catch (e: any) {
      showToast(apiError(e), "error");
    }
  };

  return (
    <Screen title="Mes informations personnelles" back hero>
      <View style={styles.notice}>
        <Ionicons name="information-circle" size={16} color={colors.primary.base} />
        <TText variant="caption" color={colors.primary.base} weight="semiBold" style={{ marginLeft: 8, flex: 1 }}>
          Toute modification du profil est protégée par un code de vérification envoyé à vos coordonnées.
        </TText>
      </View>

      <Input testID="pi-firstname" label="Prénom" value={firstName} onChangeText={setFirstName} icon="person-outline" />
      <Input testID="pi-lastname" label="Nom" value={lastName} onChangeText={setLastName} icon="person-outline" />

      {/* Email — non modifiable directement, icône "Modifier" déclenche le flow */}
      <View style={styles.fieldRow}>
        <View style={{ flex: 1 }}>
          <Input testID="pi-email" label="Adresse email" value={email} editable={false} icon="mail-outline" />
        </View>
        <TouchableOpacity testID="pi-email-edit" onPress={startEmailChange} style={styles.editIconBtn} activeOpacity={0.7}>
          <Ionicons name="create-outline" size={16} color={colors.primary.base} />
          <TText variant="label" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 4 }}>Modifier</TText>
        </TouchableOpacity>
      </View>

      {/* Téléphone — non modifiable directement, icône "Modifier" déclenche le flow */}
      <View style={styles.fieldRow}>
        <View style={{ flex: 1 }}>
          <Input testID="pi-phone" label="Numéro de téléphone" value={phone} editable={false} icon="call-outline" />
        </View>
        <TouchableOpacity testID="pi-phone-edit" onPress={startPhoneChange} style={styles.editIconBtn} activeOpacity={0.7}>
          <Ionicons name="create-outline" size={16} color={colors.primary.base} />
          <TText variant="label" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 4 }}>Modifier</TText>
        </TouchableOpacity>
      </View>

      <Input testID="pi-address" label="Adresse postale" value={address} onChangeText={setAddress} icon="location-outline" multiline />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Input testID="pi-city" label="Ville" value={city} onChangeText={setCity} icon="business-outline" />
        </View>
        <View style={{ flex: 1 }}>
          <Input testID="pi-country" label="Pays (code ex: SN)" value={country} onChangeText={setCountry} icon="flag-outline" autoCapitalize="characters" maxLength={2} />
        </View>
      </View>
      {(user as any)?.role === "agent" ? (
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: -4, marginBottom: 8 }}>
          Agent PAYBID : votre ville/pays détermine les offres d'enchères qui vous sont proposées.
        </TText>
      ) : null}

      {msg ? (
        <View style={[styles.inline, { backgroundColor: msgType === "success" ? "#D1FAE5" : msgType === "warning" ? "#FEF3C7" : "#FEE2E2" }]}>
          <TText variant="caption" weight="semiBold" color={msgType === "success" ? "#065F46" : msgType === "warning" ? "#92400E" : "#991B1B"}>{msg}</TText>
        </View>
      ) : null}

      <Button testID="pi-save" title="Enregistrer" icon="checkmark" onPress={save} loading={busy} style={{ marginTop: spacing.lg }} />

      {/* Modal Email change — centrée (safe-area + clavier) */}
      <CenteredModal visible={showEmailFlow} onClose={() => setShowEmailFlow(false)}>
        <TText variant="subtitle" weight="extraBold">{step === 1 ? "Modifier l'adresse email" : "Vérification email"}</TText>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4, marginBottom: 14 }}>
          {step === 1 ? "Saisissez votre nouvelle adresse email." : "Saisissez le code OTP reçu par email."}
        </TText>
        {step === 1 ? (
          <>
            <Input testID="pi-new-email" label="Nouvelle adresse email" value={newEmail} onChangeText={setNewEmail} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" />
            <Button testID="pi-email-step1" title="Envoyer le code" icon="paper-plane-outline" onPress={submitEmailStep1} style={{ marginTop: 12 }} />
          </>
        ) : (
          <>
            <Input testID="pi-otp-email" label="Code OTP" value={otp} onChangeText={setOtp} icon="keypad-outline" keyboardType="number-pad" />
            <Button testID="pi-email-step2" title="Confirmer la modification" icon="checkmark" onPress={submitEmailStep2} style={{ marginTop: 12 }} />
          </>
        )}
      </CenteredModal>

      {/* Modal OTP profil — vérification avant enregistrement */}
      <CenteredModal visible={showProfileOtp} onClose={() => setShowProfileOtp(false)}>
        <TText variant="subtitle" weight="extraBold">Vérification de sécurité</TText>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4, marginBottom: 14 }}>
          Saisissez le code à 6 chiffres envoyé à votre email et votre téléphone pour confirmer la modification de votre profil.
        </TText>
        <Input testID="pi-otp-profile" label="Code de vérification" value={otp} onChangeText={setOtp} icon="keypad-outline" keyboardType="number-pad" maxLength={6} />
        <Button testID="pi-otp-confirm" title="Confirmer la modification" icon="shield-checkmark" onPress={confirmSave} loading={busy} style={{ marginTop: 12 }} />
        <TouchableOpacity onPress={save} disabled={busy} style={{ marginTop: 14, alignSelf: "center" }}>
          <TText variant="caption" weight="bold" color={colors.primary.base}>Renvoyer le code</TText>
        </TouchableOpacity>
      </CenteredModal>

      {/* Modal Phone change — centrée */}
      <CenteredModal visible={showPhoneFlow} onClose={() => setShowPhoneFlow(false)}>
        <TText variant="subtitle" weight="extraBold">{step === 1 ? "Modifier le téléphone" : "Vérification SMS"}</TText>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4, marginBottom: 14 }}>
          {step === 1 ? "Saisissez votre nouveau numéro de téléphone." : "Saisissez le code OTP reçu par SMS."}
        </TText>
        {step === 1 ? (
          <>
            <Input testID="pi-new-phone" label="Nouveau numéro" value={newPhone} onChangeText={setNewPhone} icon="call-outline" keyboardType="phone-pad" />
            <Button testID="pi-phone-step1" title="Envoyer le code SMS" icon="paper-plane-outline" onPress={submitPhoneStep1} style={{ marginTop: 12 }} />
          </>
        ) : (
          <>
            <Input testID="pi-otp-phone" label="Code OTP" value={otp} onChangeText={setOtp} icon="keypad-outline" keyboardType="number-pad" />
            <Button testID="pi-phone-step2" title="Confirmer la modification" icon="checkmark" onPress={submitPhoneStep2} style={{ marginTop: 12 }} />
          </>
        )}
      </CenteredModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: "row", alignItems: "center", backgroundColor: colors.overlays.primarySoft, padding: spacing.md, borderRadius: radii.lg, marginBottom: spacing.md },
  inline: { padding: spacing.md, borderRadius: radii.lg, marginTop: spacing.md },
  fieldRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  editIconBtn: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 8, borderRadius: radii.full, backgroundColor: colors.overlays.primarySoft, marginBottom: 14 },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.neutrals.surface, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, paddingBottom: spacing.xl },
});
