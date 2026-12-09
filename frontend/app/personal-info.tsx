import React, { useEffect, useMemo, useState } from "react";
import { countryName } from "../src/utils/countryNames";
import { showToast } from "../src/toastBus";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, TouchableOpacity, Platform, Modal, FlatList, TextInput, StatusBar } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import CenteredModal from "../src/components/CenteredModal";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { Input } from "../src/components/Input";
import { Button } from "../src/components/Button";
import { api, apiError } from "../src/api";
import { CountryFlag } from "../src/components/CountryFlag";
import { useAuth } from "../src/store";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { ccy } from "../src/utils/money";

type Country = { country_code: string; country_name: string; flag?: string; currency?: string; cities?: string[]; capital?: string };
// PROFIL.2 v6.4 — Email & téléphone modifiables avec procédure de vérification dédiée :
// Le bouton "Changer d'adresse email" est supprimé. Une icône "Modifier" devant
// l'email et le téléphone ouvre une procédure dédiée :
//   1) Saisie du nouveau email/téléphone
//   2) Envoi OTP / lien de confirmation
//   3) Saisie OTP pour valider
export default function PersonalInfo() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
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

  // Sélecteurs pays/ville — même source que l'inscription (/corridors public).
  const [countries, setCountries] = useState<Country[]>([]);
  const [showCountry, setShowCountry] = useState(false);
  const [showCity, setShowCity] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [citySearch, setCitySearch] = useState("");

  useEffect(() => {
    api.get("/corridors", { params: { only_receivers: false } }).then((r) => {
      const list: Country[] = Array.isArray(r.data) ? r.data : (r.data?.corridors || []);
      setCountries(list);
    }).catch(() => {});
  }, []);

  const selectedCountry = useMemo(
    () => countries.find((c) => c.country_code === country.trim().toUpperCase()) || null,
    [countries, country]
  );

  const filteredCountries = useMemo(() => {
    const q = countrySearch.toLowerCase().trim();
    if (!q) return countries;
    return countries.filter((c) => c.country_name?.toLowerCase().includes(q) || c.country_code?.toLowerCase().includes(q));
  }, [countries, countrySearch]);

  const filteredCities = useMemo(() => {
    const list = selectedCountry?.cities ?? [];
    const q = citySearch.toLowerCase().trim();
    return q ? list.filter((c) => c.toLowerCase().includes(q)) : list;
  }, [selectedCountry, citySearch]);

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
      const { data } = await api.post("/auth/request-profile-otp", {}, { __silent: true } as any);
      setOtp("");
      setShowProfileOtp(true);
      setMsgType("info");
      setMsg(data?.dev_otp
        ? `Aucun canal d'envoi configuré — code de test : ${data.dev_otp}`
        : "Un code de vérification vous a été envoyé par email et SMS. Saisissez-le pour confirmer la modification.");
    } catch (e: any) {
      setMsgType("info");
      setMsg(apiError(e));
    } finally { setBusy(false); }
  };

  const confirmSave = async () => {
    if (!otp || otp.length < 4) {
      showToast(t("personalInfo.codeRequired"), "error");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.put("/auth/me", {
        full_name: `${firstName} ${lastName}`.trim(),
        address,
        city: city.trim() || undefined,
        country: country.trim() || undefined,
        otp,
      });
      await refreshMe();
      setShowProfileOtp(false);
      setMsgType("success");
      const notice = data?.wallet_notice;
      setMsg(notice
        ? `Informations enregistrées. Votre solde reste en ${notice.wallet_currency} : changer de pays ne convertit pas votre argent. Vous pouvez choisir votre devise d'affichage dans les paramètres.`
        : "Vos informations ont été enregistrées.");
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
      showToast(t("personalInfo.newEmailDiff"), "info");
      return;
    }
    try {
      const { data } = await api.post("/auth/request-email-change", { new_email: trimmed }, { __silent: true } as any);
      setStep(2);
      setMsgType("warning");
      setMsg(data?.dev_otp
        ? `Email non envoyé (aucun service email configuré) — code de test : ${data.dev_otp}`
        : `Un lien et un code de confirmation ont été envoyés à ${trimmed}. Saisissez le code reçu pour valider la modification.`);
    } catch (e: any) {
      showToast(apiError(e), "error");
    }
  };
  const submitEmailStep2 = async () => {
    if (!otp || otp.length < 4) {
      showToast(t("personalInfo.otpEmailRequired"), "error");
      return;
    }
    try {
      await api.post("/auth/confirm-email-change", { new_email: newEmail.trim(), otp }, { __silent: true } as any);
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
      showToast(t("personalInfo.invalidPhone"), "error");
      return;
    }
    try {
      const { data } = await api.post("/auth/request-phone-otp", { phone: trimmed }, { __silent: true } as any);
      setStep(2);
      setMsgType("warning");
      const ch = { whatsapp: "WhatsApp", telegram: "Telegram", signal: "Signal", sms: "SMS" }[data?.phone_channel as string] || "SMS";
      setMsg(`Un code OTP a été envoyé via ${ch} au ${trimmed}. Saisissez-le pour valider la modification.`);
    } catch (e: any) {
      showToast(apiError(e), "error");
    }
  };
  const submitPhoneStep2 = async () => {
    if (!otp || otp.length < 4) {
      showToast(t("personalInfo.otpSmsRequired"), "error");
      return;
    }
    try {
      await api.post("/auth/verify-phone-otp", { code: otp }, { __silent: true } as any);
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

      <Input testID="pi-firstname" label={t("personalInfo.firstName")} value={firstName} onChangeText={setFirstName} icon="person-outline" placeholder="Franck" />
      <Input testID="pi-lastname" label="Nom" value={lastName} onChangeText={setLastName} icon="person-outline" placeholder="Titus" />

      {/* Email — non modifiable directement, icône "Modifier" déclenche le flow */}
      <View style={styles.fieldRow}>
        <View style={{ flex: 1 }}>
          <Input testID="pi-email" label="Adresse email" value={email} editable={false} icon="mail-outline" placeholder="vous@exemple.com" />
        </View>
        <TouchableOpacity testID="pi-email-edit" onPress={startEmailChange} style={styles.editIconBtn} activeOpacity={0.7}>
          <Ionicons name="create-outline" size={16} color={colors.primary.base} />
          <TText variant="label" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 4 }}>Modifier</TText>
        </TouchableOpacity>
      </View>

      {/* Téléphone — non modifiable directement, icône "Modifier" déclenche le flow */}
      <View style={styles.fieldRow}>
        <View style={{ flex: 1 }}>
          <Input testID="pi-phone" label={t("personalInfo.phoneNumber")} value={phone} editable={false} icon="call-outline" placeholder="77 123 45 67" />
        </View>
        <TouchableOpacity testID="pi-phone-edit" onPress={startPhoneChange} style={styles.editIconBtn} activeOpacity={0.7}>
          <Ionicons name="create-outline" size={16} color={colors.primary.base} />
          <TText variant="label" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 4 }}>Modifier</TText>
        </TouchableOpacity>
      </View>

      <Input testID="pi-address" label="Adresse postale" value={address} onChangeText={setAddress} icon="location-outline" multiline placeholder="12 rue des Jardins" />

      <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>Pays</TText>
      <TouchableOpacity
        testID="pi-country"
        onPress={() => { setCountrySearch(""); setShowCountry(true); }}
        activeOpacity={0.7}
        style={[styles.picker, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}
      >
        <Ionicons name="flag-outline" size={20} color={colors.neutrals.textSecondary} />
        <TText style={{ marginLeft: 10, flex: 1 }} color={selectedCountry || country ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
          {selectedCountry ? `${selectedCountry.flag || ""} ${selectedCountry.country_name}`.trim() : (country ? countryName(country) : "Sélectionner un pays")}
        </TText>
        <Ionicons name="chevron-down" size={18} color={colors.neutrals.textTertiary} />
      </TouchableOpacity>

      <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6, marginTop: 4 }}>Ville</TText>
      {selectedCountry && !city ? (
        <TText variant="caption" color="#92400E" style={{ marginTop: -4, marginBottom: 6 }}>
          Choisissez votre ville en {selectedCountry.country_name}.
        </TText>
      ) : null}
      {selectedCountry && (selectedCountry.cities?.length ?? 0) > 0 ? (
        <TouchableOpacity
          testID="pi-city"
          onPress={() => { setCitySearch(""); setShowCity(true); }}
          activeOpacity={0.7}
          style={[styles.picker, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}
        >
          <Ionicons name="business-outline" size={20} color={colors.neutrals.textSecondary} />
          <TText style={{ marginLeft: 10, flex: 1 }} color={city ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
            {city || `Ville (${selectedCountry.country_name})`}
          </TText>
          <Ionicons name="chevron-down" size={18} color={colors.neutrals.textTertiary} />
        </TouchableOpacity>
      ) : (
        <Input testID="pi-city" label="" value={city} onChangeText={setCity} icon="business-outline" placeholder={selectedCountry ? `Ville (${selectedCountry.country_name})` : "Ex: Paris"} />
      )}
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
            <Input testID="pi-new-email" label="Nouvelle adresse email" value={newEmail} onChangeText={setNewEmail} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" placeholder="nouvelle@exemple.com" />
            <Button testID="pi-email-step1" title={t("personalInfo.sendCode")} icon="paper-plane-outline" onPress={submitEmailStep1} style={{ marginTop: 12 }} />
          </>
        ) : (
          <>
            <Input testID="pi-otp-email" label="Code OTP" value={otp} onChangeText={setOtp} icon="keypad-outline" keyboardType="number-pad" placeholder="123456" />
            <Button testID="pi-email-step2" title={t("personalInfo.confirmChange")} icon="checkmark" onPress={submitEmailStep2} style={{ marginTop: 12 }} />
          </>
        )}
      </CenteredModal>

      {/* Modal OTP profil — vérification avant enregistrement */}
      <CenteredModal visible={showProfileOtp} onClose={() => setShowProfileOtp(false)}>
        <TText variant="subtitle" weight="extraBold">{t("personalInfo.securityCheck")}</TText>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 4, marginBottom: 14 }}>
          Saisissez le code à 6 chiffres envoyé à votre email et votre téléphone pour confirmer la modification de votre profil.
        </TText>
        <Input testID="pi-otp-profile" label={t("personalInfo.verificationCode")} value={otp} onChangeText={setOtp} icon="keypad-outline" keyboardType="number-pad" maxLength={6} placeholder="123456" />
        <Button testID="pi-otp-confirm" title={t("personalInfo.confirmChange")} icon="shield-checkmark" onPress={confirmSave} loading={busy} style={{ marginTop: 12 }} />
        <TouchableOpacity onPress={save} disabled={busy} style={{ marginTop: 14, alignSelf: "center" }}>
          <TText variant="caption" weight="bold" color={colors.primary.base}>{t("personalInfo.resendCode")}</TText>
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
            <Input testID="pi-new-phone" label={t("personalInfo.newNumber")} value={newPhone} onChangeText={setNewPhone} icon="call-outline" keyboardType="phone-pad" placeholder="77 123 45 67" />
            <Button testID="pi-phone-step1" title={t("personalInfo.sendSmsCode")} icon="paper-plane-outline" onPress={submitPhoneStep1} style={{ marginTop: 12 }} />
          </>
        ) : (
          <>
            <Input testID="pi-otp-phone" label="Code OTP" value={otp} onChangeText={setOtp} icon="keypad-outline" keyboardType="number-pad" placeholder="123456" />
            <Button testID="pi-phone-step2" title={t("personalInfo.confirmChange")} icon="checkmark" onPress={submitPhoneStep2} style={{ marginTop: 12 }} />
          </>
        )}
      </CenteredModal>

      {/* ===== Country picker — liste complète avec noms + drapeaux ===== */}
      <Modal
        visible={showCountry}
        animationType="slide"
        onRequestClose={() => setShowCountry(false)}
        statusBarTranslucent={Platform.OS === "android"}
        presentationStyle={Platform.OS === "ios" ? "fullScreen" : undefined}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "white" }} edges={["top", "bottom", "left", "right"]}>
          {Platform.OS === "android" ? <StatusBar barStyle="dark-content" backgroundColor="white" /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 }}>
            <TouchableOpacity testID="pi-country-close" onPress={() => setShowCountry(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }}>{t("personalInfo.selectCountry")}</TText>
          </View>
          <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 12 }}>
              <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
              <TextInput
                value={countrySearch}
                onChangeText={setCountrySearch}
                placeholder="Rechercher un pays..."
                placeholderTextColor={colors.neutrals.textTertiary}
                style={{ flex: 1, paddingVertical: 12, marginLeft: 8, color: colors.neutrals.textPrimary }}
                autoCorrect={false}
                autoCapitalize="none"
              />
            </View>
          </View>
          <FlatList
            data={filteredCountries}
            style={{ flex: 1 }}
            contentContainerStyle={filteredCountries.length === 0 ? { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 } : { paddingBottom: 24 }}
            keyExtractor={(c) => c.country_code}
            initialNumToRender={20}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={{ alignItems: "center" }}>
                <Ionicons name="search-outline" size={48} color={colors.neutrals.textTertiary} />
                <TText variant="body" weight="bold" align="center" style={{ marginTop: 12 }}>{t("personalInfo.noCountryFound")}</TText>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`pi-country-item-${item.country_code}`}
                onPress={() => {
                  const changed = item.country_code !== country.trim().toUpperCase();
                  setCountry(item.country_code);
                  // Cohérence pays/ville/adresse : la ville et l'adresse
                  // appartiennent au pays précédent, elles ne peuvent pas être
                  // conservées après un changement de pays.
                  if (changed) { setCity(""); setAddress(""); }
                  setShowCountry(false);
                }}
                style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border, flexDirection: "row", alignItems: "center" }}
              >
                <CountryFlag code={item.country_code} size={22} />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <TText weight="bold">{item.country_name}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{ccy(item.currency)}</TText>
                </View>
                {item.country_code === country ? <Ionicons name="checkmark-circle" size={20} color={colors.primary.base} /> : null}
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* ===== City picker — villes du pays sélectionné + saisie libre ===== */}
      <Modal
        visible={showCity}
        animationType="slide"
        onRequestClose={() => setShowCity(false)}
        statusBarTranslucent={Platform.OS === "android"}
        presentationStyle={Platform.OS === "ios" ? "fullScreen" : undefined}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: "white" }} edges={["top", "bottom", "left", "right"]}>
          {Platform.OS === "android" ? <StatusBar barStyle="dark-content" backgroundColor="white" /> : null}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 }}>
            <TouchableOpacity testID="pi-city-close" onPress={() => setShowCity(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }}>Ville — {selectedCountry?.country_name || ""}</TText>
          </View>
          <View style={{ paddingHorizontal: 16, marginBottom: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.neutrals.border, borderRadius: radii.lg, paddingHorizontal: 12 }}>
              <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
              <TextInput
                value={citySearch}
                onChangeText={setCitySearch}
                placeholder={t("personalInfo.searchCity")}
                placeholderTextColor={colors.neutrals.textTertiary}
                style={{ flex: 1, paddingVertical: 12, marginLeft: 8, color: colors.neutrals.textPrimary }}
                autoCorrect={false}
                autoCapitalize="words"
              />
            </View>
          </View>
          <FlatList
            data={filteredCities}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 24 }}
            keyExtractor={(c) => c}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              citySearch.trim() && !filteredCities.some((c) => c.toLowerCase() === citySearch.trim().toLowerCase()) ? (
                <TouchableOpacity
                  onPress={() => { setCity(citySearch.trim()); setShowCity(false); }}
                  style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border, flexDirection: "row", alignItems: "center" }}
                >
                  <Ionicons name="create-outline" size={20} color={colors.primary.base} />
                  <TText weight="bold" color={colors.primary.base} style={{ marginLeft: 12 }}>Utiliser « {citySearch.trim()} »</TText>
                </TouchableOpacity>
              ) : null
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => { setCity(item); setShowCity(false); }}
                style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border, flexDirection: "row", alignItems: "center" }}
              >
                <Ionicons name="location-outline" size={20} color={colors.neutrals.textSecondary} />
                <TText style={{ marginLeft: 12, flex: 1 }}>{item}</TText>
                {item === city ? <Ionicons name="checkmark-circle" size={20} color={colors.primary.base} /> : null}
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  notice: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.primarySoft, padding: spacing.md, borderRadius: radii.lg, marginBottom: spacing.md },
  inline: { padding: spacing.md, borderRadius: radii.lg, marginTop: spacing.md },
  fieldRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  editIconBtn: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 8, borderRadius: radii.full, backgroundColor: c.overlays.primarySoft, marginBottom: 14 },
  picker: { borderWidth: 1, borderRadius: radii.lg, paddingHorizontal: 14, paddingVertical: 14, marginBottom: spacing.md, flexDirection: "row", alignItems: "center" },
});
