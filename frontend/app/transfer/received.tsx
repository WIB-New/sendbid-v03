import React, { useCallback, useEffect, useState } from "react";
import { countryName } from "../../src/utils/countryNames";
import { t, useLocale } from "../../src/i18n";
import { View, ScrollView, StyleSheet, TouchableOpacity, RefreshControl, Modal, TextInput } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { StatusChip } from "../../src/components/StatusChip";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { fmtAmount } from "../../src/txLabels";
import { ccy } from "../../src/utils/money";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { useAuth } from "../../src/store";
import { showToast } from "../../src/toastBus";

/**
 * Vue bénéficiaire — transferts en espèces adressés au téléphone du compte.
 * Le code de retrait et le QR ne sont renvoyés par l'API que si le numéro
 * est vérifié et que le statut autorise le retrait.
 */
export default function ReceivedTransfers() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const params = useLocalSearchParams<{ expand?: string }>();
  const [expanded, setExpanded] = useState<string | null>(params.expand || null);
  // Vérification téléphone — débloque le code de retrait (compte non vérifié)
  const [otpOpen, setOtpOpen] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpMsg, setOtpMsg] = useState<string | null>(null);
  const refreshMe = useAuth((s) => s.refreshMe);

  const load = useCallback(async () => {
    try {
      // __silent : le catch affiche déjà le toast — pas de double toast intercepteur.
      const r = await api.get("/transfers/for-me", { __silent: true } as any);
      setItems(r.data || []);
    } catch (e) {
      showToast(apiError(e), "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const startPhoneVerify = async () => {
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      const { data } = await api.post("/auth/resend-phone-otp", {}, { __silent: true } as any);
      if (data?.dev_phone_otp) setOtpCode(String(data.dev_phone_otp));
      setOtpOpen(true);
      setOtpMsg("Code envoyé par SMS");
    } catch (e) {
      showToast(apiError(e), "error");
    } finally {
      setOtpBusy(false);
    }
  };

  const confirmPhoneVerify = async () => {
    if (otpCode.trim().length < 4) return;
    setOtpBusy(true);
    setOtpMsg(null);
    try {
      await api.post("/auth/verify-phone-otp", { code: otpCode.trim() }, { __silent: true } as any);
      setOtpOpen(false);
      showToast(t("txTrack.phoneVerified"), "success");
      await refreshMe();
      load();
    } catch (e) {
      setOtpMsg(apiError(e));
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <Screen title={t("txTrack.receivedTransfers")} back>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary.base} />}
      >
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
          Transferts qui vous sont adressés — en espèces (code/QR chez un agent PAYBID), par virement ou mobile money.
        </TText>

        {items.length === 0 && !loading ? (
          <View style={[styles.card, { alignItems: "center", paddingVertical: spacing.xxl }]}>
            <Ionicons name="mail-open-outline" size={44} color={colors.neutrals.textTertiary} />
            <TText variant="body" weight="bold" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.sm }}>
              Aucun transfert en cours pour votre numéro
            </TText>
            <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 4 }}>
              Les transferts envoyés à votre numéro apparaîtront ici automatiquement.
            </TText>
          </View>
        ) : null}

        {items.map((t) => {
          const open = expanded === t.id;
          const pickupReady = Boolean(t.withdrawal_code);
          const codeLocked = t.code_locked === "verify_phone";
          return (
            <View key={t.id} style={[styles.card, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
              <TouchableOpacity onPress={() => setExpanded(open ? null : t.id)} activeOpacity={0.8}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <TText variant="body" weight="extraBold">
                      {fmtAmount(Number(t.receive_amount || 0), t.destination_currency)} {ccy(t.destination_currency)}
                    </TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                      De {t.sender_name || "un expéditeur"} · {countryName(t.destination_country) || ""}
                    </TText>
                    <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 2 }}>
                      Réf #{(t.reference || t.id || "").slice(-10).toUpperCase()}
                    </TText>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <StatusChip status={t.status} />
                    <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={colors.neutrals.textTertiary} style={{ marginTop: 6 }} />
                  </View>
                </View>
              </TouchableOpacity>

              {open ? (
                <View style={{ marginTop: spacing.md }}>
                  {pickupReady ? (
                    <>
                      <View style={[styles.codeBox, { backgroundColor: colors.overlays.successSoft, borderColor: colors.status.success }]}>
                        <Ionicons name="key" size={16} color={colors.status.success} />
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <TText variant="label" color={colors.status.success}>{t("txTrack.withdrawalCode")}</TText>
                          <TouchableOpacity onPress={() => { Clipboard.setStringAsync(t.withdrawal_code); showToast(t("txTrack.codeCopied"), "success"); }}>
                            <TText variant="title" weight="extraBold" style={styles.codeValue}>{t.withdrawal_code}</TText>
                          </TouchableOpacity>
                        </View>
                        <TouchableOpacity onPress={() => { Clipboard.setStringAsync(t.withdrawal_code); showToast(t("txTrack.codeCopied"), "success"); }}>
                          <Ionicons name="copy-outline" size={18} color={colors.status.success} />
                        </TouchableOpacity>
                      </View>
                      {t.qr_token ? (
                        <View style={{ alignItems: "center", marginTop: spacing.md }}>
                          <View style={styles.qrBox}>
                            <QRCode value={t.qr_token} size={140} backgroundColor="white" color="#0A0E2E" />
                          </View>
                          <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 6 }}>
                            Faites scanner ce QR par l'agent
                          </TText>
                        </View>
                      ) : null}
                      {t.agent?.profile_id ? (
                        <View style={[styles.agentRow, { backgroundColor: colors.neutrals.background }]}>
                          <Ionicons name="storefront-outline" size={16} color={colors.status.pending} />
                          <TText variant="caption" weight="semiBold" style={{ marginLeft: 6, flex: 1 }}>
                            Agent {t.agent.profile_id}{t.agent.city ? ` · ${t.agent.city}` : ""}
                          </TText>
                        </View>
                      ) : null}
                    </>
                  ) : codeLocked ? (
                    <View style={[styles.agentRow, { backgroundColor: colors.overlays.pendingSoft }]}>
                      <Ionicons name="shield-checkmark-outline" size={16} color={colors.status.pending} />
                      <View style={{ marginLeft: 6, flex: 1 }}>
                        <TText variant="caption" color={colors.neutrals.textSecondary}>
                          Votre code de retrait est prêt — vérifiez votre numéro de téléphone pour l'afficher.
                        </TText>
                        <TouchableOpacity onPress={startPhoneVerify} disabled={otpBusy} style={{ marginTop: 6, alignSelf: "flex-start", backgroundColor: colors.primary.base, borderRadius: radii.full, paddingHorizontal: 12, paddingVertical: 6 }}>
                          <TText variant="label" weight="extraBold" color="white">{otpBusy ? "Envoi…" : "Vérifier mon numéro"}</TText>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={[styles.agentRow, { backgroundColor: colors.overlays.pendingSoft }]}>
                      <Ionicons name="time-outline" size={16} color={colors.status.pending} />
                      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginLeft: 6, flex: 1 }}>
                        {t.delivery_mode === "bank"
                          ? "Virement en cours de traitement — les fonds seront crédités sur votre compte bancaire."
                          : t.delivery_mode === "momo"
                          ? "Dépôt en cours de traitement — les fonds arriveront sur votre portefeuille mobile."
                          : t.status === "BIDDING" || t.status === "PENDING_PAYMENT"
                          ? "Recherche d'un agent en cours — le code de retrait apparaîtra dès l'assignation."
                          : t.status === "ABSORBED"
                          ? "Prise en charge par la plateforme — un agent vous contactera pour la remise."
                          : "Le code de retrait n'est pas encore disponible pour ce statut."}
                      </TText>
                    </View>
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>

      {/* Modal OTP — vérification du numéro pour débloquer le code de retrait */}
      <Modal visible={otpOpen} transparent animationType="fade" onRequestClose={() => setOtpOpen(false)}>
        <View style={styles.otpOverlay}>
          <View style={[styles.otpSheet, { backgroundColor: colors.neutrals.surface }]}>
            <Ionicons name="chatbubble-ellipses-outline" size={30} color={colors.primary.base} />
            <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 8 }}>
              Vérifier votre numéro
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4 }}>
              Saisissez le code reçu par SMS pour débloquer votre code de retrait.
            </TText>
            <TextInput
              value={otpCode}
              onChangeText={setOtpCode}
              keyboardType="number-pad"
              maxLength={6}
              placeholder="••••••"
              placeholderTextColor={colors.neutrals.textTertiary}
              style={[styles.otpInput, { borderColor: colors.neutrals.border, color: colors.neutrals.textPrimary }]}
            />
            {otpMsg ? (
              <TText variant="caption" color={otpMsg.startsWith("Code envoyé") ? colors.status.success : colors.status.error} align="center" style={{ marginTop: 6 }}>
                {otpMsg}
              </TText>
            ) : null}
            <Button title="Valider" icon="checkmark" onPress={confirmPhoneVerify} loading={otpBusy} disabled={otpCode.trim().length < 4 || otpBusy} style={{ marginTop: spacing.md }} />
            <TouchableOpacity onPress={() => setOtpOpen(false)} style={{ paddingVertical: 12 }}>
              <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary}>Annuler</TText>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, borderWidth: 1, padding: spacing.md, marginTop: spacing.sm },
  codeBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radii.lg, padding: spacing.md },
  codeValue: { letterSpacing: 4 },
  qrBox: { width: 152, height: 152, backgroundColor: "white", padding: 6, alignItems: "center", justifyContent: "center", borderRadius: radii.md },
  agentRow: { flexDirection: "row", alignItems: "center", borderRadius: radii.lg, padding: spacing.sm, marginTop: spacing.sm },
  otpOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: spacing.xl },
  otpSheet: { borderRadius: radii.xxl, padding: spacing.xl, alignItems: "center" },
  otpInput: { borderWidth: 1.5, borderRadius: radii.lg, fontSize: 22, fontWeight: "800", letterSpacing: 8, textAlign: "center", paddingVertical: 12, paddingHorizontal: 20, marginTop: spacing.md, minWidth: 200 },
});
