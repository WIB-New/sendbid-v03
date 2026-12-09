import React, { useEffect, useState } from "react";
import { t, useLocale, localeTag } from "../../src/i18n";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { ccy } from "../../src/utils/money";
const REASONS = () => [
  { key: "not_received", label: t("objUi.fundsNotReceived") },
  { key: "wrong_amount", label: "Montant incorrect" },
  { key: "agent_no_show", label: "Agent absent" },
  { key: "delay", label: t("objUi.delayExceeded") },
  { key: "fraud", label: t("objUi.fraudSuspicion") },
  { key: "other", label: "Autre" },
];

export default function NewDispute() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [transfers, setTransfers] = useState<any[]>([]);
  const [transferId, setTransferId] = useState<string>("");
  const [reason, setReason] = useState<string>("not_received");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Seuls les transferts contestables sont proposés — un transfert
    // CANCELLED/EXPIRED/FAILED n'a aucun sens comme objet de litige.
    const DISPUTABLE = new Set(["PENDING_PAYMENT", "BIDDING", "AGENT_ASSIGNED", "NOTIFIED", "PROCESSING", "READY_FOR_PICKUP", "PARTIALLY_PAID", "COMPLETED", "AWAITING_ADJUSTMENT"]);
    api.get("/transfers", { __silent: true } as any)
      .then((r) => setTransfers((r.data || []).filter((x: any) => DISPUTABLE.has(x.status))))
      .catch(() => {});
  }, []);

  const submit = async () => {
    if (!transferId) { showToast(t("acct.transferRequired"), "error"); return; }
    if (description.trim().length < 10) { showToast(t("acct.descTooShort"), "error"); return; }
    setBusy(true);
    try {
      await api.post("/disputes", { transfer_id: transferId, reason, description }, { __silent: true } as any);
      showToast(t("acct.disputeOpened"), "success");
      goBack(router);
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally { setBusy(false); }
  };

  return (
    <Screen title="Ouvrir un litige" back>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
        Sélectionnez le transfert concerné, le motif et décrivez le problème.
      </TText>

      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{t("acct.concernedTransfer")}</TText>
      <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
        {transfers.length === 0 ? (
          <View style={{ padding: spacing.md, alignItems: "center" }}>
            <TText variant="caption" color={colors.neutrals.textSecondary}>{t("clean.noTransferAvail")}</TText>
          </View>
        ) : transfers.map((t) => (
          <TouchableOpacity
            key={t.id}
            testID={`disp-tr-${t.id}`}
            onPress={() => setTransferId(t.id)}
            style={[styles.tRow, transferId === t.id && styles.tRowActive]}
          >
            <Ionicons name={transferId === t.id ? "radio-button-on" : "radio-button-off"} size={18} color={colors.primary.base} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TText variant="caption" weight="bold">#{(t.reference || t.id).slice(-8).toUpperCase()} • {t.beneficiary?.full_name || "—"}</TText>
              <TText variant="label" color={colors.neutrals.textSecondary}>{t.send_amount.toFixed(2)} {ccy(t.send_currency || t.source_currency || "EUR")} • {new Date(t.created_at).toLocaleDateString(localeTag())}</TText>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginTop: spacing.md, marginBottom: 6 }}>Motif</TText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {REASONS().map((r) => (
          <TouchableOpacity key={r.key} testID={`disp-reason-${r.key}`} onPress={() => setReason(r.key)} style={[styles.chip, reason === r.key && styles.chipActive]}>
            <TText variant="label" weight="bold" color={reason === r.key ? "white" : colors.neutrals.textPrimary}>{r.label}</TText>
          </TouchableOpacity>
        ))}
      </View>

      <View style={{ marginTop: spacing.md }}>
        <Input label={t("acct.problemDesc")} value={description} onChangeText={setDescription} multiline icon="chatbubble-outline" />
      </View>

      <Button testID="disp-submit" title={t("acct.sendDispute")} icon="send" loading={busy} onPress={submit} style={{ marginTop: spacing.lg, backgroundColor: "#EF4444" }} />
    </Screen>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  tRow: { flexDirection: "row", alignItems: "center", padding: 10, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 6, backgroundColor: colors.neutrals.surface },
  tRowActive: { borderColor: colors.primary.base, backgroundColor: colors.overlays.primarySoft },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.full, backgroundColor: colors.neutrals.surface, borderWidth: 1, borderColor: colors.neutrals.border },
  chipActive: { backgroundColor: colors.primary.base, borderColor: colors.primary.base },
})));
