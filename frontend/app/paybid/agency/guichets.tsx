/**
 * /paybid/agency/guichets.tsx — Gestion des guichets de l'agence (PAYBID).
 *
 * Accès : responsable (super_agent) + contrôleur (lecture seule).
 * - Liste des guichets avec caisse propre et activité du jour
 * - Création d'un guichet + compte collaborateur (responsable uniquement)
 * - Monitoring temps réel des opérations de tous les guichets
 */
import React, { useCallback, useState } from "react";
import { t, useLocale } from "../../../src/i18n";
import {
  View, StyleSheet, ScrollView, RefreshControl, TouchableOpacity,
  TextInput, KeyboardAvoidingView, Platform, Switch,
} from "react-native";
import { showToast } from "../../../src/toastBus";
import { useThemedPaybidColors } from "../../../src/themeContext";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { goBack } from "../../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../../src/components/TText";
import { api, apiError } from "../../../src/api";
import { useAuth } from "../../../src/store";
import { paybidColors } from "../../../src/paybidTheme";
import { spacing, radii } from "../../../src/theme";
import { formatMoney } from "../../../src/utils/money";
import WebShell from "../../../src/components/WebShell";

type Guichet = {
  id: string; label: string; full_name?: string; profile_id?: string;
  city?: string; available: boolean; active?: boolean;
  balance: number; currency: string; today_in: number; today_out: number;
};

const MOVEMENT_LABELS: Record<string, string> = {
  declare: "Déclaration d'espèces", cashin: "Encaissement", cashout: "Paiement transfert",
  payout: "Remise bénéficiaire", recharge: "Recharge", replenishment: "Réapprovisionnement",
  settlement: "Règlement siège", commission: "Commission", transfer: "Transfert",
  agency_cashin: "Encaissement", agency_cashout: "Paiement transfert",
};

export default function AgencyGuichets() {
  useLocale((st) => st.locale);
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const [guichets, setGuichets] = useState<Guichet[]>([]);
  const [operations, setOperations] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ label: "", full_name: "", email: "", phone: "", password: "" });

  const [agentType, setAgentType] = useState((user as any)?.agent_type || "");
  const [agencyName, setAgencyName] = useState<string>("");
  const [toggling, setToggling] = useState<Set<string>>(new Set());
  const canCreate = ["super_agent", "agency"].includes(agentType);
  // PATCH /agent/guichets/{id} : backend réservé strictement au super_agent
  const canToggle = agentType === "super_agent";

  const toggleService = async (g: Guichet) => {
    if (toggling.has(g.id)) return;
    const next = !g.available;
    setToggling((s) => new Set(s).add(g.id));
    // Optimiste — rollback si le serveur refuse
    setGuichets((gs) => gs.map((x) => x.id === g.id ? { ...x, available: next } : x));
    try {
      await api.patch(`/agent/guichets/${g.id}`, { available: next });
      showToast(next ? `${g.full_name || g.label} remis en service` : `${g.full_name || g.label} mis hors service`, "success");
    } catch (e: any) {
      setGuichets((gs) => gs.map((x) => x.id === g.id ? { ...x, available: !next } : x));
      showToast(apiError(e), "error");
    } finally {
      setToggling((s) => { const n = new Set(s); n.delete(g.id); return n; });
    }
  };

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadError(null);
    try {
      const [g, m, me] = await Promise.all([
        api.get("/agent/guichets"),
        api.get("/agent/agency/monitor?limit=30"),
        api.get("/agent/me", { __silent: true } as any),
      ]);
      setAgentType(me.data?.agent?.agent_type || "");
      const ag = me.data?.agent;
      setAgencyName([ag?.agency_name, ag?.city].filter(Boolean).join(" · "));
      setForbidden(false);
      setGuichets(g.data?.items || []);
      setOperations(m.data?.operations || []);
    } catch (e: any) {
      const code = e?.response?.status;
      if (code === 403) setForbidden(true);
      setLoadError(e?.response ? apiError(e) : "Impossible de charger les collaborateurs.");
    } finally {
      setRefreshing(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const createGuichet = async () => {
    if (!form.label.trim() || !form.full_name.trim() || !form.email.trim() || !form.password) {
      showToast(t("pbOps.guichetRequired"), "error");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      showToast(t("pbOps.invalidEmailFormat"), "error");
      return;
    }
    if (form.password.length < 8) {
      showToast(t("pbOps.pwdTooShortFin"), "error");
      return;
    }
    setSubmitting(true);
    try {
      await api.post("/agent/guichets", {
        label: form.label.trim(),
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      showToast(t("pbOps.collabCreated", { label: form.label, email: form.email.trim() }), "success");
      setForm({ label: "", full_name: "", email: "", phone: "", password: "" });
      setShowForm(false);
      await load();
    } catch (e: any) {
      showToast(e?.response ? apiError(e) : "Création impossible.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (forbidden) return (
    <SafeAreaView edges={["top", "bottom"]} style={styles.center}>
      <Ionicons name="lock-closed-outline" size={40} color={paybidColors.neutrals.textTertiary} />
      <TText variant="caption" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 10, paddingHorizontal: 30 }}>
        {loadError || "Réservé au responsable et au contrôleur de l'agence."}
      </TText>
      <TouchableOpacity onPress={() => goBack(router)} style={styles.backBtn}>
        <TText variant="caption" weight="extraBold" color="white">Retour</TText>
      </TouchableOpacity>
    </SafeAreaView>
  );

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1, backgroundColor: paybidColors.neutrals.background }}>
      <WebShell background={paybidColors.neutrals.background}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={"padding"}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={20} color={paybidColors.neutrals.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <TText variant="subtitle" weight="extraBold">Collaborateurs</TText>
            {agencyName ? <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{agencyName}</TText> : null}
          </View>
        </View>

        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={paybidColors.primary.base} />}
          contentContainerStyle={{ padding: spacing.lg, paddingTop: 0 }}
          keyboardShouldPersistTaps="handled"
        >
          {loadError && !forbidden ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color={paybidColors.status.error} />
              <TText variant="caption" color={paybidColors.status.error} style={{ flex: 1, marginLeft: 8 }}>{loadError}</TText>
            </View>
          ) : null}

          {/* ── Formulaire de création (responsable) ── */}
          {showForm && canCreate ? (
            <View style={styles.formCard}>
              <TText weight="extraBold" style={{ marginBottom: 10 }}>Nouveau compte collaborateur</TText>
              <Field label={t("pbOps.accountLabel")} value={form.label} onChange={(v: string) => setForm({ ...form, label: v })} placeholder="Caisse principale" />
              <Field label={t("pbOps.collabName")} value={form.full_name} onChange={(v: string) => setForm({ ...form, full_name: v })} placeholder={t("pbOps.firstLastName")} />
              <Field label="Email" value={form.email} onChange={(v: string) => setForm({ ...form, email: v })} placeholder="collaborateur@agence.com" keyboardType="email-address" autoCapitalize="none" />
              <Field label={t("acct.phoneOptional")} value={form.phone} onChange={(v: string) => setForm({ ...form, phone: v })} placeholder="+221…" keyboardType="phone-pad" />
              <Field label={t("pbOps.passwordMin8")} value={form.password} onChange={(v: string) => setForm({ ...form, password: v })} placeholder="••••••••" secureTextEntry />
              <TouchableOpacity testID="guichet-create-submit" onPress={createGuichet} disabled={submitting} style={[styles.submitBtn, submitting && { opacity: 0.6 }]}>
                <TText weight="extraBold" color="white">{submitting ? "Création…" : t("tpl.createCollaboratorAccount")}</TText>
              </TouchableOpacity>
              <TText variant="label" color={paybidColors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>
                Le collaborateur se connecte avec son propre compte — il ne voit que sa caisse et ses opérations.
              </TText>
            </View>
          ) : null}

          {/* ── Carte récap marron (maquette : guichets de l'agence) ── */}
          {guichets.length > 0 ? (
            <View style={styles.heroCard}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <TText variant="label" color="rgba(255,255,255,0.65)">{t("clean.agencyCounters")}</TText>
                <View style={{ flexDirection: "row" }}>
                  {guichets.slice(0, 3).map((g, i) => (
                    <View key={g.id} style={[styles.miniAvatar, i > 0 && { marginLeft: -10 }]}>
                      <TText variant="label" weight="extraBold" color={paybidColors.accent.dark}>
                        {(g.full_name || g.label || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                      </TText>
                    </View>
                  ))}
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "baseline", marginTop: 8 }}>
                <TText serif weight="extraBold" color="white" style={{ fontSize: 30 }}>
                  {guichets.filter((g) => g.available).length}/{guichets.length}
                </TText>
                <TText variant="caption" weight="bold" color={paybidColors.primary.light} style={{ marginLeft: 8 }}>{t("pbOps.activeOnField")}</TText>
              </View>
              <TText variant="label" color="rgba(255,255,255,0.7)" style={{ marginTop: 6 }}>
                Tous les agents partagent la caisse agence commune{guichets[0] ? ` (${formatMoney(guichets.reduce((s, g) => s + Number(g.balance || 0), 0), guichets[0].currency)})` : ""}.
              </TText>
            </View>
          ) : null}

          {/* ── Liste des guichets ── */}
          {guichets.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="cube-outline" size={32} color={paybidColors.neutrals.textTertiary} />
              <TText variant="caption" color={paybidColors.neutrals.textSecondary} style={{ marginTop: 6 }} align="center">
                Aucun compte collaborateur.{canCreate ? " Touchez + pour en créer un." : ""}
              </TText>
            </View>
          ) : (
            guichets.map((g) => (
              <View key={g.id} style={styles.guichetCard}>
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  {/* Avatar initiales (maquette) */}
                  <View style={[styles.guichetIcon, { backgroundColor: g.available ? paybidColors.overlays.primarySoft : paybidColors.neutrals.border }]}>
                    <TText weight="extraBold" color={g.available ? paybidColors.primary.base : paybidColors.neutrals.textTertiary}>
                      {(g.full_name || g.label || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                    </TText>
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <TText weight="extraBold" style={{ fontSize: 14 }}>{g.full_name || g.label}</TText>
                    <TText variant="caption" color={paybidColors.neutrals.textSecondary} numberOfLines={1}>
                      {g.label}{g.profile_id ? ` · @${g.profile_id}` : ""}
                    </TText>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <TText weight="extraBold" color={paybidColors.accent.base} style={{ fontSize: 15 }}>
                      {formatMoney(g.balance, g.currency)}
                    </TText>
                    <TText variant="label" color={paybidColors.neutrals.textTertiary}>caisse</TText>
                  </View>
                </View>
                <View style={styles.guichetStats}>
                  <View style={[styles.stateChip, { backgroundColor: g.active === false ? paybidColors.overlays.errorSoft : paybidColors.overlays.primarySoft }]}>
                    <TText variant="label" weight="extraBold" color={g.active === false ? paybidColors.status.error : paybidColors.accent.base}>
                      {g.active === false ? "En pause" : g.available ? "En service" : "Hors ligne"}
                    </TText>
                  </View>
                  {canToggle ? (
                    <View style={{ flexDirection: "row", alignItems: "center", marginLeft: 10 }}>
                      <TText variant="label" color={paybidColors.neutrals.textSecondary} style={{ marginRight: 4 }}>Service</TText>
                      <Switch
                        testID={`guichet-toggle-${g.id}`}
                        value={!!g.available}
                        disabled={toggling.has(g.id)}
                        onValueChange={() => toggleService(g)}
                        trackColor={{ false: paybidColors.neutrals.border, true: paybidColors.status.success }}
                        thumbColor="white"
                      />
                    </View>
                  ) : null}
                  <TText variant="label" color={paybidColors.neutrals.textTertiary} style={{ marginLeft: "auto" }}>
                    {t("tpl.guichetDay", { in: formatMoney(g.today_in, g.currency), out: formatMoney(g.today_out, g.currency) })}
                  </TText>
                </View>
              </View>
            ))
          )}

          {/* ── CTA inviter (maquette : pilule marron en bas) ── */}
          {canCreate ? (
            <TouchableOpacity style={styles.inviteBtn} onPress={() => setShowForm((v) => !v)} activeOpacity={0.85}>
              <Ionicons name="person-add-outline" size={18} color="white" />
              <TText variant="body" weight="extraBold" color="white" style={{ marginLeft: 8 }}>
                {showForm ? "Fermer le formulaire" : "Inviter un agent"}
              </TText>
            </TouchableOpacity>
          ) : null}

          {/* ── Monitoring temps réel ── */}
          <TText variant="body" weight="extraBold" style={{ marginTop: spacing.xl, marginBottom: 8 }}>
            Opérations en temps réel
          </TText>
          {operations.length === 0 ? (
            <View style={styles.empty}>
              <TText variant="caption" color={paybidColors.neutrals.textSecondary}>{t("pbOps.noCollabOps")}</TText>
            </View>
          ) : (
            operations.slice(0, 15).map((m: any) => {
              const sign = Number(m.amount_signed || 0);
              return (
                <View key={m.id || `${m.created_at}-${m.type}`} style={styles.opRow}>
                  <View style={[styles.opIcon, { backgroundColor: sign >= 0 ? paybidColors.overlays.successSoft : paybidColors.overlays.errorSoft }]}>
                    <Ionicons name={sign >= 0 ? "arrow-down" : "arrow-up"} size={14} color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <TText weight="semiBold" style={{ fontSize: 12 }}>
                      {MOVEMENT_LABELS[String(m.type || "").toLowerCase()] || String(m.type || "—").replace(/_/g, " ")} · {m.guichet_label || "—"}
                    </TText>
                    <TText variant="caption" color={paybidColors.neutrals.textSecondary}>
                      {m.created_at ? new Date(m.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : ""}
                    </TText>
                  </View>
                  <TText weight="extraBold" color={sign >= 0 ? paybidColors.status.success : paybidColors.status.error} style={{ fontSize: 12 }}>
                    {sign >= 0 ? "+" : ""}{formatMoney(Math.abs(sign), m.currency || "XOF")}
                  </TText>
                </View>
              );
            })
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      </WebShell>
    </SafeAreaView>
  );
}

function Field({ label, ...props }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (

    <View style={{ marginBottom: 10 }}>
      <TText variant="label" weight="bold" color={paybidColors.neutrals.textSecondary} style={{ marginBottom: 4 }}>{label}</TText>
      <TextInput
        style={styles.input}
        placeholderTextColor={paybidColors.neutrals.textTertiary}
        {...props}
      />
    </View>
  );
}

function Chip({ icon, color, label }: any) {
  const paybidColors = useThemedPaybidColors();
  const styles = makeStyles(paybidColors);
  return (

    <View style={[styles.chip, { backgroundColor: color + "14" }]}>
      <Ionicons name={icon} size={11} color={color} />
      <TText variant="label" weight="bold" color={color} style={{ marginLeft: 4 }}>{label}</TText>
    </View>
  );
}

const makeStyles = (c: typeof paybidColors) => StyleSheet.create({
  center: { flex: 1, backgroundColor: c.neutrals.background, justifyContent: "center", alignItems: "center" },
  backBtn: { marginTop: 16, paddingVertical: 10, paddingHorizontal: 24, borderRadius: 999, backgroundColor: c.primary.base },
  header: { flexDirection: "row", alignItems: "center", padding: spacing.lg, paddingBottom: spacing.md },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.neutrals.surface, borderWidth: 1, borderColor: c.neutrals.border, alignItems: "center", justifyContent: "center" },
  addBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.accent.base, alignItems: "center", justifyContent: "center" },
  heroCard: { backgroundColor: c.accent.base, borderRadius: radii.xxl, padding: spacing.lg, marginBottom: 14 },
  miniAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: c.primary.base, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.accent.base },
  inviteBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", backgroundColor: c.accent.base, borderRadius: radii.full, paddingHorizontal: 26, paddingVertical: 13, marginTop: 6 },
  errorBox: { flexDirection: "row", alignItems: "center", backgroundColor: c.overlays.errorSoft, borderRadius: radii.md, padding: 10, marginBottom: 12 },
  formCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: 14, marginBottom: 14 },
  input: { backgroundColor: c.neutrals.background, borderRadius: radii.md, borderWidth: 1, borderColor: c.neutrals.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: c.neutrals.textPrimary },
  submitBtn: { marginTop: 4, backgroundColor: c.primary.base, borderRadius: radii.md, paddingVertical: 12, alignItems: "center" },
  empty: { alignItems: "center", padding: spacing.lg, backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border },
  guichetCard: { backgroundColor: c.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: c.neutrals.border, padding: 12, marginBottom: 10 },
  guichetIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  guichetStats: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" },
  chip: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  stateChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, marginLeft: "auto" },
  opRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.neutrals.border },
  opIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
