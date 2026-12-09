import React, { useCallback, useState } from "react";
import { t, useLocale } from "../src/i18n";
import { countryName } from "../src/utils/countryNames";
import { showToast } from "../src/toastBus";
import { confirmAction } from "../src/confirm";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { goBack } from "../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { fmtAmount, modeLabel } from "../src/txLabels";
import { ccy } from "../src/utils/money";
import { api, apiError } from "../src/api";
import { localeTag } from "../src/i18n";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
// Transferts programmés v4.0 — "33 Programmés" : header navy + liste calendaires + badge fréquence
const FREQ_LABEL: any = { weekly: "Hebdomadaire", monthly: "Mensuel", biweekly: "Bi-mensuel", once: "Une fois" };

export default function Scheduled() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [list, setList] = useState<any[]>([]);

  const load = useCallback(async () => {
    try { const r = await api.get("/scheduled-transfers"); setList(r.data || []); } catch {}
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const cancel = (s: any) => {
    const name = s.draft?.beneficiary?.full_name || "—";
    confirmAction(t("objUi.stop"), t("objUi.stopScheduledMsg", { name }), async () => {
      try { await api.delete(`/scheduled-transfers/${s.id}`); load(); } catch {}
    }, t("objUi.stop"));
  };

  const togglePause = async (s: any) => {
    try {
      await api.patch(`/scheduled-transfers/${s.id}`, { active: !s.active });
      load();
    } catch (e: any) { showToast(apiError(e), "error"); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: "#022a6b" }}>
      <LinearGradient colors={["#022a6b", "#022a6b"]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">{t("acct.scheduledTitle")}</TText>
            <TouchableOpacity onPress={() => router.push("/transfer/new" as any)} style={styles.iconBtn}>
              <Ionicons name="add" size={20} color="white" />
            </TouchableOpacity>
          </View>
          <View style={styles.heroBody}>
            <Ionicons name="calendar" size={36} color="white" />
            <TText variant="title" weight="extraBold" color="white" style={{ marginTop: 8 }}>
              {list.filter((s) => s.active).length} transfert{list.filter((s) => s.active).length > 1 ? "s" : ""} actif{list.filter((s) => s.active).length > 1 ? "s" : ""}
            </TText>
            <TText variant="caption" color="rgba(255,255,255,0.8)">{t("acct.scheduleSub")}</TText>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={styles.card} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false}>
        {list.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="calendar-outline" size={36} color={colors.neutrals.textTertiary} />
            <TText variant="body" weight="extraBold" style={{ marginTop: 10 }}>{t("acct.noScheduled")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 4, paddingHorizontal: spacing.lg }}>
              Programmez des envois récurrents pour aider votre famille chaque mois.
            </TText>
            <Button title={t("acct.createScheduled")} icon="add" onPress={() => router.push("/transfer/new" as any)} style={{ marginTop: spacing.lg, width: "100%" }} />
          </View>
        ) : list.map((s) => {
          const d = s.draft || {};
          const benName = d.beneficiary?.full_name || "Bénéficiaire";
          return (
          <View key={s.id} style={styles.sCard}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={styles.sAvatar}>
                <TText variant="body" weight="extraBold" color="white">{benName.charAt(0).toUpperCase()}</TText>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight="extraBold">{benName}</TText>
                <TText variant="label" color={colors.neutrals.textSecondary}>{countryName(d.destination_country)} · {modeLabel(d.delivery_mode)}</TText>
              </View>
              <View style={styles.freqChip}>
                <Ionicons name="sync" size={10} color={colors.primary.base} />
                <TText variant="label" weight="extraBold" color={colors.primary.base} style={{ marginLeft: 3 }}>
                  {FREQ_LABEL[s.recurrence] || s.recurrence || FREQ_LABEL.once}
                </TText>
              </View>
            </View>
            <View style={styles.sDivider} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <View>
                <TText variant="label" color={colors.neutrals.textTertiary}>PROCHAIN ENVOI</TText>
                <TText variant="caption" weight="extraBold">
                  {s.active && s.schedule_at ? new Date(s.schedule_at).toLocaleString(localeTag()) : "En pause"}
                </TText>
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <TText variant="label" color={colors.neutrals.textTertiary}>MONTANT</TText>
                <TText variant="body" weight="extraBold" color={colors.primary.base}>
                  {fmtAmount(Number(d.send_amount || 0), d.send_currency)} {ccy(d.send_currency || "EUR")}
                </TText>
              </View>
            </View>
            {s.last_error ? (
              <TText variant="label" color="#EF4444" style={{ marginTop: 6 }}>Dernier essai en échec : {String(s.last_error).slice(0, 120)}</TText>
            ) : null}
            <View style={{ flexDirection: "row", gap: 8, marginTop: spacing.md }}>
              <Button title={s.active ? "Pause" : "Reprendre"} icon={s.active ? "pause" : "play"} variant="outline" style={{ flex: 1 }} onPress={() => togglePause(s)} />
              <Button title={t("acct.stop")} icon="close" variant="ghost" style={{ flex: 1 }} textStyle={{ color: "#EF4444" } as any} onPress={() => cancel(s)} />
            </View>
          </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  heroBody: { alignItems: "center", marginTop: spacing.md },
  card: { flex: 1, backgroundColor: colors.neutrals.background, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  emptyBox: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.xl, alignItems: "center" },
  sCard: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md, marginBottom: 12 },
  sAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  freqChip: { flexDirection: "row", alignItems: "center", backgroundColor: colors.overlays.primarySoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.full },
  sDivider: { height: 1, backgroundColor: colors.neutrals.border, marginVertical: spacing.md },
})));
