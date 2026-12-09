import React, { useCallback, useState } from "react";
import { t, useLocale } from "../src/i18n";
import { View, SectionList, StyleSheet, TouchableOpacity, RefreshControl } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import ConfirmModal from "../src/components/ConfirmModal";
import { TText } from "../src/components/TText";
import { showToast } from "../src/toastBus";
import { api } from "../src/api";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";

const TYPE_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  info: "information-circle-outline",
  success: "checkmark-circle-outline",
  warning: "alert-circle-outline",
  error: "close-circle-outline",
};
// Couleurs via le thème actif — SendBid garde sa palette, PayBid suit la sienne
// (marron/orange) automatiquement. Jamais d'hex en dur.
const typeColor = (type: string, c: typeof colors): string =>
  ({ info: c.status.info, success: c.status.success, warning: c.status.pending, error: c.status.error } as Record<string, string>)[type] || c.primary.base;

export default function Notifications() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();

  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    setLoadErr(null);
    try {
      const { data } = await api.get("/notifications", { params: { page: 1 } });
      if (data && typeof data === "object" && Array.isArray(data.items)) {
        setList(data.items);
        setPage(1);
        setHasMore(!!data.has_more);
      } else {
        setList(Array.isArray(data) ? data : []);
        setHasMore(false);
      }
    } catch (e: any) {
      setLoadErr(e?.response?.data?.detail || "Impossible de charger les notifications. Réessayez.");
    }
    setRefreshing(false);
  }, []);

  const loadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const { data } = await api.get("/notifications", { params: { page: page + 1 } });
      if (data?.items) {
        setList((prev) => [...prev, ...data.items]);
        setPage(page + 1);
        setHasMore(!!data.has_more);
      }
    } catch {}
    setLoadingMore(false);
  };

  const deleteNotif = async (id: string) => {
    setList((prev) => prev.filter((n) => n.id !== id));
    try { await api.delete(`/notifications/${id}`); } catch {}
  };

  const deleteAll = async () => {
    setConfirmClear(false);
    setList([]);
    try {
      await api.delete("/notifications");
      showToast(t("acct.notifsCleared"), "success");
    } catch { showToast(t("acct.clearFail"), "error"); }
  };

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const openDetail = (item: any) => {
    // Détail sur une page dédiée — navigation immédiate, le marquage « lu »
    // part en tâche de fond (un réseau lent ne doit pas geler le tap).
    if (!item.read) {
      api.post(`/notifications/${item.id}/read`, {}, { __silent: true } as any).catch(() => {});
    }
    router.push({ pathname: "/notification-detail", params: { n: JSON.stringify(item) } } as any);
  };

  const readAll = async () => {
    if (busy) return;
    setBusy(true);
    try { await api.post("/notifications/read-all"); load(); }
    catch (e: any) { setLoadErr(e?.response?.data?.detail || t("tpl.networkErrorRetry")); }
    finally { setBusy(false); }
  };

  const unreadCount = list.filter((n) => !n.read).length;

  // Groupement par jour façon maquette : AUJOURD'HUI / HIER / PLUS TÔT.
  const sections = React.useMemo(() => {
    const dayKey = (d: string) => {
      const dt = new Date(d);
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const that = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
      const diffDays = Math.round((today - that) / 86_400_000);
      return diffDays <= 0 ? "AUJOURD'HUI" : diffDays === 1 ? "HIER" : "PLUS TÔT";
    };
    const groups: Record<string, any[]> = {};
    for (const n of list) {
      const k = dayKey(n.created_at || new Date().toISOString());
      (groups[k] ||= []).push(n);
    }
    return ["AUJOURD'HUI", "HIER", "PLUS TÔT"].filter((k) => groups[k]?.length).map((k) => ({ title: k, data: groups[k] }));
  }, [list]);
  const fmtDate = (d: string) => {
    const dt = new Date(d);
    const diff = Date.now() - dt.getTime();
    if (diff < 60_000) return "À l'instant";
    if (diff < 3_600_000) return `Il y a ${Math.floor(diff / 60_000)} min`;
    if (diff < 86_400_000 && dt.getDate() === new Date().getDate()) {
      return `Aujourd'hui ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
    }
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${dt.getFullYear()}`;
  };

  return (
    <Screen
      title="Notifications"
      back
      scroll={false}
      right={
        <TouchableOpacity testID="notif-delete-all" onPress={() => setConfirmClear(true)} style={styles.headerCircle}>
          <Ionicons name="trash-outline" size={18} color={colors.status.error} />
        </TouchableOpacity>
      }
    >
      {/* Sous-en-tête façon maquette : compteur non lues + tout marquer comme lu */}
      <View style={styles.subHeader}>
        <TText variant="caption" color={colors.neutrals.textSecondary}>
          {unreadCount > 0 ? `${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : "Toutes lues"}
        </TText>
        <TouchableOpacity testID="notif-read-all" onPress={readAll} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Ionicons name="checkmark-done" size={15} color={colors.primary.base} />
          <TText variant="caption" weight="semiBold" color={colors.primary.base}>Tout marquer comme lu</TText>
        </TouchableOpacity>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        style={styles.card}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={styles.sectionHeader}>
            {section.title}
          </TText>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.neutrals.border, marginLeft: 52 }} />}
        ListEmptyComponent={
          <View style={{ alignItems: "center", paddingVertical: spacing.xxxl }}>
            <Ionicons name={loadErr ? "alert-circle-outline" : "notifications-off-outline"} size={40} color={loadErr ? colors.status.error : colors.neutrals.textTertiary} />
            <TText color={loadErr ? colors.status.error : colors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>{loadErr || "Aucune notification"}</TText>
            {loadErr ? (
              <TouchableOpacity onPress={load} style={{ marginTop: 10 }}>
                <TText weight="bold" color={colors.primary.base}>{t("acct.retry")}</TText>
              </TouchableOpacity>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const tint = typeColor(item.type, colors);
          return (
            <TouchableOpacity
              testID={`notif-${item.id}`}
              style={styles.row}
              onPress={() => openDetail(item)}
              activeOpacity={0.7}
            >
              <View style={[styles.icon, { backgroundColor: tint + "1A" }]}>
                <Ionicons name={TYPE_ICON[item.type] || "information-circle-outline"} size={20} color={tint} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText variant="body" weight={item.read ? "medium" : "bold"}>{item.title}</TText>
                <TText variant="caption" color={colors.neutrals.textSecondary} numberOfLines={2}>{item.body}</TText>
                <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 2 }}>
                  {fmtDate(item.created_at)}
                </TText>
              </View>
              {!item.read ? <View style={[styles.unreadDot, { backgroundColor: tint }]} /> : null}
              <TouchableOpacity testID={`notif-del-${item.id}`} onPress={() => deleteNotif(item.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.dismissCircle}>
                <Ionicons name="close" size={14} color={colors.neutrals.textTertiary} />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListFooterComponent={loadingMore ? (
          <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ padding: 12 }}>Chargement…</TText>
        ) : null}
      />

      <ConfirmModal
        visible={confirmClear}
        title={t("acct.clearNotifs")}
        message="Toutes vos notifications seront supprimées définitivement. Continuer ?"
        confirmLabel="Tout effacer"
        icon="trash-outline"
        danger
        onConfirm={deleteAll}
        onCancel={() => setConfirmClear(false)}
      />
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  subHeader: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 4, paddingBottom: 10,
  },
  headerCircle: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 1, borderColor: c.neutrals.border,
    alignItems: "center", justifyContent: "center",
    backgroundColor: c.neutrals.surface,
  },
  card: {
    backgroundColor: c.neutrals.surface,
    borderRadius: radii.xxl,
    borderWidth: 1, borderColor: c.neutrals.border,
    paddingHorizontal: spacing.md,
  },
  sectionHeader: {
    paddingTop: spacing.md, paddingBottom: 6, letterSpacing: 0.8,
    backgroundColor: c.neutrals.surface,
  },
  dismissCircle: {
    width: 26, height: 26, borderRadius: 13,
    borderWidth: 1, borderColor: c.neutrals.border,
    alignItems: "center", justifyContent: "center",
    marginLeft: 6,
  },
  row: {
    flexDirection: "row", alignItems: "center",
    paddingVertical: 12,
  },
  unreadDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8, alignSelf: "center" },
  icon: {
    width: 40, height: 40, borderRadius: radii.full,
    backgroundColor: c.overlays.primarySoft,
    alignItems: "center", justifyContent: "center",
  },
});
