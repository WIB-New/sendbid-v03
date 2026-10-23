import React, { useCallback, useEffect, useState } from "react";
import { useLocale } from "../../src/i18n";
import { View, ScrollView, StyleSheet, TouchableOpacity, RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { StatusChip } from "../../src/components/StatusChip";
import { api, apiError } from "../../src/api";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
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
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.get("/transfers/for-me");
      setItems(r.data || []);
    } catch (e) {
      showToast(apiError(e), "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Screen title="Transferts reçus" back>
      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.primary.base} />}
      >
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
          Transferts en espèces qui vous sont adressés. Présentez le code ou le QR à l'agent PAYBID pour retirer l'argent.
        </TText>

        {items.length === 0 && !loading ? (
          <View style={[styles.card, { alignItems: "center", paddingVertical: spacing.xxl }]}>
            <Ionicons name="mail-open-outline" size={44} color={colors.neutrals.textTertiary} />
            <TText variant="body" weight="bold" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.sm }}>
              Aucun transfert en cours pour votre numéro
            </TText>
            <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: 4 }}>
              Les transferts espèces envoyés à votre numéro apparaîtront ici automatiquement.
            </TText>
          </View>
        ) : null}

        {items.map((t) => {
          const open = expanded === t.id;
          const pickupReady = Boolean(t.withdrawal_code);
          return (
            <View key={t.id} style={[styles.card, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
              <TouchableOpacity onPress={() => setExpanded(open ? null : t.id)} activeOpacity={0.8}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <TText variant="body" weight="extraBold">
                      {Number(t.receive_amount).toFixed(0)} {t.destination_currency}
                    </TText>
                    <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>
                      De {t.sender_name || "un expéditeur"} · {t.destination_country || ""}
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
                          <TText variant="label" color={colors.status.success}>Code de retrait</TText>
                          <TouchableOpacity onPress={() => { Clipboard.setStringAsync(t.withdrawal_code); showToast("Code copié", "success"); }}>
                            <TText variant="title" weight="extraBold" style={styles.codeValue}>{t.withdrawal_code}</TText>
                          </TouchableOpacity>
                        </View>
                        <TouchableOpacity onPress={() => { Clipboard.setStringAsync(t.withdrawal_code); showToast("Code copié", "success"); }}>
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
                  ) : (
                    <View style={[styles.agentRow, { backgroundColor: colors.overlays.pendingSoft }]}>
                      <Ionicons name="time-outline" size={16} color={colors.status.pending} />
                      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginLeft: 6, flex: 1 }}>
                        {t.status === "BIDDING" || t.status === "PENDING_PAYMENT"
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.xl, borderWidth: 1, padding: spacing.md, marginTop: spacing.sm },
  codeBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: radii.lg, padding: spacing.md },
  codeValue: { letterSpacing: 4 },
  qrBox: { width: 152, height: 152, backgroundColor: "white", padding: 6, alignItems: "center", justifyContent: "center", borderRadius: radii.md },
  agentRow: { flexDirection: "row", alignItems: "center", borderRadius: radii.lg, padding: spacing.sm, marginTop: spacing.sm },
});
