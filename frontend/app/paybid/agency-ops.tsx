/**
 * /paybid/agency-ops.tsx — Opérations consolidées de l'agence (super-agent only).
 */
import React, { useCallback, useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { api, apiError } from "../../src/api";
import { paybidColors } from "../../src/paybidTheme";
import { spacing, radii } from "../../src/theme";
import { formatMoney } from "../../src/utils/money";
import { useThemedPaybidColors } from "../../src/themeContext";
import WebShell from "../../src/components/WebShell";

const MOVEMENT_LABELS: Record<string, string> = {
  declare: "Déclaration d'espèces", cashin: "Encaissement", cashout: "Paiement transfert",
  payout: "Remise bénéficiaire", recharge: "Recharge", replenishment: "Réapprovisionnement",
  settlement: "Règlement siège", commission: "Commission", transfer: "Transfert",
  agency_cashin: "Encaissement", agency_cashout: "Paiement transfert",
};

export default function PaybidAgencyOps() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const [ops, setOps] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const r = await api.get("/agent/agency/operations?limit=100");
      setOps(r.data?.items || r.data || []);
    } catch (e: any) {
      const status = e?.response?.status;
      setError(
        status === 403
          ? "Vue réservée au responsable d'agence. Un guichet ne voit que ses propres opérations (compte commun)."
          : e?.response ? apiError(e) : "Impossible de charger les opérations. Tirez pour réessayer."
      );
    } finally { setRefreshing(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6 }}>{t("adminOps.agencyOps")}</TText>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
        {error ? (
          <View style={styles.empty}>
            <Ionicons name="alert-circle-outline" size={42} color={paybidColors.status.error} />
            <TText variant="caption" color={paybidColors.status.error} style={{ marginTop: 8, textAlign: "center" }}>{error}</TText>
          </View>
        ) : ops.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="people-outline" size={42} color={paybidColors.neutrals.textTertiary} />
            <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 8, textAlign: "center" }}>
              Aucune opération agence pour le moment.
            </TText>
          </View>
        ) : ops.map((op: any) => (
          <View key={op.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <TText weight="semiBold">{op.agent_name || "—"}</TText>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{MOVEMENT_LABELS[String(op.type || "").toLowerCase()] || String(op.type || "—").replace(/_/g, " ")} · {op.created_at?.slice(0, 16).replace("T", " ")}</TText>
            </View>
            {/* Les mouvements float portent amount_signed (pas amount) — afficher
                le signe + la vraie devise (XOF le plus souvent, pas EUR). */}
            <TText weight="extraBold" color={Number(op.amount_signed ?? op.amount ?? 0) >= 0 ? paybidColors.status.success : paybidColors.status.error}>
              {Number(op.amount_signed ?? op.amount ?? 0) >= 0 ? "+" : ""}{formatMoney(Math.abs(Number(op.amount_signed ?? op.amount ?? 0)), op.currency || "XOF")}
            </TText>
          </View>
        ))}
      </ScrollView>
      </WebShell>
    </SafeAreaView>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  empty: { alignItems: "center", padding: 40 },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 8, borderWidth: 1, borderColor: c.neutrals.border },
});
