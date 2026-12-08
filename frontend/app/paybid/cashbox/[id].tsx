/**
 * /paybid/cashbox/[id].tsx — Détail d'un guichet (super-agent only).
 *
 * v02 — compte commun d'agence : le solde n'est plus affiché par guichet
 * (la caisse est unique et partagée). Cette vue montre l'identité du
 * guichetier et UNIQUEMENT ses propres opérations, pour la traçabilité.
 */
import React, { useCallback, useEffect, useState } from "react";
import { countryName } from "../../../src/utils/countryNames";
import { View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { api, apiError } from "../../../src/api";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney } from "../../../src/utils/money";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { t, useLocale } from "../../../src/i18n";
import WebShell from "../../../src/components/WebShell";

const MOVEMENT_LABELS: Record<string, string> = {
  declare: "Déclaration d'espèces", cashin: "Encaissement", cashout: "Paiement transfert",
  payout: "Remise bénéficiaire", recharge: "Recharge", replenishment: "Réapprovisionnement",
  settlement: "Règlement siège", commission: "Commission", transfer: "Transfert",
  agency_cashin: "Encaissement", agency_cashout: "Paiement transfert",
};

export default function CashboxDetail() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    setErr(null);
    try {
      const r = await api.get(`/agent/agency/cashboxes/${id}`);
      setData(r.data);
    } catch (e: any) {
      setErr(e?.response ? apiError(e) : t("paybidCashbox.loadError"));
    } finally { setRefreshing(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const cb = data?.cashbox;
  const movements = data?.movements || [];
  const currency = data?.floats?.[0]?.currency || "XOF";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }} edges={["top", "left", "right", "bottom"]}>
      <WebShell background={paybidColors.neutrals.background}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={paybidColors.neutrals.textPrimary} />
        </TouchableOpacity>
        <TText variant="title" weight="extraBold" style={{ marginLeft: 6, flex: 1 }} numberOfLines={1}>
          {cb ? (cb.full_name || t("paybidCashbox.counterId", { id: id?.slice(-4).toUpperCase() })) : t("paybidCashbox.counter")}
        </TText>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
        {err ? (
          <View style={styles.errorBox}><TText color={paybidColors.status.error}>{err}</TText></View>
        ) : !cb ? (
          <View style={styles.empty}><TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("common.loading")}</TText></View>
        ) : (
          <>
            {/* Identité du guichet — compte commun, solde affiché dans Gestion */}
            <View style={[styles.balanceCard, { backgroundColor: "#54280f" }]}>
              <TText variant="caption" weight="bold" color="rgba(255,255,255,0.78)" style={{ letterSpacing: 1 }}>{t("paybidCashbox.counterUpper")}</TText>
              <TText weight="extraBold" color="white" style={{ fontSize: 20, marginTop: 4 }} adjustsFontSizeToFit numberOfLines={1}>
                {cb.full_name || "—"}
              </TText>
              <TText variant="caption" color="rgba(255,255,255,0.78)" style={{ marginTop: 4 }}>
                {cb.available ? t("paybidCashbox.online") : t("paybidCashbox.offline")} · {cb.city || "—"} · ID {cb.profile_id || cb.id?.slice(-8)}
              </TText>
              <TText variant="caption" color="rgba(255,255,255,0.65)" style={{ marginTop: 8 }}>
                {t("paybidCashbox.sharedNote")}
              </TText>
            </View>

            {/* Infos */}
            <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>{t("paybidCashbox.info")}</TText>
            <View style={styles.card}>
              <Info label={t("paybidCashbox.manager")} value={cb.full_name || "—"} />
              <Info label={t("paybidCashbox.profileId")} value={cb.profile_id || cb.id} />
              <Info label={t("paybidCashbox.city")} value={cb.city || "—"} />
              <Info label={t("paybidCashbox.country")} value={countryName(cb.country) || "—"} />
              <Info label={t("paybidCashbox.phone")} value={cb.phone || "—"} />
              <Info label={t("paybidCashbox.email")} value={cb.email || "—"} last />
            </View>

            {/* Opérations du guichet (compte commun — attribution pour traçabilité) */}
            <TText variant="body" weight="extraBold" style={{ marginTop: spacing.lg, marginBottom: 8 }}>
              {t("paybidCashbox.operations")} ({movements.length})
            </TText>
            {movements.length === 0 ? (
              <View style={styles.empty}><TText variant="caption" color={paybidColors.neutrals.textTertiary}>{t("paybidCashbox.noMovements")}</TText></View>
            ) : movements.map((m: any) => {
              const sign = Number(m.amount_signed || m.amount || 0);
              return (
                <View key={m.id} style={styles.movRow}>
                  <View style={[styles.movIcon, { backgroundColor: sign >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
                    <Ionicons name={sign >= 0 ? "arrow-down" : "arrow-up"} size={16} color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <TText weight="semiBold" style={{ fontSize: 13 }}>
                      {MOVEMENT_LABELS[String(m.type || "").toLowerCase()] || String(m.type || "—").replace(/_/g, " ")}
                    </TText>
                    <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                      {m.created_at?.slice(0, 16).replace("T", " ")}
                    </TText>
                  </View>
                  <TText weight="extraBold" color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} style={{ fontSize: 12 }}>
                    {sign >= 0 ? "+" : ""}{formatMoney(Math.abs(sign), m.currency || currency)}
                  </TText>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
      </WebShell>
    </SafeAreaView>
  );
}

function Info({ label, value, last }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (

    <View style={[styles.infoRow, !last && styles.infoBorder]}>
      <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{label}</TText>
      <TText weight="semiBold" style={{ marginLeft: 8, textAlign: "right", flex: 1 }} numberOfLines={2}>{value}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: 0 },
  backBtn: { padding: 6 },
  balanceCard: { padding: spacing.lg, borderRadius: radii.xxl },
  card: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, overflow: "hidden" },
  infoRow: { flexDirection: "row", padding: 14, alignItems: "center" },
  infoBorder: { borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  movRow: { flexDirection: "row", alignItems: "center", padding: 10, backgroundColor: c.neutrals.surface, borderRadius: radii.lg, marginBottom: 6, borderWidth: 1, borderColor: c.neutrals.border },
  movIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", padding: 24 },
  errorBox: { padding: 16, borderRadius: radii.lg, backgroundColor: c.overlays.errorSoft, borderWidth: 1, borderColor: c.status.error },
});
