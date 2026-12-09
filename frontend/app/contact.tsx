import React, { useState, useEffect } from "react";
import { showToast } from "../src/toastBus";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, Linking, TextInput as NativeTextInput, Platform, KeyboardAvoidingView, TouchableWithoutFeedback, Keyboard } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { Input } from "../src/components/Input";
import { api, apiError } from "../src/api";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
// Nous contacter v4.0 — "41 Nous contacter" : grille 4 canaux + formulaire contact
// Coordonnées dynamiques : configurées dans le dashboard admin (platform_settings),
// jamais en dur — GET /support/info les fournit.
const FALLBACK = { phone: "+237687087960", email: "support@sendbid.app", whatsapp: "237687087960" };

export default function Contact() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [support, setSupport] = useState(FALLBACK);

  useEffect(() => {
    api.get("/support/info").then((r) => {
      const d = r.data || {};
      setSupport({ phone: d.phone || FALLBACK.phone, email: d.email || FALLBACK.email, whatsapp: d.whatsapp || FALLBACK.whatsapp });
    }).catch(() => {});
  }, []);

  const CHANNELS = [
    { key: "chat", label: "Chat en direct", sub: "En ligne", color: "#10B981", icon: "chatbubbles" as const, action: "chat" },
    { key: "phone", label: "Téléphone", sub: "24/7", color: "#3B82F6", icon: "call" as const, action: `tel:${support.phone}` },
    { key: "email", label: "Email", sub: "< 24h", color: "#8B5CF6", icon: "mail" as const, action: `mailto:${support.email}` },
    { key: "wa", label: "WhatsApp", sub: "< 1h", color: "#25D366", icon: "logo-whatsapp" as const, action: `https://wa.me/${support.whatsapp}` },
  ];

  const tap = (c: any) => {
    if (c.action === "chat") {
      router.push("/support-chat" as any);
    } else {
      Linking.openURL(c.action);
    }
  };

  // VRAI envoi : POST /support/contact crée un ticket côté serveur +
  // notification in-app. Jamais de faux succès — en cas d'erreur, le
  // message réel du backend est affiché.
  const send = async () => {
    if (!subject.trim() || !message.trim()) return;
    setBusy(true);
    try {
      await api.post("/support/contact", { subject: subject.trim(), message: message.trim() });
      showToast("Message envoyé — Nous vous répondrons sous 24h par email.", "success");
      setSubject(""); setMessage("");
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#022a6b" }}>
      <LinearGradient colors={["#022a6b", "#022a6b"]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">Nous contacter</TText>
            <View style={{ width: 36 }} />
          </View>
          <TText variant="title" weight="extraBold" color="white" align="center" style={{ marginTop: spacing.md }}>
            Notre équipe est là
          </TText>
          <TText variant="caption" color="rgba(255,255,255,0.8)" align="center">
            24h/24 · 7j/7 · français, anglais, wolof
          </TText>
        </SafeAreaView>
      </LinearGradient>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={"padding"}
        keyboardVerticalOffset={0}
      >
        <TouchableWithoutFeedback onPress={Platform.OS !== "web" ? Keyboard.dismiss : undefined} accessible={false}>
          <ScrollView style={styles.card} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}>
        <View style={styles.grid}>
          {CHANNELS.map((c) => (
            <TouchableOpacity key={c.key} testID={`ch-${c.key}`} onPress={() => tap(c)} style={[styles.chanCard, { borderColor: c.color }]}>
              <View style={[styles.chanIcon, { backgroundColor: c.color }]}>
                <Ionicons name={c.icon} size={22} color="white" />
              </View>
              <TText variant="body" weight="extraBold" style={{ marginTop: 8 }}>{c.label}</TText>
              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
                <View style={[styles.onlineDot, { backgroundColor: c.color }]} />
                <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginLeft: 4 }}>{c.sub}</TText>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={styles.secTitle}>
          FORMULAIRE DE CONTACT
        </TText>
        <View style={styles.formBox}>
          <Input label="Sujet" value={subject} onChangeText={setSubject} placeholder="Résumez votre demande" icon="pricetag-outline" />
          <TText variant="label" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginTop: 8, marginBottom: 6 }}>Message</TText>
          <View style={styles.textareaWrap}>
            <Ionicons name="chatbox-outline" size={18} color={colors.neutrals.textTertiary} style={{ marginTop: 4 }} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TextInputArea value={message} onChangeText={setMessage} />
            </View>
          </View>
          <Button testID="contact-send" title="Envoyer le message" icon="paper-plane" loading={busy} disabled={!subject.trim() || !message.trim()} onPress={send} style={{ marginTop: spacing.md, backgroundColor: "#10B981" }} />
        </View>
      </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </View>
  );
}

function TextInputArea({ value, onChangeText }: { value: string; onChangeText: (t: string) => void }) {
  return (
    <NativeTextInput
      value={value}
      onChangeText={onChangeText}
      multiline
      numberOfLines={5}
      placeholder="Votre message détaillé…"
      placeholderTextColor={colors.neutrals.textTertiary}
      style={{ color: colors.neutrals.textPrimary, minHeight: 100, textAlignVertical: "top", fontSize: 14, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) } as any}
    />
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  card: { flex: 1, backgroundColor: colors.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: 100 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  chanCard: { flex: 1, minWidth: "45%", backgroundColor: colors.neutrals.surface, borderWidth: 2, borderRadius: radii.xl, padding: spacing.md, alignItems: "center" },
  chanIcon: { width: 48, height: 48, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  onlineDot: { width: 6, height: 6, borderRadius: 3 },
  secTitle: { letterSpacing: 1, marginTop: spacing.lg, marginBottom: 8, marginLeft: 4 },
  formBox: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md },
  textareaWrap: { flexDirection: "row", alignItems: "flex-start", backgroundColor: colors.neutrals.background, borderRadius: radii.lg, padding: 10, borderWidth: 1, borderColor: colors.neutrals.border, minHeight: 110 },
})));
