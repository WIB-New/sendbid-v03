import React, { useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, TouchableOpacity, ScrollView, StyleSheet, Platform, KeyboardAvoidingView } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { useAuth } from "../../src/store";
import { markFreshLogin } from "../../src/components/AppLockGate";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";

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
  const params = useLocalSearchParams<{
    user_id: string; email?: string; phone?: string; phone_channel?: string;
    dev_email_otp?: string; dev_phone_otp?: string; from_banner?: string; from_signup?: string;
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
      // Toast honnête : le canal affiché est celui réellement utilisé par le
      // serveur (data.phone_channel), pas forcément celui demandé — en cas de
      // repli automatique WhatsApp → SMS, l'utilisateur sait où chercher.
      const lbl = CHANNEL_LABELS[used] || used;
      showToast(t("auth2.otpSentVia", { channel: lbl }) || `Code envoyé via ${lbl}`, "success");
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
  };

  const submitContactChange = async () => {
    const value = newContactValue.trim();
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

      <KeyboardAvoidingView behavior={"padding"} style={{ flex: 1 }}>
        <ScrollView
          style={styles.card}
          contentContainerStyle={styles.cardInner}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <TText variant="body" color={colors.neutrals.textSecondary} align="center">
            {isEmail ? "Nous avons envoyé un code de vérification à\nl'adresse mail suivante : " : "Nous avons envoyé un code de vérification au\nnuméro suivant : "}
            <TText variant="body" weight="bold" color={colors.neutrals.textPrimary}>
              {isEmail ? email : maskPhone(phone)}
            </TText>
          </TText>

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
              <Input
                testID="verify-edit-contact-input"
                label={isEmail ? "Nouvelle adresse email" : "Nouveau numéro de téléphone"}
                labelColor="#000000"
                value={newContactValue}
                onChangeText={setNewContactValue}
                icon={isEmail ? "mail-outline" : "call-outline"}
                keyboardType={isEmail ? "email-address" : "phone-pad"}
                autoCapitalize="none"
                placeholder={isEmail ? "vous@exemple.com" : "+237 6 12 34 56 78"}
                placeholderTextColor="#6B7280"
                boxStyle={{ backgroundColor: "#FFFFFF", borderColor: "#D1D5DB" }}
                style={{ color: "#0F172A" }}
              />
              <View style={{ flexDirection: "row", justifyContent: "center", gap: 10, marginTop: spacing.sm }}>
                <Button
                  testID="verify-edit-contact-cancel"
                  title={t("common.cancel") || "Annuler"}
                  onPress={() => setEditingContact(false)}
                  fullWidth={false}
                  style={{ backgroundColor: "#94A3B8", minWidth: "30%" }}
                />
                <Button
                  testID="verify-edit-contact-submit"
                  title={t("common.confirm") || "Confirmer"}
                  onPress={submitContactChange}
                  loading={editBusy}
                  icon="checkmark"
                  fullWidth={false}
                  disabled={!newContactValue.trim()}
                  style={{ backgroundColor: "#10B981", minWidth: "30%" }}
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
              <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 6 }}>
                Code envoyé via {channelLabel}
              </TText>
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
              label="Code de vérification"
              labelColor="#000000"
              value={code}
              onChangeText={(v: string) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              icon="keypad-outline"
              keyboardType="number-pad"
              placeholder="Entrer le code"
              placeholderTextColor="#6B7280"
              boxStyle={{ backgroundColor: "#FFFFFF", borderColor: "#D1D5DB" }}
              style={{ color: "#0F172A", letterSpacing: 4, fontWeight: "700" }}
            />
          </View>

          {err ? <TText variant="caption" color={colors.status.error} align="center" style={{ marginBottom: spacing.sm }}>{err}</TText> : null}

          <Button
            testID={isEmail ? "verify-submit-email" : "verify-submit-phone"}
            title={t("auth2.verifyCode") || "Vérifier"}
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
              {seconds > 0 ? `Renvoyer le code dans ${mm}:${ss}` : "Renvoyer le code"}
            </TText>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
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
