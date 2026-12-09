import React, { useCallback, useState } from "react";
import { countryName } from "../../../src/utils/countryNames";
import { showToast } from "../../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useFocusEffect } from "expo-router";
import { Screen } from "../../../src/components/Screen";
import { TText } from "../../../src/components/TText";
import { Input } from "../../../src/components/Input";
import { Button } from "../../../src/components/Button";
import { api, apiError } from "../../../src/api";
import { colors, spacing, radii, themedStyles } from "../../../src/theme";
import { useThemedColors } from "../../../src/themeContext";
import { ccy } from "../../../src/utils/money";
import { localeTag } from "../../../src/i18n";
import { t, useLocale } from "../../../src/i18n";

export default function AdminUserDetail() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actBusy, setActBusy] = useState(false);
  const [tempPwd, setTempPwd] = useState<string | null>(null);
  // Crédit wallet inline
  const [creditAmount, setCreditAmount] = useState("");
  const [creditReason, setCreditReason] = useState("");
  const [creditLoading, setCreditLoading] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    setLoadError(null);
    try {
      const { data: d } = await api.get(`/admin/users/${id}`);
      setData(d);
    } catch (e: any) {
      setLoadError(apiError(e));
    }
    setRefreshing(false);
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const adminAction = async (fn: () => Promise<any>, okMsg: string) => {
    if (actBusy) return;
    setActBusy(true);
    try {
      await fn();
      showToast(okMsg, "success");
      load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setActBusy(false);
    }
  };

  const submitCredit = async () => {
    setCreditLoading(true);
    try {
      const delta = parseFloat(creditAmount.replace(",", "."));
      if (isNaN(delta) || delta === 0) throw new Error("Montant invalide");
      const { data } = await api.post("/admin-ops/wallet/adjust", {
        user_id: id,
        delta,
        reason: creditReason.trim() || "Ajustement admin console",
      });
      showToast(`Solde : ${data.old_balance} → ${data.new_balance} ${ccy(data.currency || "EUR")}`, "success");
      setCreditAmount(""); setCreditReason("");
      load();
    } catch (e: any) {
      showToast(apiError(e), "error");
    } finally {
      setCreditLoading(false);
    }
  };

  const u = data?.user;
  const agent = data?.agent;
  const wallet = data?.wallet;
  const stats = data?.stats;

  return (
    <Screen title={u ? u.full_name || u.email : "Utilisateur"} back>
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.primary.base} />}
        contentContainerStyle={{ paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {loadError && !data ? (
          <View style={{ alignItems: "center", paddingVertical: 40 }}>
            <Ionicons name="cloud-offline-outline" size={36} color={colors.neutrals.textTertiary} />
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>{loadError}</TText>
            <Button title={t("adminOps.retry")} variant="outline" onPress={load} style={{ marginTop: 12 }} />
          </View>
        ) : null}

        {u ? (
          <>
            {/* ===== Identité ===== */}
            <View style={styles.card}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <View style={styles.avatar}>
                  <TText weight="extraBold" color="white" style={{ fontSize: 18 }}>
                    {(u.full_name || u.email || "?").slice(0, 1).toUpperCase()}
                  </TText>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <TText variant="subtitle" weight="extraBold">{u.full_name || "—"}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{u.email}</TText>
                  <View style={[styles.roleChip, { backgroundColor: colors.overlays.primarySoft, alignSelf: "flex-start", marginTop: 4 }]}>
                    <TText variant="label" weight="extraBold" color={colors.primary.base}>{(u.role || "user").toUpperCase()}</TText>
                  </View>
                </View>
              </View>
              <View style={{ marginTop: spacing.md, gap: 3 }}>
                <KV l="Profile ID" v={u.profile_id || "—"} colors={colors} />
                <KV l="Téléphone" v={u.phone || "—"} colors={colors} />
                <KV l="Ville / Pays" v={`${u.city || "—"}${u.country ? " (" + countryName(u.country) + ")" : ""}`} colors={colors} />
                <KV l="KYC" v={`${u.kyc_status || "—"} (Tier ${u.kyc_tier ?? 0})`} colors={colors} />
                <KV l="PIN configuré" v={u.has_pin ? "Oui" : "Non"} colors={colors} />
                <KV l={t("tpl.emailVerified")} v={u.email_verified ? "Oui" : "Non"} colors={colors} />
                <KV l="Téléphone vérifié" v={u.phone_verified ? "Oui" : "Non"} colors={colors} />
                <KV l="Suspendu" v={u.suspended ? "Oui" : "Non"} colors={colors} />
                <KV l={t("tpl.createdOn")} v={u.created_at ? new Date(u.created_at).toLocaleString(localeTag()) : "—"} colors={colors} />
              </View>
            </View>

            {/* ===== Profil agent (si agent) ===== */}
            {agent ? (
              <View style={styles.card}>
                <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 6 }}>Profil agent PAYBID</TText>
                <KV l="Zone" v={`${agent.city || "—"}${agent.country ? " (" + countryName(agent.country) + ")" : ""}`} colors={colors} />
                <KV l="Disponible" v={agent.available ? "Oui" : "Non"} colors={colors} />
                <KV l="Statut" v={agent.status || "—"} colors={colors} />
                <KV l="KYC tier" v={String(agent.kyc_tier ?? 0)} colors={colors} />
                <KV l="Note" v={`${agent.rating ?? 0}/5 (${agent.rating_count ?? 0} avis)`} colors={colors} />
                <KV l="Type" v={agent.agent_type || "own"} colors={colors} />
                <KV l="Agence" v={agent.legal_name || agent.agency_name || "—"} colors={colors} />
              </View>
            ) : null}

            {/* ===== Wallet & activité ===== */}
            <View style={styles.card}>
              <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 6 }}>{t("adminOps.walletActivity")}</TText>
              <KV l="Solde" v={wallet ? `${(wallet.balance ?? 0).toFixed(2)} ${ccy(wallet.currency || "EUR")}` : "—"} colors={colors} />
              {stats ? (
                <>
                  <KV l="Transferts envoyés" v={String(stats.transfers_sent ?? 0)} colors={colors} />
                  <KV l="Transferts terminés" v={String(stats.transfers_completed ?? 0)} colors={colors} />
                  <KV l="Litiges" v={String(stats.disputes ?? 0)} colors={colors} />
                </>
              ) : null}
            </View>

            {/* ===== Créditer / débiter le wallet ===== */}
            <View style={styles.card}>
              <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 6 }}>{t("adminOps.adjustBalance")}</TText>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Input label={t("adminOps.creditAmount")} value={creditAmount} onChangeText={setCreditAmount} keyboardType="decimal-pad" icon="cash-outline" placeholder={t("adminOps.amountPh")} />
                </View>
              </View>
              <Input label={t("adminOps.reasonLogged")} value={creditReason} onChangeText={setCreditReason} icon="create-outline" placeholder={t("adminOps.reasonExamplePh")} />
              <Button title="Appliquer l'ajustement" icon="checkmark" onPress={submitCredit} loading={creditLoading} disabled={!creditAmount.trim() || creditLoading} />
            </View>

            {/* ===== KYC ===== */}
            <View style={styles.card}>
              <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 8 }}>{t("adminOps.kycVerification")}</TText>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  title={`Valider (T${Math.min((u.kyc_tier ?? 0) + 1, 3)})`}
                  icon="shield-checkmark-outline"
                  loading={actBusy}
                  onPress={() => adminAction(
                    () => api.post("/admin-ops/kyc/update", { user_id: id, tier: Math.min((u.kyc_tier ?? 0) + 1, 3), status: "verified", reason: "Validation manuelle admin" }, { __silent: true } as any),
                    t("tpl.kycValidated")
                  )}
                  style={{ flex: 1, backgroundColor: colors.status.success }}
                />
                <Button
                  title="Rejeter"
                  icon="close-circle-outline"
                  loading={actBusy}
                  onPress={() => adminAction(
                    () => api.post("/admin-ops/kyc/update", { user_id: id, tier: u.kyc_tier ?? 0, status: "rejected", reason: "Rejet manuel admin" }, { __silent: true } as any),
                    t("tpl.kycRejected")
                  )}
                  variant="outline"
                  style={{ flex: 1 }}
                />
              </View>
            </View>

            {/* ===== Identifiants & sécurité ===== */}
            <View style={styles.card}>
              <TText variant="subtitle" weight="extraBold" style={{ marginBottom: 8 }}>{t("adminOps.credentialsSecurity")}</TText>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  title={t("adminOps.resetPin")}
                  icon="keypad-outline"
                  loading={actBusy}
                  onPress={() => adminAction(
                    () => api.post("/admin-ops/users/reset-pin", { user_id: id, reason: "Réinitialisation PIN depuis la console admin" }, { __silent: true } as any),
                    "PIN effacé — l'utilisateur devra en recréer un"
                  )}
                  variant="outline"
                  style={{ flex: 1 }}
                />
                <Button
                  title={t("adminOps.resetPwd")}
                  icon="key-outline"
                  loading={actBusy}
                  onPress={async () => {
                    if (actBusy) return;
                    setActBusy(true);
                    try {
                      const { data } = await api.post("/admin-ops/users/reset-password", { user_id: id, reason: "Réinitialisation mot de passe depuis la console admin" }, { __silent: true } as any);
                      setTempPwd(data.temporary_password || null);
                      showToast(t("adminOps.pwdResetDone"), "success");
                    } catch (e: any) {
                      showToast(apiError(e), "error");
                    } finally {
                      setActBusy(false);
                    }
                  }}
                  variant="outline"
                  style={{ flex: 1 }}
                />
              </View>
              {tempPwd ? (
                <View style={[styles.tempPwdBox, { backgroundColor: colors.overlays.goldSoft, borderColor: colors.neutrals.border }]}>
                  <TText variant="caption" weight="extraBold" color={colors.primary.base}>{t("adminOps.tempPwd")}</TText>
                  <TText weight="extraBold" style={{ fontSize: 18, letterSpacing: 1, marginTop: 4 }} selectable>{tempPwd}</TText>
                </View>
              ) : null}
            </View>

            {/* ===== Suspension ===== */}
            <Button
              title={u.suspended ? t("tpl.reactivateAccount") : "Suspendre le compte"}
              icon={u.suspended ? "play-circle-outline" : "pause-circle-outline"}
              loading={actBusy}
              onPress={() => adminAction(
                () => api.post("/admin-ops/user/update", { user_id: id, suspended: !u.suspended, reason: "Action admin console" }, { __silent: true } as any),
                u.suspended ? t("tpl.accountReactivated") : "Compte suspendu"
              )}
              variant={u.suspended ? "outline" : undefined}
              style={u.suspended ? undefined : { backgroundColor: colors.status.error }}
            />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function KV({ l, v, colors }: { l: string; v: string; colors: any }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
      <TText variant="caption" color={colors.neutrals.textSecondary}>{l}</TText>
      <TText variant="caption" weight="bold">{v}</TText>
    </View>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  card: { backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, padding: spacing.md, marginBottom: spacing.md },
  avatar: { width: 52, height: 52, borderRadius: radii.full, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  roleChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
  tempPwdBox: { borderRadius: radii.lg, padding: spacing.md, borderWidth: 1, marginTop: spacing.md },
})));
