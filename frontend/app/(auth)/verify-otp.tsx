import React, { useEffect, useMemo, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, TouchableOpacity, ScrollView, StyleSheet, Platform, Modal, FlatList, TextInput, StatusBar } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { PhoneInput } from "../../src/components/PhoneInput";
import { CountryFlag } from "../../src/components/CountryFlag";
import { usePhoneField } from "../../src/hooks/usePhoneField";
import { detectCountryFromInternational } from "../../src/utils/phone";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { useAuth } from "../../src/store";
import { markFreshLogin } from "../../src/components/AppLockGate";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { useKeyboardPadding } from "../../src/useKeyboardPadding";
import { useKeyboardVisible } from "../../src/useKeyboardVisible";

type Channel = { name: string; label: string; available: boolean };
type Step = "email" | "phone";

const CHANNEL_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  whatsapp: "logo-whatsapp",
  telegram: "paper-plane",
  signal: "chatbubble-ellipses",
  sms: "chatbox",
};

const CHANNEL_COLORS: Record<string, string> = {
  whatsapp: "#25D366",
  telegram: "#229ED9",
  signal: "#3A76F0",
  sms: "#022a6b",
};

const CHANNEL_LABELS: Record<string, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  signal: "Signal",
};

/** Masque le numéro façon maquette : "+237 6xx xxx xxx". */
function maskPhone(phone: string): string {
  const p = (phone || "").trim();
  if (p.length <= 7) return p;
  // Indicatif séparé du numéro national, façon maquette : "+237 6•• ••• •28".
  // Les marchés cibles (Cameroun +237, Côte d'Ivoire +225…) ont des indicatifs
  // à 3 chiffres → slice(0,4) = "+237". Pour les autres pays, le premier
  // chiffre national reste simplement collé à l'indicatif — dégradé acceptable.
  return `${p.slice(0, 4)} ${p[4] || ""}•• ••• •${p.slice(-2)}`;
}

export default function VerifyOtp() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const kbPadding = useKeyboardPadding();
  const kbVisible = useKeyboardVisible();
  const params = useLocalSearchParams<{
    user_id: string; email?: string; phone?: string; phone_channel?: string;
    dev_email_otp?: string; dev_phone_otp?: string; from_banner?: string; from_signup?: string;
    email_sent?: string; phone_sent?: string;
  }>();
  const router = useRouter();
  const refreshMe = useAuth((s) => s.refreshMe);

  const [step, setStep] = useState<Step>("email");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(180);
  const [devOtps, setDevOtps] = useState({ email: params.dev_email_otp as string, phone: params.dev_phone_otp as string });
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channel, setChannel] = useState<string>((params.phone_channel as string) || "sms");
  const [channelBusy, setChannelBusy] = useState(false);
  // Contacts affichés — modifiables en ligne sans quitter la page
  // (endpoint /auth/change-verification-contact).
  const [contactEmail, setContactEmail] = useState((params.email as string) || "");
  const [contactPhone, setContactPhone] = useState((params.phone as string) || "");
  const [editingContact, setEditingContact] = useState(false);
  const [newContactValue, setNewContactValue] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  // Délivrance initiale honnête : si le code n'est PAS parti à l'inscription,
  // on l'affiche au lieu de laisser l'utilisateur attendre un message fantôme.
  const [emailSendFailed, setEmailSendFailed] = useState(params.email_sent === "0");
  const [phoneSendFailed, setPhoneSendFailed] = useState(params.phone_sent === "0");
  // Édition téléphone : même champ qu'à l'inscription — indicatif dérivé du
  // pays, drapeau, formatage AsYouType, validation avant envoi.
  const phoneField = usePhoneField({});
  const [countries, setCountries] = useState<{ country_code: string; country_name: string }[]>([]);
  const [showCountry, setShowCountry] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");

  // On n'affiche que les canaux réellement fonctionnels — l'utilisateur
  // choisit où recevoir son code parmi eux. Quand le serveur activera
  // WhatsApp/Telegram/Signal, ils apparaîtront automatiquement.
  useEffect(() => {
    api.get("/auth/otp-channels")
      .then((r) => setChannels((r.data?.channels || []).filter((c: Channel) => c.available)))
      .catch(() => setChannels([{ name: "sms", label: "SMS", available: true }]));
  }, []);

  useEffect(() => {
    if (seconds <= 0) return;
    const iv = setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(iv);
  }, [seconds]);

  const changeStep = (s: Step) => {
    setStep(s);
    setCode("");
    setErr(null);
    setSeconds(180);
  };

  // === Étape 1 : code email ===
  const submitEmail = async () => {
    setErr(null);
    setLoading(true);
    try {
      await api.post("/auth/verify-email-otp", { code: code.trim() }, { timeout: 45000, __silent: true } as any);
      await refreshMe().catch(() => {});
      changeStep("phone");
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  // === Étape 2 : code téléphone ===
  const submitPhone = async () => {
    setErr(null);
    setLoading(true);
    try {
      await api.post("/auth/verify-phone-otp", { code: code.trim() }, { timeout: 45000, __silent: true } as any);
      markFreshLogin();
      await refreshMe().catch(() => {});
      if (params.from_banner === "1") {
        router.replace("/(tabs)" as any);
      } else {
        router.replace("/(auth)/create-pin" as any);
      }
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  // Renforts par canal — les endpoints séparés ne régénèrent qu'UN code.
  const resendEmail = async () => {
    try {
      const { data } = await api.post("/auth/resend-email-otp", {}, { timeout: 45000, __silent: true } as any);
      if (data.dev_email_otp) setDevOtps((d) => ({ ...d, email: data.dev_email_otp }));
      setSeconds(180);
      setErr(null);
      setEmailSendFailed(false);
      showToast(t("auth2.otpSentEmail") || "Code envoyé à votre adresse email", "success");
    } catch (e: any) {
      setErr(apiError(e));
    }
  };

  const resendPhone = async (ch?: string): Promise<boolean> => {
    try {
      const body = ch ? { channel: ch } : {};
      const { data } = await api.post("/auth/resend-phone-otp", body, { timeout: 45000, __silent: true } as any);
      const used = data.phone_channel || ch || channel;
      if (data.phone_channel) setChannel(data.phone_channel);
      if (data.dev_phone_otp) setDevOtps((d) => ({ ...d, phone: data.dev_phone_otp }));
      setSeconds(180);
      setErr(null);
      setPhoneSendFailed(false);
      // Toast honnête : le canal affiché est celui réellement utilisé par le
      // serveur (data.phone_channel), pas forcément celui demandé — en cas de
      // repli automatique WhatsApp → SMS, l'utilisateur sait où chercher.
      const lbl = CHANNEL_LABELS[used] || used;
      showToast(t("auth2.otpSentVia", { channel: lbl }) || t("tpl.codeSentVia", { ch: lbl }), "success");
      return true;
    } catch (e: any) {
      setErr(apiError(e));
      return false;
    }
  };

  // Choix du canal → renvoie immédiatement le code via ce canal.
  // En cas d'échec, on revient au canal réellement utilisé (honnêteté UI).
  const pickChannel = async (name: string) => {
    if (name === channel || channelBusy) return;
    setChannelBusy(true);
    const prev = channel;
    setChannel(name);
    const ok = await resendPhone(name);
    if (!ok) setChannel(prev);
    setChannelBusy(false);
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  const isEmail = step === "email";
  const email = contactEmail;
  const phone = contactPhone;
  const channelLabel = channels.find((c) => c.name === channel)?.label || CHANNEL_LABELS[channel] || channel;

  // Modification du contact en ligne — sans quitter la page ni perdre le flux.
  // L'endpoint change le contact, envoie un nouveau code sur la NOUVELLE
  // coordonnée et garde l'ancienne active si la délivrance échoue.
  const openEditContact = () => {
    setNewContactValue("");
    setErr(null);
    setEditingContact(true);
    if (!isEmail) {
      // Pré-sélectionne le pays détecté depuis le numéro actuel — le plus
      // souvent l'utilisateur corrige juste le numéro national, pas le pays.
      phoneField.reset();
      const detected = detectCountryFromInternational(contactPhone);
      if (detected) phoneField.setCountryIso(detected);
      if (countries.length === 0) {
        api.get("/corridors")
          .then((r) => setCountries(Array.isArray(r.data) ? r.data : (r.data?.corridors || [])))
          .catch(() => {});
      }
    }
  };

  const submitContactChange = async () => {
    let value = newContactValue.trim();
    if (!isEmail) {
      // Validation format AVANT l'appel serveur : indicatif + numéro national
      // normalisé E.164 — l'utilisateur voit l'erreur sous le champ, aucun
      // aller-retour serveur pour un numéro mal formé.
      if (!phoneField.validateNow() || !phoneField.e164) return;
      value = phoneField.e164;
    }
    if (!value || editBusy) return;
    setEditBusy(true);
    setErr(null);
    try {
      await api.post(
        "/auth/change-verification-contact",
        { contact_type: isEmail ? "email" : "phone", value },
        { timeout: 45000, __silent: true } as any,
      );
      if (isEmail) setContactEmail(value.toLowerCase());
      else setContactPhone(value);
      setEditingContact(false);
      setNewContactValue("");
      setCode("");
      setSeconds(180);
      showToast(
        isEmail
          ? t("auth2.contactChangedEmail") || "Adresse email modifiée — nouveau code envoyé"
          : t("auth2.contactChangedPhone") || "Numéro modifié — nouveau code envoyé",
        "success",
      );
      await refreshMe().catch(() => {});
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#022a6b" }}>
      <LinearGradient colors={["#022a6b", "#052080", "#022a6b"]} style={styles.header}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.headerTop}>
            <TouchableOpacity testID="verify-back" onPress={() => (isEmail ? goBack(router, "/welcome") : changeStep("email"))} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
          </View>
          <View style={styles.headerBody}>
            <View style={styles.iconChip}>
              <Ionicons name={isEmail ? "mail" : "phone-portrait"} size={34} color="white" />
            </View>
            <TText variant="title" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.md }}>
              {isEmail ? "Vérification de votre\nadresse email" : "Vérification de votre\nnuméro de téléphone"}
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <View style={{ flex: 1 }}>
        <ScrollView
          style={styles.card}
          contentContainerStyle={[styles.cardInner, { flexGrow: 1, paddingBottom: kbPadding + spacing.xxxl, justifyContent: kbVisible ? "flex-end" : "flex-start" }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <TText variant="body" color={colors.neutrals.textSecondary} align="center">
            {(isEmail ? emailSendFailed : phoneSendFailed)
              ? (isEmail ? "Le code n'a pas pu être envoyé à\nl'adresse suivante : " : "Le code n'a pas pu être envoyé au\nnuméro suivant : ")
              : (isEmail ? "Nous avons envoyé un code de vérification à\nl'adresse mail suivante : " : "Nous avons envoyé un code de vérification au\nnuméro suivant : ")}
            <TText variant="body" weight="bold" color={colors.neutrals.textPrimary}>
              {isEmail ? email : maskPhone(phone)}
            </TText>
          </TText>

          {(isEmail ? emailSendFailed : phoneSendFailed) ? (
            <View style={{
              flexDirection: "row", alignItems: "center", alignSelf: "center",
              backgroundColor: "#FEF3C7", borderColor: "#F59E0B", borderWidth: 1,
              borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginTop: spacing.md,
            }}>
              <Ionicons name="warning-outline" size={18} color="#B45309" />
              <TText variant="caption" color="#92400E" style={{ marginLeft: 8, flexShrink: 1 }}>
                {isEmail
                  ? "L'envoi du code a échoué. Touchez « Renvoyer le code » ou modifiez votre adresse email."
                  : "L'envoi du code a échoué. Touchez « Renvoyer le code » ou choisissez un autre canal."}
              </TText>
            </View>
          ) : null}

          <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.md }}>
            {isEmail ? "Ce n'est pas votre email ? " : "Ce n'est pas votre numéro ? "}
            <TText
              testID={isEmail ? "verify-edit-email" : "verify-edit-phone"}
              variant="caption"
              weight="bold"
              color={colors.primary.base}
              style={{ textDecorationLine: "underline" }}
              onPress={editingContact ? () => setEditingContact(false) : openEditContact}
            >
              {isEmail ? "Modifier votre adresse email" : "Modifier"}
            </TText>
          </TText>

          {editingContact ? (
            <View style={{ marginTop: spacing.md }}>
              {isEmail ? (
                <Input
                  testID="verify-edit-contact-input"
                  label="Nouvelle adresse email"
                  labelColor="#000000"
                  value={newContactValue}
                  onChangeText={setNewContactValue}
                  icon="mail-outline"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="vous@exemple.com"
                  placeholderTextColor="#6B7280"
                  boxStyle={{ backgroundColor: "#FFFFFF", borderColor: "#D1D5DB" }}
                  style={{ color: "#0F172A" }}
                />
              ) : (
                <PhoneInput
                  field={phoneField}
                  label={t("auth3.newPhoneLabel")}
                  testID="verify-edit-contact-input"
                  onDialPress={() => setShowCountry(true)}
                />
              )}
              <View style={{ flexDirection: "row", justifyContent: "center", gap: 10, marginTop: spacing.sm }}>
                <Button
                  testID="verify-edit-contact-cancel"
                  title={t("common.cancel") || "Annuler"}
                  onPress={() => setEditingContact(false)}
                  fullWidth={false}
                  style={{ backgroundColor: "#94A3B8", minWidth: "30%", flexShrink: 1, paddingHorizontal: 12 }}
                />
                <Button
                  testID="verify-edit-contact-submit"
                  title={t("common.confirm") || "Confirmer"}
                  onPress={submitContactChange}
                  loading={editBusy}
                  icon="checkmark"
                  fullWidth={false}
                  disabled={isEmail ? !newContactValue.trim() : !phoneField.valid}
                  style={{ backgroundColor: "#10B981", minWidth: "30%", flexShrink: 1, paddingHorizontal: 12 }}
                />
              </View>
            </View>
          ) : null}

          {!isEmail && channels.length > 0 ? (
            <View style={{ marginTop: spacing.lg }}>
              <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} align="center">
                Recevoir le code via :
              </TText>
              <View style={styles.channelRow}>
                {channels.map((c) => {
                  const active = c.name === channel;
                  const off = !c.available;
                  const iconColor = off ? colors.neutrals.textTertiary : (CHANNEL_COLORS[c.name] || colors.primary.base);
                  return (
                    <TouchableOpacity
                      key={c.name}
                      testID={`verify-channel-${c.name}`}
                      onPress={() => !off && pickChannel(c.name)}
                      disabled={channelBusy || off}
                      style={[styles.channelChip, {
                        borderColor: active ? "#10B981" : colors.neutrals.border,
                        backgroundColor: active ? "#ECFDF5" : "#FFFFFF",
                        opacity: off ? 0.45 : 1,
                      }]}
                    >
                      <Ionicons name={CHANNEL_ICONS[c.name] || "chatbox"} size={18} color={iconColor} />
                      <TText variant="caption" weight={active ? "bold" : "semiBold"} color={active ? "#10B981" : colors.neutrals.textSecondary} style={{ marginLeft: 6 }}>
                        {c.label}
                      </TText>
                      {active ? <Ionicons name="checkmark-circle" size={14} color="#10B981" style={{ marginLeft: 4 }} /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
              {!phoneSendFailed ? (
                <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 6 }}>
                  Code envoyé via {channelLabel}
                </TText>
              ) : null}
            </View>
          ) : null}

          {devOtps.email && isEmail ? (
            <View style={{ backgroundColor: colors.overlays.pendingSoft, padding: spacing.sm, borderRadius: 12, marginTop: spacing.md }}>
              <TText variant="caption" weight="bold" color={colors.status.pending}>DEV — code email mocké : {devOtps.email}</TText>
            </View>
          ) : null}
          {devOtps.phone && !isEmail ? (
            <View style={{ backgroundColor: colors.overlays.pendingSoft, padding: spacing.sm, borderRadius: 12, marginTop: spacing.md }}>
              <TText variant="caption" weight="bold" color={colors.status.pending}>DEV — code téléphone mocké : {devOtps.phone}</TText>
            </View>
          ) : null}

          <View style={{ marginTop: spacing.xl }}>
            <Input
              testID={isEmail ? "verify-email-code" : "verify-phone-code"}
              label={t("auth3.otpLabel")}
              labelColor="#000000"
              value={code}
              onChangeText={(v: string) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              icon="keypad-outline"
              keyboardType="number-pad"
              placeholder={t("auth3.enterCodePh")}
              placeholderTextColor="#6B7280"
              boxStyle={{ backgroundColor: "#FFFFFF", borderColor: "#D1D5DB" }}
              style={{ color: "#0F172A", letterSpacing: 4, fontWeight: "700" }}
            />
          </View>

          {err ? <TText variant="caption" color={colors.status.error} align="center" style={{ marginBottom: spacing.sm }}>{err}</TText> : null}

          <Button
            testID={isEmail ? "verify-submit-email" : "verify-submit-phone"}
            title={t("auth2.verifyCode") || t("tpl.verify")}
            onPress={isEmail ? submitEmail : submitPhone}
            loading={loading}
            icon="checkmark"
            fullWidth={false}
            disabled={code.length < 6}
            style={{ backgroundColor: "#10B981", alignSelf: "center", minWidth: "55%" }}
          />

          <TouchableOpacity
            testID={isEmail ? "verify-resend-email" : "verify-resend-phone"}
            onPress={isEmail ? resendEmail : () => resendPhone()}
            disabled={seconds > 0}
            style={{ alignSelf: "center", marginTop: spacing.xl }}
          >
            <TText variant="caption" weight="semiBold" color={seconds > 0 ? colors.neutrals.textTertiary : colors.primary.base}>
              {seconds > 0 ? t("tpl.resendIn", { time: `${mm}:${ss}` }) : t("tpl.resendCode")}
            </TText>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Sélecteur de pays pour l'édition du numéro — même liste qu'à
          l'inscription (/corridors), recherche incluse. */}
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
            <TouchableOpacity testID="verify-country-close" onPress={() => setShowCountry(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} />
            </TouchableOpacity>
            <TText weight="extraBold" style={{ marginLeft: 8 }}>{t("home.selectCountry")}</TText>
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
            data={countries.filter((c) => {
              const q = countrySearch.trim().toLowerCase();
              return !q || c.country_name?.toLowerCase().includes(q) || c.country_code?.toLowerCase().includes(q);
            })}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: 24 }}
            keyExtractor={(c) => c.country_code}
            initialNumToRender={20}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={`verify-country-${item.country_code}`}
                onPress={() => {
                  phoneField.setCountryIso(item.country_code);
                  setShowCountry(false);
                  setCountrySearch("");
                }}
                style={{ flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 20 }}
              >
                <CountryFlag code={item.country_code} size={22} />
                <TText weight="semiBold" style={{ marginLeft: 12, flex: 1 }}>{item.country_name}</TText>
                {phoneField.countryIso === item.country_code ? (
                  <Ionicons name="checkmark-circle" size={20} color="#10B981" />
                ) : null}
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingBottom: 44 },
  headerTop: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 6 },
  backBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center", justifyContent: "center",
  },
  headerBody: { alignItems: "center", paddingBottom: 8, paddingHorizontal: 24 },
  iconChip: {
    width: 74, height: 74, borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
    alignItems: "center", justifyContent: "center",
  },
  card: {
    flex: 1, backgroundColor: "#F8FAFC",
    borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -24,
  },
  cardInner: { padding: 24, paddingTop: 30 },
  channelRow: { flexDirection: "row", justifyContent: "center", gap: 10, marginTop: 8, flexWrap: "wrap" },
  channelChip: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 9,
    borderRadius: radii.full, borderWidth: 1.5,
  },
});
