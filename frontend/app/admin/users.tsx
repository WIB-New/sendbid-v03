import React, { useEffect, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { showToast } from "../../src/toastBus";
import { View, StyleSheet, TouchableOpacity, RefreshControl, FlatList, TextInput } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { api, apiError } from "../../src/api";
import { colors, spacing, radii, themedStyles } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
export default function AdminUsers() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    setRefreshing(true);
    try {
      const params: any = { limit: 100 };
      if (search.trim().length >= 2) params.search = search.trim();
      const { data } = await api.get("/admin/users", { params, __silent: true } as any);
      setItems(data.items || []);
    } catch (e: any) { showToast(apiError(e), "error"); }
    setRefreshing(false);
  };
  useEffect(() => { load(); }, []);

  return (
    <Screen title="Utilisateurs" back scroll={false}>
      <View style={styles.searchRow}>
        <Ionicons name="search" size={18} color={colors.neutrals.textSecondary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={load}
          placeholder={t("adminOps.searchUsersPh")}
          placeholderTextColor={colors.neutrals.textTertiary}
          style={styles.searchInput}
          returnKeyType="search"
        />
        <TouchableOpacity onPress={load} style={styles.searchBtn}><TText color="white" weight="bold">OK</TText></TouchableOpacity>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={<View style={{ alignItems: "center", padding: spacing.xxxl }}><TText color={colors.neutrals.textSecondary}>{t("clean.noUser")}</TText></View>}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => router.push(`/admin/user/${item.id}` as any)} style={styles.row}>
            <View style={styles.avatar}><Ionicons name="person" size={18} color="white" /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <TText weight="semiBold">{item.full_name || "—"}</TText>
              <TText variant="caption" color={colors.neutrals.textSecondary}>{item.email} · {item.phone || "—"}</TText>
              <TText variant="label" color={colors.neutrals.textTertiary}>
                ID {item.profile_id || "—"} · KYC {item.kyc_status || "—"} · Tier {item.kyc_tier ?? 0}
              </TText>
            </View>
            <View style={[styles.roleChip, { backgroundColor: colors.overlays.primarySoft }]}>
              <TText variant="label" weight="bold" color={colors.primary.base}>{(item.role || "user").toUpperCase()}</TText>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.neutrals.textTertiary} style={{ marginLeft: 6 }} />
          </TouchableOpacity>
        )}
      />
    </Screen>
  );
}

const styles = themedStyles(() => StyleSheet.create(({
  searchRow: { flexDirection: "row", alignItems: "center", backgroundColor: colors.neutrals.surface, borderRadius: radii.full, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: spacing.md },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, color: colors.neutrals.textPrimary },
  searchBtn: { backgroundColor: colors.primary.base, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full },
  row: { flexDirection: "row", alignItems: "center", padding: 12, backgroundColor: colors.neutrals.surface, borderRadius: radii.xl, borderWidth: 1, borderColor: colors.neutrals.border, marginBottom: 8 },
  avatar: { width: 40, height: 40, borderRadius: radii.full, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" },
  roleChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.full },
})));
