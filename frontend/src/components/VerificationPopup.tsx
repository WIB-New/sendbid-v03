/**
 * VerificationPopup — popup post-1ère-connexion pour vérifier email + téléphone.
 * Spec v7 : 7 sections (email field + verify btn, code OTP email + 60s + resend,
 * confirm/error email, phone field + verify btn, code OTP SMS + 60s + resend,
 * confirm/error phone, message félicitations + bouton Fermer).
 *
 * - Reste monté tant que la procédure n'est pas achevée (ou interrompue via X).
 * - Bouton X = demande de confirmation avant fermeture.
 */
import Constants from "expo-constants";
import React, { useEffect, useRef, useState } from "react";
import { View, StyleSheet, TouchableOpacity, Modal, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { TText } from "./TText";
import { Input } from "./Input";
import { Button } from "./Button";
import { api, apiError } from "../api";
import { useAuth } from "../store";
import { colors, spacing, radii } from "../theme";
import { useThemedColors } from "../themeContext";

// v18 — Couleur primaire dynamique selon le variant APK (Paybid=marron, SendBid=navy).
const APP_VARIANT = Constants.expoConfig?.extra?.appVariant;
const APP_PRIMARY_NAVY = APP_VARIANT === "paybid" ? "#54280f" : "#022a6b";
const APP_PRIMARY_DARK = APP_VARIANT === "paybid" ? "#3D1C0A" : "#011645";


type Props = { visible: boolean; onClose: (completed: boolean) => void };

const RESEND_COOLDOWN = 60; // secondes

// Instance UNIQUE : cette popup est montée à la fois par VerificationReminder
// (racine) et FirstLoginVerificationGuard (tabs), toutes deux pilotées par le
// même store. Sur web, deux Modals empilées font que le FocusTrap de celle du
// dessous arrache le focus des champs de celle du dessus → inputs insaisissables.
const VP_MOUNTED = { taken: false };

export default function VerificationPopup({ visible, onClose }: Props) {
  const [isPrimary] = useState(() => {
    if (VP_MOUNTED.taken) return false;
    VP_MOUNTED.taken = true;
    return true;
  });
  useEffect(() => {
    return () => {
      if (isPrimary) VP_MOUNTED.taken = false;
    };
  }, [isPrimary]);

  const themed = useThemedColors();
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);

  // ===== Sécurité d'usage =====
  // Pour éviter un blocage si user undefined / déjà tout vérifié, on garde un guard.
  const emailVerified = !!user?.email_verified;
  const phoneVerified = !!user?.phone_verified;

  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [emailMsg, setEmailMsg] = useState<{ type: "ok" | "err" | null; text: string }>({ type: null, text: "" });
  const [phoneMsg, setPhoneMsg] = useState<{ type: "ok" | "err" | null; text: string }>({ type: null, text: "" });
  const [editingContact, setEditingContact] = useState<"email" | "phone" | null>(null);
  const [contactValue, setContactValue] = useState("");
  const [contactLoading, setContactLoading] = useState(false);

  const [emailLoadingSend, setEmailLoadingSend] = useState(false);
  const [emailLoadingVerify, setEmailLoadingVerify] = useState(false);
  const [phoneLoadingSend, setPhoneLoadingSend] = useState(false);
  const [phoneLoadingVerify, setPhoneLoadingVerify] = useState(false);

  // Canaux OTP téléphone (PhoneVerify + SMS) — récupérés du serveur
  const [otpChannels, setOtpChannels] = useState<{ name: string; label: string; available: boolean }[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || phoneVerified) return;
    (async () => {
      try {
        const { data } = await api.get("/auth/otp-channels");
        const list = (data?.channels || []) as { name: string; label: string; available: boolean }[];
        setOtpChannels(list);
        if (!selectedChannel || !list.find((c) => c.name === selectedChannel && c.available)) {
          setSelectedChannel(list.find((c) => c.available)?.name || null);
        }
      } catch {
        setOtpChannels([]); // silencieux — l'envoi gèrera l'erreur
      }
    })();
  }, [visible, phoneVerified]);

  // Compteurs 60s par canal (0 = pas en cours OU expiré → permet renvoi)
  const [emailLeft, setEmailLeft] = useState(0);
  const [phoneLeft, setPhoneLeft] = useState(0);
  const emailIntervalRef = useRef<any>(null);
  const phoneIntervalRef = useRef<any>(null);

  useEffect(() => {
    return () => {
      if (emailIntervalRef.current) clearInterval(emailIntervalRef.current);
      if (phoneIntervalRef.current) clearInterval(phoneIntervalRef.current);
    };
  }, []);

  const startCountdown = (which: "email" | "phone") => {
    if (which === "email") {
      setEmailLeft(RESEND_COOLDOWN);
      if (emailIntervalRef.current) clearInterval(emailIntervalRef.current);
      emailIntervalRef.current = setInterval(() => {
        setEmailLeft((v) => (v <= 1 ? (clearInterval(emailIntervalRef.current), 0) : v - 1));
      }, 1000);
    } else {
      setPhoneLeft(RESEND_COOLDOWN);
      if (phoneIntervalRef.current) clearInterval(phoneIntervalRef.current);
      phoneIntervalRef.current = setInterval(() => {
        setPhoneLeft((v) => (v <= 1 ? (clearInterval(phoneIntervalRef.current), 0) : v - 1));
      }, 1000);
    }
  };

  // === EMAIL ===
  const sendEmailCode = async () => {
    setEmailLoadingSend(true);
    setEmailMsg({ type: null, text: "" });
    try {
      const { data } = await api.post("/auth/resend-email-otp");
      startCountdown("email");
      const devCode = (data as any)?.dev_email_otp;
      setEmailMsg({
        type: "ok",
        text: devCode
          ? `Code envoyé à ${user?.email}. (DEV : ${devCode})`
          : `Code envoyé à ${user?.email}. Vérifiez votre boîte de réception.`,
      });
    } catch (e: any) {
      setEmailMsg({ type: "err", text: apiError(e) });
    } finally {
      setEmailLoadingSend(false);
    }
  };

  const verifyEmailCode = async () => {
    if (!emailOtp || emailOtp.length < 4) {
      setEmailMsg({ type: "err", text: "Saisissez le code reçu par email." });
      return;
    }
    setEmailLoadingVerify(true);
    setEmailMsg({ type: null, text: "" });
    try {
      await api.post("/auth/verify-email-otp", { code: emailOtp });
      await refreshMe();
      setEmailMsg({ type: "ok", text: "✓ Email vérifié avec succès." });
      if (emailIntervalRef.current) clearInterval(emailIntervalRef.current);
      setEmailLeft(0);
    } catch (e: any) {
      setEmailMsg({ type: "err", text: apiError(e) });
    } finally {
      setEmailLoadingVerify(false);
    }
  };

  // === PHONE ===
  const channelLabel = (name: string | null | undefined) =>
    otpChannels.find((c) => c.name === name)?.label || (name === "sms" ? "SMS" : name || "SMS");

  const sendPhoneCode = async (channel?: string) => {
    const ch = channel || selectedChannel;
    setPhoneLoadingSend(true);
    setPhoneMsg({ type: null, text: "" });
    try {
      const { data } = await api.post("/auth/resend-phone-otp", ch ? { channel: ch } : {});
      startCountdown("phone");
      const used = (data as any)?.phone_channel;
      const devCode = (data as any)?.dev_phone_otp;
      setPhoneMsg({
        type: "ok",
        text: devCode
          ? `Code envoyé via ${channelLabel(used)} au ${user?.phone}. (DEV : ${devCode})`
          : `Code envoyé via ${channelLabel(used)} au ${user?.phone}.`,
      });
    } catch (e: any) {
      // Canal indisponible → le message invite à choisir un autre canal ci-dessous
      setPhoneMsg({ type: "err", text: apiError(e) });
    } finally {
      setPhoneLoadingSend(false);
    }
  };

  const verifyPhoneCode = async () => {
    if (!phoneOtp || phoneOtp.length < 4) {
      setPhoneMsg({ type: "err", text: "Saisissez le code reçu par SMS." });
      return;
    }
    setPhoneLoadingVerify(true);
    setPhoneMsg({ type: null, text: "" });
    try {
      await api.post("/auth/verify-phone-otp", { code: phoneOtp });
      await refreshMe();
      setPhoneMsg({ type: "ok", text: "✓ Numéro de téléphone vérifié avec succès." });
      if (phoneIntervalRef.current) clearInterval(phoneIntervalRef.current);
      setPhoneLeft(0);
    } catch (e: any) {
      setPhoneMsg({ type: "err", text: apiError(e) });
    } finally {
      setPhoneLoadingVerify(false);
    }
  };

  const openContactEditor = (contactType: "email" | "phone") => {
    setEditingContact(contactType);
    setContactValue(contactType === "email" ? user?.email || "" : user?.phone || "");
  };

  const saveContact = async () => {
    if (!editingContact || !contactValue.trim()) return;
    setContactLoading(true);
    const setMessage = editingContact === "email" ? setEmailMsg : setPhoneMsg;
    try {
      const { data } = await api.post("/auth/change-verification-contact", {
        contact_type: editingContact,
        value: contactValue.trim(),
      });
      await refreshMe();
      if (editingContact === "email") {
        setEmailOtp("");
        startCountdown("email");
      } else {
        setPhoneOtp("");
        startCountdown("phone");
      }
      setMessage({
        type: "ok",
        text: data?.dev_otp
          ? `Coordonnée modifiée. Code envoyé. (DEV : ${data.dev_otp})`
          : "Coordonnée modifiée. Un nouveau code de vérification a été envoyé.",
      });
      setEditingContact(null);
      setContactValue("");
    } catch (e: any) {
      setMessage({ type: "err", text: apiError(e) });
    } finally {
      setContactLoading(false);
    }
  };

  // Instance dupliquée → ne rien rendre (la première montée gère l'affichage)
  if (!isPrimary) return null;

  const bothDone = emailVerified && phoneVerified;

  // Fermeture directe : la popup est ignorable (spec UX — aucun blocage).
  // OnClose(completed) indique au parent si la vérif est terminée.
  const handleClose = (completed: boolean) => onClose(completed);

  return (
    <>
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => handleClose(bothDone)}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: themed.neutrals.surface }]}>
          {/* === Header avec gradient bleu === */}
          <LinearGradient colors={[APP_PRIMARY_NAVY, "#3B82F6"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.headerGradient}>
            <View style={styles.headerInner}>
              <View style={styles.headerIconCircle}>
                <Ionicons name="shield-checkmark" size={22} color="white" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="subtitle" weight="extraBold" color="white">Vérification de votre compte</TText>
                <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
                  Sécurisez votre accès en quelques secondes
                </TText>
              </View>
              <TouchableOpacity testID="vp-close" onPress={() => handleClose(bothDone)} style={styles.closeBtn} accessibilityLabel="Fermer la fenêtre">
                <Ionicons name="close" size={20} color="white" />
              </TouchableOpacity>
            </View>
          </LinearGradient>

          <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled">
            {/* ========================= SECTION EMAIL ========================= */}
            {emailVerified ? (
              // Carte condensée verte si email déjà vérifié
              <View style={styles.verifiedCard}>
                <View style={styles.verifiedIcon}>
                  <Ionicons name="checkmark-circle" size={22} color="white" />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="caption" weight="extraBold" color="#065F46">Email vérifié</TText>
                  <TText variant="label" color="#047857" numberOfLines={1}>{user?.email || "—"}</TText>
                </View>
                <TouchableOpacity onPress={() => openContactEditor("email")} style={styles.editContactBtn} accessibilityLabel="Modifier l'adresse email">
                  <Ionicons name="pencil" size={16} color="#047857" />
                  <TText variant="label" weight="extraBold" color="#047857" style={{ marginLeft: 4 }}>Modifier</TText>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <View style={[styles.sectionDot, { backgroundColor: "#3B82F6" }]}>
                    <Ionicons name="mail" size={16} color="white" />
                  </View>
                  <TText variant="caption" weight="extraBold" color={APP_PRIMARY_NAVY} style={{ marginLeft: 8, letterSpacing: 0.4 }}>
                    ÉTAPE 1 — EMAIL
                  </TText>
                </View>

                {/* Email + bouton Vérifier */}
                <TText variant="caption" weight="semiBold" color={themed.neutrals.textSecondary} style={styles.label}>Adresse email d&apos;inscription</TText>
                <View style={styles.row}>
                  <View style={[styles.fieldReadonly, { flex: 1, borderColor: themed.neutrals.border }]}>
                    <Ionicons name="mail-outline" size={16} color={themed.neutrals.textSecondary} />
                    <TText weight="semiBold" style={{ marginLeft: 8, flex: 1 }} numberOfLines={1}>{user?.email || "—"}</TText>
                  </View>
                  <TouchableOpacity testID="vp-send-email" disabled={emailLoadingSend} onPress={sendEmailCode} style={[styles.actionBtnBlue, emailLoadingSend && { opacity: 0.5 }]}>
                    <TText variant="caption" weight="extraBold" color="white">{emailLoadingSend ? "..." : "Envoyer code"}</TText>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={() => openContactEditor("email")} style={styles.changeLink}>
                  <Ionicons name="pencil-outline" size={14} color="#2563EB" />
                  <TText variant="label" weight="extraBold" color="#2563EB" style={{ marginLeft: 5 }}>Adresse incorrecte ? Modifier l’email</TText>
                </TouchableOpacity>

                {/* Code OTP email */}
                <TText variant="caption" weight="semiBold" color={themed.neutrals.textSecondary} style={styles.label}>Code reçu par email</TText>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="vp-otp-email"
                      value={emailOtp}
                      onChangeText={(v) => setEmailOtp(v.replace(/[^0-9]/g, "").slice(0, 6))}
                      keyboardType="number-pad"
                      placeholder="6 chiffres"
                      icon="key-outline"
                      style={{ marginBottom: 0 } as any}
                    />
                  </View>
                  <TouchableOpacity testID="vp-validate-email" disabled={emailLoadingVerify || emailOtp.length < 4} onPress={verifyEmailCode} style={[styles.actionBtnBlue, (emailLoadingVerify || emailOtp.length < 4) && { opacity: 0.4 }]}>
                    <TText variant="caption" weight="extraBold" color="white">Valider</TText>
                  </TouchableOpacity>
                </View>
                <View style={styles.timerRow}>
                  {emailLeft > 0 ? (
                    <TText variant="label" color={themed.neutrals.textSecondary}>
                      Renvoi possible dans <TText weight="extraBold">{emailLeft}s</TText>
                    </TText>
                  ) : (
                    <TouchableOpacity testID="vp-resend-email" disabled={emailLoadingSend} onPress={sendEmailCode}>
                      <TText variant="label" weight="extraBold" color="#3B82F6">↻ Renvoyer le code</TText>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Message confirmation/erreur email */}
                {emailMsg.type ? (
                  <View style={[styles.msgBox, emailMsg.type === "ok" ? styles.msgOk : styles.msgErr]}>
                    <Ionicons name={emailMsg.type === "ok" ? "checkmark-circle" : "alert-circle"} size={16} color={emailMsg.type === "ok" ? "#065F46" : "#991B1B"} />
                    <TText variant="label" color={emailMsg.type === "ok" ? "#065F46" : "#991B1B"} style={{ marginLeft: 6, flex: 1 }}>
                      {emailMsg.text}
                    </TText>
                  </View>
                ) : null}
              </View>
            )}

            {/* ========================= SECTION PHONE ========================= */}
            {phoneVerified ? (
              // Carte condensée verte si téléphone déjà vérifié
              <View style={[styles.verifiedCard, { marginTop: 10 }]}>
                <View style={styles.verifiedIcon}>
                  <Ionicons name="checkmark-circle" size={22} color="white" />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <TText variant="caption" weight="extraBold" color="#065F46">Numéro de téléphone vérifié</TText>
                  <TText variant="label" color="#047857" numberOfLines={1}>{user?.phone || "—"}</TText>
                </View>
                <TouchableOpacity onPress={() => openContactEditor("phone")} style={styles.editContactBtn} accessibilityLabel="Modifier le numéro de téléphone">
                  <Ionicons name="pencil" size={16} color="#047857" />
                  <TText variant="label" weight="extraBold" color="#047857" style={{ marginLeft: 4 }}>Modifier</TText>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={[styles.sectionCard, { marginTop: 10, backgroundColor: "#FFF7ED", borderColor: "#FED7AA" }]}>
                <View style={styles.sectionHeader}>
                  <View style={[styles.sectionDot, { backgroundColor: "#F59E0B" }]}>
                    <Ionicons name="call" size={16} color="white" />
                  </View>
                  <TText variant="caption" weight="extraBold" color="#92400E" style={{ marginLeft: 8, letterSpacing: 0.4 }}>
                    ÉTAPE 2 — TÉLÉPHONE
                  </TText>
                </View>

                <TText variant="caption" weight="semiBold" color={themed.neutrals.textSecondary} style={styles.label}>Numéro de téléphone d&apos;inscription</TText>
                <View style={styles.row}>
                  <View style={[styles.fieldReadonly, { flex: 1, borderColor: themed.neutrals.border }]}>
                    <Ionicons name="call-outline" size={16} color={themed.neutrals.textSecondary} />
                    <TText weight="semiBold" style={{ marginLeft: 8, flex: 1 }} numberOfLines={1}>{user?.phone || "—"}</TText>
                  </View>
                  <TouchableOpacity testID="vp-send-phone" disabled={phoneLoadingSend} onPress={() => sendPhoneCode()} style={[styles.actionBtnOrange, phoneLoadingSend && { opacity: 0.5 }]}>
                    <TText variant="caption" weight="extraBold" color="white">{phoneLoadingSend ? "..." : "Envoyer code"}</TText>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={() => openContactEditor("phone")} style={styles.changeLink}>
                  <Ionicons name="pencil-outline" size={14} color="#D97706" />
                  <TText variant="label" weight="extraBold" color="#D97706" style={{ marginLeft: 5 }}>Numéro incorrect ? Modifier le téléphone</TText>
                </TouchableOpacity>

                {/* Sélecteur de canal OTP — un canal indisponible est grisé,
                    l'utilisateur en choisit un autre */}
                {otpChannels.length > 0 && (
                  <View style={{ marginTop: 10 }}>
                    <TText variant="label" weight="semiBold" color={themed.neutrals.textSecondary} style={{ marginBottom: 6 }}>
                      Recevoir le code via
                    </TText>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {otpChannels.map((c) => {
                        const active = selectedChannel === c.name;
                        const icon = c.name === "whatsapp" ? "logo-whatsapp" : c.name === "telegram" ? "paper-plane" : c.name === "signal" ? "chatbubble-ellipses" : "chatbox-ellipses";
                        return (
                          <TouchableOpacity
                            key={c.name}
                            disabled={!c.available}
                            onPress={() => setSelectedChannel(c.name)}
                            style={[styles.channelChip, active && styles.channelChipActive, !c.available && { opacity: 0.4 }]}
                            accessibilityLabel={`Recevoir le code via ${c.label}${c.available ? "" : " — indisponible"}`}
                          >
                            <Ionicons name={icon as any} size={13} color={active ? "white" : "#92400E"} />
                            <TText variant="label" weight="extraBold" color={active ? "white" : "#92400E"} style={{ marginLeft: 5 }}>
                              {c.label}{c.available ? "" : " · indisponible"}
                            </TText>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                <TText variant="caption" weight="semiBold" color={themed.neutrals.textSecondary} style={styles.label}>Code reçu sur votre messagerie</TText>
                <View style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="vp-otp-phone"
                      value={phoneOtp}
                      onChangeText={(v) => setPhoneOtp(v.replace(/[^0-9]/g, "").slice(0, 6))}
                      keyboardType="number-pad"
                      placeholder="6 chiffres"
                      icon="key-outline"
                      style={{ marginBottom: 0 } as any}
                    />
                  </View>
                  <TouchableOpacity testID="vp-validate-phone" disabled={phoneLoadingVerify || phoneOtp.length < 4} onPress={verifyPhoneCode} style={[styles.actionBtnOrange, (phoneLoadingVerify || phoneOtp.length < 4) && { opacity: 0.4 }]}>
                    <TText variant="caption" weight="extraBold" color="white">Valider</TText>
                  </TouchableOpacity>
                </View>
                <View style={styles.timerRow}>
                  {phoneLeft > 0 ? (
                    <TText variant="label" color={themed.neutrals.textSecondary}>
                      Renvoi possible dans <TText weight="extraBold">{phoneLeft}s</TText>
                    </TText>
                  ) : (
                    <TouchableOpacity testID="vp-resend-phone" disabled={phoneLoadingSend} onPress={() => sendPhoneCode()}>
                      <TText variant="label" weight="extraBold" color="#F59E0B">↻ Renvoyer le code</TText>
                    </TouchableOpacity>
                  )}
                </View>

                {phoneMsg.type ? (
                  <View style={[styles.msgBox, phoneMsg.type === "ok" ? styles.msgOk : styles.msgErr]}>
                    <Ionicons name={phoneMsg.type === "ok" ? "checkmark-circle" : "alert-circle"} size={16} color={phoneMsg.type === "ok" ? "#065F46" : "#991B1B"} />
                    <TText variant="label" color={phoneMsg.type === "ok" ? "#065F46" : "#991B1B"} style={{ marginLeft: 6, flex: 1 }}>
                      {phoneMsg.text}
                    </TText>
                  </View>
                ) : null}
              </View>
            )}

            {/* ========================= FÉLICITATIONS ========================= */}
            {bothDone ? (
              <LinearGradient colors={["#10B981", "#059669"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.successBox}>
                <View style={styles.trophyCircle}>
                  <Ionicons name="trophy" size={32} color="#FBBF24" />
                </View>
                <TText variant="title" weight="extraBold" color="white" align="center" style={{ marginTop: 10 }}>
                  Félicitations !
                </TText>
                <TText variant="caption" color="rgba(255,255,255,0.95)" align="center" style={{ marginTop: 6, lineHeight: 18 }}>
                  Votre email et votre numéro de téléphone sont désormais vérifiés. Votre compte est pleinement sécurisé et toutes les fonctionnalités sont débloquées.
                </TText>
                <View style={{ width: "100%", marginTop: 14 }}>
                  <Button testID="vp-finish" title="Fermer cette fenêtre" onPress={() => handleClose(true)} icon="checkmark-done" style={{ backgroundColor: "white" }} textStyle={{ color: "#059669" } as any} />
                </View>
              </LinearGradient>
            ) : null}
          </ScrollView>

        </View>
      </View>
    </Modal>
    <Modal visible={!!editingContact} transparent animationType="fade" onRequestClose={() => setEditingContact(null)}>
      <View style={styles.backdrop}>
        <View style={[styles.contactEditor, { backgroundColor: themed.neutrals.surface }]}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionDot, { backgroundColor: APP_PRIMARY_NAVY }]}>
              <Ionicons name={editingContact === "email" ? "mail" : "call"} size={16} color="white" />
            </View>
            <TText variant="subtitle" weight="extraBold" style={{ marginLeft: 10, flex: 1 }}>
              {editingContact === "email" ? "Modifier l’adresse email" : "Modifier le numéro de téléphone"}
            </TText>
          </View>
          <TText variant="caption" color={themed.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
            Un nouveau code sera envoyé pour vérifier cette information avant de sécuriser votre compte.
          </TText>
          <Input
            value={contactValue}
            onChangeText={setContactValue}
            keyboardType={editingContact === "email" ? "email-address" : "phone-pad"}
            autoCapitalize="none"
            label={editingContact === "email" ? "Nouvelle adresse email" : "Nouveau numéro avec indicatif pays"}
            icon={editingContact === "email" ? "mail-outline" : "call-outline"}
          />
          <Button title="Modifier et envoyer le code" loading={contactLoading} disabled={!contactValue.trim()} onPress={saveContact} />
          <TouchableOpacity onPress={() => setEditingContact(null)} style={{ alignItems: "center", padding: 12 }} disabled={contactLoading}>
            <TText variant="caption" color={themed.neutrals.textSecondary}>Annuler</TText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", alignItems: "center", padding: 12 },
  sheet: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "92%",
    borderRadius: radii.xxl,
    overflow: "hidden",
  },
  // Header gradient bleu
  headerGradient: { paddingHorizontal: spacing.lg, paddingVertical: 14 },
  headerInner: { flexDirection: "row", alignItems: "center" },
  headerIconCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center", justifyContent: "center",
  },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  editContactBtn: { flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingLeft: 8 },
  changeLink: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", paddingVertical: 8 },
  channelChip: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "white", borderWidth: 1, borderColor: "#FDBA74",
    borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6,
  },
  channelChipActive: { backgroundColor: "#F59E0B", borderColor: "#F59E0B" },
  contactEditor: { width: "100%", maxWidth: 440, borderRadius: radii.xxl, padding: spacing.lg },

  // Carte section (email = bleu, phone = orange via override)
  sectionCard: {
    backgroundColor: "#EFF6FF",
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: "#BFDBFE",
    padding: spacing.md,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  sectionDot: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: "center", justifyContent: "center",
  },

  // Carte condensée verte pour canal déjà vérifié
  verifiedCard: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#ECFDF5",
    borderRadius: radii.xl,
    borderWidth: 1, borderColor: "#10B981",
    padding: spacing.md,
  },
  verifiedIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: "#10B981",
    alignItems: "center", justifyContent: "center",
  },

  label: { letterSpacing: 0.3, marginTop: 8, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  fieldReadonly: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 12, height: 44,
    backgroundColor: "white",
    borderRadius: radii.lg, borderWidth: 1,
  },
  // Boutons d'action colorés (bleu pour email, orange pour phone)
  actionBtnBlue: {
    backgroundColor: "#3B82F6",
    paddingHorizontal: 12, height: 44,
    borderRadius: radii.lg,
    alignItems: "center", justifyContent: "center",
    minWidth: 100,
  },
  actionBtnOrange: {
    backgroundColor: "#F59E0B",
    paddingHorizontal: 12, height: 44,
    borderRadius: radii.lg,
    alignItems: "center", justifyContent: "center",
    minWidth: 100,
  },
  timerRow: { flexDirection: "row", justifyContent: "flex-end", marginTop: 4, marginBottom: 4 },
  msgBox: {
    flexDirection: "row", alignItems: "flex-start",
    padding: 10, borderRadius: radii.lg, marginTop: 6, borderWidth: 1,
  },
  msgOk: { backgroundColor: "#D1FAE5", borderColor: "#10B981" },
  msgErr: { backgroundColor: "#FEE2E2", borderColor: "#EF4444" },
  divider: { height: 1, backgroundColor: colors.neutrals.border, marginVertical: spacing.md },

  // Box de félicitations avec gradient vert
  successBox: {
    borderRadius: radii.xxl,
    padding: spacing.lg,
    alignItems: "center", justifyContent: "center",
    marginTop: spacing.md,
  },
  trophyCircle: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center", justifyContent: "center",
  },

});
