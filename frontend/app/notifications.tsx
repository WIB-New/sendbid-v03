import React, { useCallback, useState } from "react";
import { t, useLocale } from "../src/i18n";
import { View, FlatList, StyleSheet, TouchableOpacity, RefreshControl, Modal, ScrollView, InteractionManager } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useAutoRefresh } from "../src/hooks/useAutoRefresh";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../src/components/Screen";
import { TText } from "../src/components/TText";
import { showToast } from "../src/toastBus";
import { api } from "../src/api";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { useSafeAreaInsets, SafeAreaView } from "react-native-safe-area-context";
const TYPE_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  info: "information-circle-outline",
  success: "checkmark-circle-outline",
  warning: "alert-circle-outline",
  error: "close-circle-outline",
};
const TYPE_COLOR: Record<string, string> = {
  info: "#3B82F6", success: "#10B981", warning: "#F59E0B", error: "#EF4444",
};

export default function Notifications() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    setList([]);
    try {
      await api.delete("/notifications");
      showToast("Notifications effacées.", "success");
    } catch { showToast("Impossible de tout effacer — réessayez.", "error"); }
  };

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useAutoRefresh(load, 20000);

  const markRead = async (id: string) => {
    try { await api.post(`/notifications/${id}/read`, {}, { __silent: true } as any); } catch {}
    load();
  };

  const openDetail = async (item: any) => {
    setSelected(item);
    if (!item.read) {
      // Marque comme lu mais ne recharge pas la liste immédiatement
      try { await api.post(`/notifications/${item.id}/read`, {}, { __silent: true } as any); } catch {}
    }
  };

  const goAction = () => {
    if (!selected) return;
    const data = selected.data || {};
    setSelected(null);
    // Navigation après fermeture réelle de la modale détail (teardown natif)
    InteractionManager.runAfterInteractions(() => {
      if (data.transfer_id) router.push({ pathname: "/transfer/[id]", params: { id: data.transfer_id } });
      else if (data.pay_request_id) router.push({ pathname: "/wallet/pay-request/[id]", params: { id: data.pay_request_id } } as any);
      else if (data.dispute_id) router.push("/disputes" as any);
      else if (data.kyc_tier !== undefined) router.push("/kyc" as any);
      // "success"/"info" : rien à faire, on ferme simplement.
    });
    load();
  };

  const readAll = async () => {
    if (busy) return;
    setBusy(true);
    try { await api.post("/notifications/read-all"); load(); }
    catch (e: any) { setLoadErr(e?.response?.data?.detail || "Erreur réseau — réessayez."); }
    finally { setBusy(false); }
  };

  const unreadCount = list.filter((n) => !n.read).length;
  const fmtDate = (d: string) => {
    const dt = new Date(d);
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const hh = String(dt.getHours()).padStart(2, "0");
    const mi = String(dt.getMinutes()).padStart(2, "0");
    return `${dd}/${mm}/${dt.getFullYear()} · ${hh}:${mi}`;
  };

  return (
    <Screen
      title="Notifications"
      back
      scroll={false}
      right={
        <TouchableOpacity testID="notif-delete-all" onPress={deleteAll} style={styles.headerCircle}>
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

      <FlatList
        data={list}
        keyExtractor={(i) => i.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        style={styles.card}
        contentContainerStyle={{ paddingBottom: spacing.xxxl }}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.neutrals.border, marginLeft: 52 }} />}
        ListEmptyComponent={
          <View style={{ alignItems: "center", paddingVertical: spacing.xxxl }}>
            <Ionicons name={loadErr ? "alert-circle-outline" : "notifications-off-outline"} size={40} color={loadErr ? "#EF4444" : colors.neutrals.textTertiary} />
            <TText color={loadErr ? "#EF4444" : colors.neutrals.textSecondary} align="center" style={{ marginTop: 8 }}>{loadErr || "Aucune notification"}</TText>
            {loadErr ? (
              <TouchableOpacity onPress={load} style={{ marginTop: 10 }}>
                <TText weight="bold" color={colors.primary.base}>Réessayer</TText>
              </TouchableOpacity>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const tint = TYPE_COLOR[item.type] || colors.primary.base;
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

      {/* Modal détail — statusBarTranslucent + SafeAreaView bottom : la feuille
          laisse l'espace de la barre de navigation (geste ET boutons Android)
          au lieu de chevaucher les contrôles système en edge-to-edge. */}
      <Modal visible={!!selected} transparent animationType="slide" onRequestClose={() => setSelected(null)} statusBarTranslucent>
        <TouchableOpacity activeOpacity={1} style={styles.overlay} onPress={() => setSelected(null)}>
          <SafeAreaView edges={["bottom"]} style={{ width: "100%" }}>
          <TouchableOpacity activeOpacity={1} style={styles.sheet}>
            {selected ? (
              <ScrollView showsVerticalScrollIndicator={false}>
                <View style={{ flexDirection: "row", alignItems: "center", marginBottom: spacing.md }}>
                  <View style={[styles.icon, { backgroundColor: (TYPE_COLOR[selected.type] || colors.primary.base) + "1A" }]}>
                    <Ionicons name={TYPE_ICON[selected.type] || "information-circle-outline"} size={22} color={TYPE_COLOR[selected.type] || colors.primary.base} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <TText variant="subtitle" weight="extraBold">{selected.title}</TText>
                    <TText variant="label" color={colors.neutrals.textTertiary}>
                      {new Date(selected.created_at).toLocaleString("fr-FR")}
                    </TText>
                  </View>
                </View>
                <TText variant="body" color={colors.neutrals.textPrimary} style={{ lineHeight: 22 }}>{selected.body}</TText>
                {selected.data && Object.keys(selected.data).length > 0 ? (
                  <View style={{ backgroundColor: colors.neutrals.background, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.md, borderWidth: 1, borderColor: colors.neutrals.border }}>
                    <TText variant="caption" color={colors.neutrals.textSecondary} weight="extraBold" style={{ letterSpacing: 0.5, marginBottom: 6 }}>DÉTAILS</TText>
                    {Object.entries(selected.data).map(([k, v]) => (
                      <View key={k} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
                        <TText variant="caption" color={colors.neutrals.textSecondary}>{k}</TText>
                        <TText variant="caption" weight="bold">{String(v)}</TText>
                      </View>
                    ))}
                  </View>
                ) : null}
                {(selected.data?.transfer_id || selected.data?.dispute_id || selected.data?.kyc_tier !== undefined) ? (
                  <TouchableOpacity testID="notif-action" onPress={goAction} style={styles.actionBtn}>
                    <TText weight="bold" color="white">Ouvrir</TText>
                    <Ionicons name="arrow-forward" size={18} color="white" style={{ marginLeft: 6 }} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity testID="notif-close" onPress={() => setSelected(null)} style={[styles.actionBtn, { backgroundColor: colors.neutrals.border }]}>
                    <TText weight="bold" color={colors.neutrals.textPrimary}>Fermer</TText>
                  </TouchableOpacity>
                )}
              </ScrollView>
            ) : null}
          </TouchableOpacity>
          </SafeAreaView>
        </TouchableOpacity>
      </Modal>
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
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { backgroundColor: "white", borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, padding: spacing.lg, maxHeight: "75%" },
  actionBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", backgroundColor: c.primary.base, paddingVertical: 13, borderRadius: radii.full, marginTop: spacing.lg },
});
