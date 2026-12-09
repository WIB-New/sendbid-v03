import React, { useEffect, useState } from "react";
import { View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { api } from "../../src/api";
import { useAuth } from "../../src/store";
import { spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { useLocale } from "../../src/i18n";

const STATUS_META: Record<string, { color: string; icon: string; label: string }> = {
  ok: { color: "#10B981", icon: "checkmark-circle", label: "Opérationnel" },
  error: { color: "#EF4444", icon: "close-circle", label: "En erreur" },
  unconfigured: { color: "#F59E0B", icon: "alert-circle", label: "Non configuré" },
};

const CAT_ICONS: Record<string, string> = {
  "Paiements": "card",
  "Communication": "chatbubbles",
  "Vérification": "shield-checkmark",
  "Localisation": "map",
  "Taux de change": "trending-up",
  "Notifications": "notifications",
};

export default function AdminApis() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (user && user.role !== "super_admin" && user.role !== "admin") router.replace("/welcome");
  }, [user]);

  const load = async () => {
    setLoading(true); setErr(null);
    try {
      const r = await api.get("/admin/apis/status");
      setData(r.data);
    } catch (e: any) {
      setErr(e?.response?.data?.detail || "Vérification impossible");
    } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const grouped: Record<string, any[]> = {};
  for (const s of data?.services || []) {
    (grouped[s.category] = grouped[s.category] || []).push(s);
  }

  return (
    <LinearGradient colors={["#0A1338", "#022a6b", "#070C24"]} style={{ flex: 1 }}>
      <Screen title="APIs externes" back scroll={false}>
        <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxxl }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.sm, marginBottom: spacing.md }}>
            <TText variant="caption" color="rgba(255,255,255,0.75)" style={{ flex: 1 }}>
              {data ? `${data.ok}/${data.total} services opérationnels · ${new Date(data.checked_at).toLocaleTimeString()}` : "Sondage des services en cours…"}
            </TText>
            <TouchableOpacity testID="apis-refresh" onPress={load} disabled={loading}
              style={[styles.refresh, { borderColor: colors.neutrals.border }]}>
              {loading ? <ActivityIndicator size="small" color="white" /> : <Ionicons name="refresh" size={16} color="white" />}
            </TouchableOpacity>
          </View>

          {err ? (
            <View style={[styles.errBox]}>
              <Ionicons name="alert-circle" size={18} color="#EF4444" />
              <TText variant="caption" color="white" style={{ marginLeft: 8, flex: 1 }}>{err}</TText>
            </View>
          ) : null}

          {!data && loading ? <ActivityIndicator color="white" style={{ marginTop: spacing.xl }} /> : null}

          {Object.entries(grouped).map(([cat, services]) => (
            <View key={cat} style={{ marginBottom: spacing.md }}>
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
                <Ionicons name={(CAT_ICONS[cat] || "apps") as any} size={14} color="rgba(255,255,255,0.6)" />
                <TText variant="label" weight="extraBold" color="rgba(255,255,255,0.7)" style={{ marginLeft: 6, letterSpacing: 1 }}>{cat.toUpperCase()}</TText>
              </View>
              {services.map((s: any) => {
                const meta = STATUS_META[s.status] || STATUS_META.unconfigured;
                return (
                  <View key={s.key} testID={`api-${s.key}`}
                    style={[styles.row, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
                    <Ionicons name={meta.icon as any} size={20} color={meta.color} />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <TText variant="body" weight="extraBold">{s.name}</TText>
                      <TText variant="caption" color={colors.neutrals.textSecondary}>{s.detail}</TText>
                    </View>
                    <View style={[styles.badge, { backgroundColor: meta.color + "22" }]}>
                      <TText variant="caption" weight="bold" color={meta.color}>{meta.label}</TText>
                    </View>
                  </View>
                );
              })}
            </View>
          ))}

          {data ? (
            <TText variant="caption" color="rgba(255,255,255,0.5)" style={{ marginTop: spacing.sm }}>
              La config carte/MoMo se gère dans « Moyens de paiement ». Les autres credentials sont dans les variables d'environnement (Dokploy).
            </TText>
          ) : null}
        </ScrollView>
      </Screen>
    </LinearGradient>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  refresh: { width: 34, height: 34, borderRadius: radii.full, borderWidth: 1.5, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  errBox: { flexDirection: "row", alignItems: "center", backgroundColor: "#EF444422", padding: spacing.md, borderRadius: radii.lg, marginBottom: spacing.md, borderWidth: 1, borderColor: "#EF4444" },
  row: { flexDirection: "row", alignItems: "center", padding: spacing.md, borderRadius: radii.xl, borderWidth: 1, marginBottom: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.full },
}));
