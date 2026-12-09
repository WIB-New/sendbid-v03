/**
 * /paybid/kyc.tsx — Vérification du compte agent PAYBID.
 *
 * Écran simple et direct (style statut KYC SENDBID) :
 *   - Hero marron : niveau KYC agent (x/3) + statut + barre de progression
 *   - Checklist des 3 étapes de validation
 *   - UNE action contextuelle : compléter le dossier d'identité (/kyc),
 *     demander la validation plateforme (/agent/request-validation),
 *     ou contacter le support (suspendu/refusé)
 */
import React, { useCallback, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { showToast } from "../../src/toastBus";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { useThemedPaybidColors } from "../../src/themeContext";
import { useLocale, t } from "../../src/i18n";
import WebShell from "../../src/components/WebShell";

export default function PaybidKyc() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const [agent, setAgent] = useState<any | null>(null);
  const [userKyc, setUserKyc] = useState<any | null>(null);
  const [agentKyc, setAgentKyc] = useState<any | null>(null);
  const [reqState, setReqState] = useState<"idle" | "sending" | "sent">("idle");
  const [uploading, setUploading] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get("/agent/me", { __silent: true } as any)
      .then((r) => setAgent(r.data?.agent || r.data || null))
      .catch(() => {});
    api.get("/kyc", { __silent: true } as any)
      .then((r) => setUserKyc(r.data || null))
      .catch(() => {});
    api.get("/agent/kyc", { __silent: true } as any)
      .then((r) => setAgentKyc(r.data || null))
      .catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const agentTier = Number(agent?.kyc_tier ?? 0);
  const approved = agent?.status === "approved" && agentTier >= 3;
  const suspended = !!agent?.suspended || agent?.status === "suspended";
  const rejected = agent?.status === "rejected";
  const userTier = Number(userKyc?.tier ?? (user as any)?.kyc_tier ?? 0);
  const requiredDocs: any[] = agentKyc?.required || [];
  const docsComplete = requiredDocs.length > 0 && requiredDocs.every((d) => d.uploaded);
  const idDocsDone = userTier >= 2 || docsComplete;
  const progress = Math.min(agentTier, 3) / 3;

  const pickDoc = async (kind: string) => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/jpeg", "image/png"],
        copyToCacheDirectory: true, multiple: false,
      });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      if ((a.size ?? 0) > 5 * 1024 * 1024) {
        showToast("Fichier trop lourd — 5 Mo maximum", "error"); return;
      }
      setUploading(kind);
      let b64: string;
      if (Platform.OS === "web" && (a as any).file) {
        b64 = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(",")[1] || "");
          r.onerror = reject;
          r.readAsDataURL((a as any).file);
        });
      } else {
        b64 = await FileSystem.readAsStringAsync(a.uri, { encoding: "base64" });
      }
      const mime = a.mimeType || (a.name?.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg");
      await api.post("/agent/kyc/document", {
        kind, filename: a.name || "document", content_type: mime, data_base64: b64,
      }, { __silent: true } as any);
      showToast("Pièce déposée", "success");
      load();
    } catch (e: any) {
      showToast(apiError(e) || "Téléversement impossible — réessayez.", "error");
    } finally { setUploading(null); }
  };

  const statusLabel = suspended ? "Compte suspendu"
    : rejected ? "Vérification refusée"
    : approved ? t("tpl.accountValidated")
    : "Validation en cours";

  const steps = [
    { label: "Compte agent créé", done: true, icon: "person-add-outline" as const },
    { label: "Pièce d'identité + selfie vérifiés", done: idDocsDone, icon: "card-outline" as const },
    { label: "Validation par la plateforme (KYC niveau 3)", done: approved, icon: "shield-checkmark-outline" as const },
  ];

  const requestValidation = async () => {
    setReqState("sending");
    setErr(null);
    try {
      const { data } = await api.post("/agent/request-validation", {}, { __silent: true } as any);
      setReqState("sent");
      showToast(data?.already_approved ? t("tpl.accountAlreadyValidated") : "Demande envoyée — nos équipes vous répondent sous 48 h", "success");
      load();
    } catch (e: any) {
      setErr(e?.response ? apiError(e) : "Envoi impossible — réessayez.");
      setReqState("idle");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn} hitSlop={8}>
            <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
          </TouchableOpacity>
          <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>Vérification du compte</TText>
        </View>
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxxl }}>
          {/* ===== Hero statut ===== */}
          <View style={styles.heroCard}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <TText variant="caption" weight="bold" color="rgba(255,255,255,0.75)" style={{ letterSpacing: 1 }}>NIVEAU KYC AGENT</TText>
              <View style={[styles.statusPill, { backgroundColor: approved ? "rgba(16,185,129,0.25)" : suspended || rejected ? "rgba(239,68,68,0.25)" : "rgba(229,164,67,0.25)" }]}>
                <Ionicons name={approved ? "checkmark-circle" : suspended || rejected ? "alert-circle" : "time-outline"} size={13} color="white" />
                <TText variant="label" weight="extraBold" color="white" style={{ marginLeft: 4 }}>{statusLabel}</TText>
              </View>
            </View>
            <TText weight="extraBold" color="white" style={{ fontSize: 34, marginTop: 12 }}>{agentTier}<TText weight="semiBold" color="rgba(255,255,255,0.6)" style={{ fontSize: 18 }}> / 3</TText></TText>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
            </View>
            <TText variant="caption" color="rgba(255,255,255,0.8)" style={{ marginTop: 8 }}>
              {approved
                ? "Votre compte est pleinement validé — toutes les fonctions sont débloquées."
                : "Les enchères et opérations de caisse se débloquent au niveau 3, après validation de votre agence."}
            </TText>
          </View>

          {/* ===== Checklist ===== */}
          <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ letterSpacing: 1, marginTop: spacing.lg, marginBottom: 8 }}>
            ÉTAPES DE VALIDATION
          </TText>
          <View style={styles.checkCard}>
            {steps.map((s, i) => (
              <View key={s.label} style={[styles.checkRow, i < steps.length - 1 && { borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }]}>
                <View style={[styles.checkIcon, { backgroundColor: s.done ? "rgba(16,185,129,0.14)" : paybidColors.overlays.accentSoft }]}>
                  <Ionicons name={s.icon} size={18} color={s.done ? paybidColors.status.success : paybidColors.accent.base} />
                </View>
                <TText variant="body" weight="semiBold" style={{ flex: 1, marginLeft: 12 }}>{s.label}</TText>
                <Ionicons name={s.done ? "checkmark-circle" : "ellipse-outline"} size={20} color={s.done ? paybidColors.status.success : paybidColors.neutrals.textTertiary} />
              </View>
            ))}
          </View>

          {/* ===== Pièces à fournir (maquette « Dossier KYC ») ===== */}
          {requiredDocs.length > 0 && !approved ? (
            <>
              <TText variant="label" weight="extraBold" color={paybidColors.neutrals.textSecondary} style={{ letterSpacing: 1, marginTop: spacing.lg, marginBottom: 8 }}>
                PIÈCES À FOURNIR
              </TText>
              <View style={styles.checkCard}>
                {requiredDocs.map((d, i) => (
                  <View key={d.kind} style={[styles.checkRow, i < requiredDocs.length - 1 && { borderBottomWidth: 1, borderBottomColor: paybidColors.neutrals.border }]}>
                    <View style={[styles.checkIcon, { backgroundColor: d.uploaded ? "rgba(16,185,129,0.14)" : paybidColors.overlays.accentSoft }]}>
                      <Ionicons name="document-outline" size={18} color={d.uploaded ? paybidColors.status.success : paybidColors.accent.base} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <TText variant="body" weight="semiBold">{d.label}</TText>
                      <TText variant="label" color={d.uploaded ? paybidColors.status.success : paybidColors.neutrals.textTertiary} numberOfLines={1}>
                        {d.uploaded ? (d.filename || "Déposée") : "PDF, JPG ou PNG — 5 Mo max"}
                      </TText>
                    </View>
                    <TouchableOpacity
                      testID={`kyc-doc-${d.kind}`}
                      disabled={uploading !== null}
                      onPress={() => pickDoc(d.kind)}
                      style={[styles.docBtn, d.uploaded ? styles.docBtnDone : null]}
                    >
                      <TText variant="label" weight="extraBold" color={d.uploaded ? paybidColors.status.success : "white"}>
                        {uploading === d.kind ? "Envoi…" : d.uploaded ? "Remplacer" : "Ajouter"}
                      </TText>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {err ? (
            <View style={styles.errBox}>
              <Ionicons name="alert-circle" size={15} color={paybidColors.status.error} />
              <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 6 }}>{err}</TText>
            </View>
          ) : null}

          {/* ===== Actions — une seule voie principale selon l'état ===== */}
          <View style={{ marginTop: spacing.lg, gap: 10 }}>
            {suspended || rejected ? (
              <Button
                title={suspended ? "Contacter le support" : "Contester la décision"}
                icon="chatbubbles-outline"
                onPress={() => router.push("/support-chat" as any)}
                style={{ backgroundColor: paybidColors.primary.base }}
              />
            ) : approved ? (
              <View style={styles.doneCard}>
                <Ionicons name="shield-checkmark" size={22} color={paybidColors.status.success} />
                <TText variant="body" weight="extraBold" color={paybidColors.status.success} style={{ marginLeft: 8 }}>
                  Rien à faire — votre compte est validé.
                </TText>
              </View>
            ) : (
              <>
                {!idDocsDone ? (
                  <Button
                    title={userTier < 1 ? "Compléter mes informations" : t("tpl.addIdSelfie")}
                    icon="card-outline"
                    onPress={() => router.push("/kyc" as any)}
                    style={{ backgroundColor: paybidColors.accent.base }}
                  />
                ) : null}
                <Button
                  title={reqState === "sent" ? "Demande envoyée — en attente de traitement" : reqState === "sending" ? "Envoi…" : "Demander la validation de mon compte"}
                  icon={reqState === "sent" ? "checkmark-done-outline" : "shield-checkmark-outline"}
                  onPress={requestValidation}
                  loading={reqState === "sending"}
                  disabled={reqState !== "idle"}
                  variant={reqState === "sent" ? "outline" : "primary"}
                  style={{ backgroundColor: reqState === "sent" ? "transparent" : paybidColors.primary.base }}
                />
                <TouchableOpacity onPress={() => router.push("/support-chat" as any)} style={{ alignItems: "center", paddingVertical: 8 }}>
                  <TText variant="caption" weight="semiBold" color={paybidColors.neutrals.textSecondary}>
                    Une question ? Contacter le support
                  </TText>
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* ===== Ce que débloque la validation ===== */}
          <View style={styles.infoCard}>
            <Ionicons name="information-circle-outline" size={18} color={paybidColors.primary.base} />
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ flex: 1, marginLeft: 8 }}>
              Une fois validé (KYC 3) : enchères en temps réel, encaissements et décaissements, scan client et remises.
            </TText>
          </View>
        </ScrollView>
      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  heroCard: { backgroundColor: "#4E1E00", borderRadius: radii.xxl, padding: spacing.lg },
  statusPill: { flexDirection: "row", alignItems: "center", borderRadius: radii.full, paddingHorizontal: 10, paddingVertical: 4 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.2)", marginTop: 14, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: "#E5A443" },
  checkCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  checkRow: { flexDirection: "row", alignItems: "center", padding: spacing.md },
  checkIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  docBtn: { backgroundColor: c.primary.base, borderRadius: radii.full, paddingHorizontal: 14, paddingVertical: 7 },
  docBtnDone: { backgroundColor: "rgba(16,185,129,0.12)" },
  errBox: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.errorSoft, borderRadius: radii.lg, padding: 10, marginTop: spacing.md },
  doneCard: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(16,185,129,0.12)", padding: spacing.lg, borderRadius: radii.xl },
  infoCard: { flexDirection: "row", alignItems: "flex-start", backgroundColor: c.overlays.primarySoft, borderRadius: radii.lg, padding: 12, marginTop: spacing.lg },
});
