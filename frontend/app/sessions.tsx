import React, { useEffect, useState } from "react";
import { t, useLocale, localeTag } from "../src/i18n";
import { confirmAction } from "../src/confirm";
import { showToast } from "../src/toastBus";
import { View, StyleSheet, TouchableOpacity, RefreshControl, ScrollView, Platform } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { api, apiError } from "../src/api";
import { useAuth } from "../src/store";
import { colors, spacing, radii, themedStyles } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
export default function Sessions() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const logout = useAuth((s) => s.logout);
  const [sessions, setSessions] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    setRefreshing(true);
    setErr(null);
    try {
      const { data } = await api.get("/sessions", { __silent: true } as any);
      setSessions(data || []);
    } catch (e: any) {
      setErr(apiError(e));
    } finally { setRefreshing(false); }
  };
  useEffect(() => { load(); }, []);

  const revokeOne = (id: string) => {
    confirmAction(t("sessions.revokeTitle"), t("sessions.revokeMsg"), async () => {
      try {
        await api.post("/sessions/revoke", { session_id: id }, { __silent: true } as any);
        showToast(t("acct.deviceDisconnected"), "success");
        await load();
      } catch (e: any) { showToast(apiError(e), "error"); }
    }, t("sessions.revokeCta"));
  };

  const logoutAll = () => {
    confirmAction(t("sessions.logoutAllTitle"), t("sessions.logoutAllMsg"), async () => {
      try {
        await api.post("/sessions/revoke-all", {}, { __silent: true } as any);
      } catch {
        showToast(t("acct.revokeFail"), "error");
      }
      try { await logout(); } catch {}
      // Sur web, force un reload pour effacer tout l'état mémoire.
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.replace("/welcome");
      } else {
        router.replace("/welcome");
      }
    });
  };

  const iconFor = (device?: string) => {
    if (!device) return "phone-portrait";
    const d = device.toLowerCase();
    if (d.includes("web") || d.includes("mac") || d.includes("windows") || d.includes("linux")) return "laptop";
    return "phone-portrait";
  };

  const fmt = (iso: string) => {
    try { return new Date(iso).toLocaleString(localeTag()); } catch { return iso; }
  };

  return (
    <Screen title={t("sessions.title")} back hero scroll={false}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />} contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
        <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
          {t("sessions.description")}
        </TText>
        {err ? <TText variant="caption" color={colors.status.error} style={{ marginBottom: 8 }}>{err}</TText> : null}

        {sessions.length === 0 && !refreshing ? (
          <View style={{ alignItems: "center", paddingVertical: spacing.xxxl }}>
            <Ionicons name="lock-closed-outline" size={40} color={colors.neutrals.textTertiary} />
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 8 }}>{t("sessions.none")}</TText>
          </View>
        ) : null}

        {sessions.map((s: any, i: number) => (
          <View key={s.id} style={[styles.row, i < sessions.length - 1 && { marginBottom: 8 }]}>
            <View style={[styles.icon, { backgroundColor: s.kind === "biometric" ? "rgba(139,92,246,0.18)" : colors.overlays.primarySoft }]}>
              <Ionicons name={iconFor(s.device)} size={20} color={s.kind === "biometric" ? "#8B5CF6" : colors.primary.base} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <TText variant="body" weight="semiBold" numberOfLines={1} style={{ flexShrink: 1 }}>{s.device || t("sessions.deviceUnknown")}</TText>
                {s.is_current ? (
                  <View style={styles.currentChip}>
                    <TText variant="label" weight="bold" color={colors.status.success}>{t("sessions.thisDevice")}</TText>
                  </View>
                ) : null}
              </View>
              <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={1}>
                {s.kind === "biometric" ? `${t("sessions.biometric")} • ` : s.kind === "register" ? `${t("sessions.register")} • ` : s.kind === "otp" ? `${t("sessions.otp")} • ` : ""}
                {s.ip || t("sessions.ipUnknown")} • {fmt(s.last_seen || s.created_at)}
              </TText>
            </View>
            <TouchableOpacity testID={`sess-revoke-${s.id}`} onPress={() => revokeOne(s.id)}>
              <Ionicons name="close-circle-outline" size={22} color="#EF4444" />
            </TouchableOpacity>
          </View>
        ))}

        <TouchableOpacity testID="sessions-logout-all" style={styles.logoutAllRow} onPress={logoutAll}>
          <View style={[styles.icon, { backgroundColor: "rgba(239,68,68,0.12)" }]}>
            <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="body" weight="semiBold" color="#EF4444">{t("acct.disconnectAll")}</TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginTop: 2 }}>{t("acct.closeSessions")}</TText>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
        </TouchableOpacity>
      </ScrollView>
    </Screen>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  row: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border },
  icon: { width: 40, height: 40, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  currentChip: { marginLeft: 8, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radii.full, backgroundColor: "rgba(16,185,129,0.12)" },
  dangerBox: { backgroundColor: "#FEF2F2", borderRadius: radii.xl, padding: spacing.md, marginTop: spacing.lg, borderWidth: 1, borderColor: "#FCA5A5" },
  dangerBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 14, backgroundColor: "#EF4444", borderRadius: radii.lg },
  logoutAllRow: { flexDirection: "row", alignItems: "center", padding: 14, marginTop: 8, backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border },
})));
