import React, { useCallback, useMemo, useState } from "react";
import { confirmAction } from "../src/confirm";
import { showToast } from "../src/toastBus";
import { t, useLocale } from "../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { goBack } from "../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../src/components/TText";
import { Button } from "../src/components/Button";
import { api, apiError } from "../src/api";
import { colors, spacing, radii } from "../src/theme";
import { useThemedColors } from "../src/themeContext";
import { flagEmoji } from "../src/utils/dialCodes";
import { countryName } from "../src/utils/countryNames";
// Bénéficiaires v5.0 — Refonte visuelle (Phase 2 Message 676) :
//  • Drapeaux nationaux systématiques
//  • Regroupement par pays (accordéon) quand > 6 bénéficiaires
//  • Cartes plus lisibles (badge mode de remise coloré)
//  • Favoris toujours au sommet
export default function Beneficiaries() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const [list, setList] = useState<any[]>([]);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try {
      setLoadErr(null);
      const r = await api.get("/beneficiaries");
      setList(r.data || []);
    } catch (e: any) {
      setLoadErr(e?.response?.data?.detail || "Impossible de charger vos bénéficiaires. Réessayez.");
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const countries = Array.from(new Set(list.map((b) => b.country))).filter(Boolean).sort();
  const filtered = list.filter((b) =>
    (!query || b.full_name.toLowerCase().includes(query.toLowerCase())) &&
    (!country || b.country === country)
  );
  const favs = filtered.filter((b) => b.favorite);
  const others = filtered.filter((b) => !b.favorite);

  // Group non-favorite bénéficiaires by country when list is long
  const groupedByCountry = useMemo(() => {
    if (others.length <= 6) return null;
    const groups: Record<string, any[]> = {};
    others.forEach((b) => {
      const key = b.country || "??";
      if (!groups[key]) groups[key] = [];
      groups[key].push(b);
    });
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [others]);

  const toggleFav = async (b: any) => {
    try {
      await api.post(`/beneficiaries/${b.id}/toggle-favorite`, {}, { __silent: true } as any);
      load();
    } catch (e: any) { showToast(apiError(e), "error"); }
  };
  const remove = (b: any) => {
    // confirmAction fonctionne sur web ET natif (Alert.alert est muet sur web).
    confirmAction(b.full_name, "Supprimer ce bénéficiaire ?", async () => {
      try {
        await api.delete(`/beneficiaries/${b.id}`);
        showToast("Bénéficiaire supprimé.", "success");
        load();
      } catch { showToast("Suppression impossible — réessayez.", "error"); }
    }, "Supprimer");
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.primary.base }}>
      <LinearGradient colors={[colors.primary.base, colors.primary.dark]} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <View style={{ alignItems: "center" }}>
              <TText variant="body" weight="extraBold" color="white">{t("screens.beneficiaries")}</TText>
              <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>{list.length} au total</TText>
            </View>
            <TouchableOpacity testID="ben-add" onPress={() => router.push("/beneficiaries/add" as any)} style={styles.iconBtn}>
              <Ionicons name="add" size={20} color="white" />
            </TouchableOpacity>
          </View>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color="rgba(255,255,255,0.6)" />
            <TextInput placeholder="Rechercher un bénéficiaire…" placeholderTextColor="rgba(255,255,255,0.5)" value={query} onChangeText={setQuery} style={styles.searchInput} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={[styles.card, { backgroundColor: colors.neutrals.background }]} contentContainerStyle={styles.cardInner} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {/* Country filter chips avec drapeaux */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 4 }}>
          <TouchableOpacity onPress={() => setCountry(null)} style={[styles.chip, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }, !country && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
            <TText variant="caption" weight="extraBold" color={!country ? "white" : colors.neutrals.textPrimary}>Tous</TText>
          </TouchableOpacity>
          {countries.map((c) => (
            <TouchableOpacity key={c} onPress={() => setCountry(c)} style={[styles.chip, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }, country === c && { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
              <TText variant="caption" weight="extraBold" color={country === c ? "white" : colors.neutrals.textPrimary}>
                {flagEmoji(c)} {countryName(c)}
              </TText>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {favs.length > 0 ? (
          <>
            <TText variant="label" weight="extraBold" color="#F59E0B" style={styles.secTitle}>★  FAVORIS ({favs.length})</TText>
            <View style={[styles.listBox, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
              {favs.map((b, i) => (
                <BenRow key={b.id} b={b} last={i === favs.length - 1} colors={colors}
                  onSend={() => router.push({ pathname: "/transfer/new", params: { beneficiary_id: b.id } } as any)}
                  onFav={() => toggleFav(b)} onDelete={() => remove(b)} />
              ))}
            </View>
          </>
        ) : null}

        {groupedByCountry ? (
          groupedByCountry.map(([code, items]) => {
            const isCollapsed = collapsed[code] === true;
            return (
              <View key={code}>
                <TouchableOpacity
                  onPress={() => setCollapsed((s) => ({ ...s, [code]: !isCollapsed }))}
                  style={[styles.groupHeader, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}
                >
                  <TText style={{ fontSize: 20 }}>{flagEmoji(code)}</TText>
                  <TText variant="body" weight="extraBold" style={{ flex: 1, marginLeft: 10 }} color={colors.neutrals.textPrimary}>{countryName(code)}</TText>
                  <TText variant="caption" color={colors.neutrals.textSecondary}>{items.length}</TText>
                  <Ionicons name={isCollapsed ? "chevron-forward" : "chevron-down"} size={18} color={colors.neutrals.textSecondary} style={{ marginLeft: 8 }} />
                </TouchableOpacity>
                {!isCollapsed && (
                  <View style={[styles.listBox, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border, marginTop: 6 }]}>
                    {items.map((b: any, i: number) => (
                      <BenRow key={b.id} b={b} last={i === items.length - 1} colors={colors}
                        onSend={() => router.push({ pathname: "/transfer/new", params: { beneficiary_id: b.id } } as any)}
                        onFav={() => toggleFav(b)} onDelete={() => remove(b)} />
                    ))}
                  </View>
                )}
              </View>
            );
          })
        ) : (
          <>
            <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={styles.secTitle}>
              TOUS ({others.length})
            </TText>
            <View style={[styles.listBox, { backgroundColor: colors.neutrals.surface, borderColor: colors.neutrals.border }]}>
              {others.length === 0 ? (
                <View style={{ padding: spacing.xl, alignItems: "center" }}>
                  <Ionicons name={loadErr ? "alert-circle-outline" : "people-outline"} size={32} color={loadErr ? "#EF4444" : colors.neutrals.textTertiary} />
                  <TText variant="caption" color={loadErr ? "#EF4444" : colors.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>{loadErr || t("screens.noBeneficiaries")}</TText>
                  {loadErr ? (
                    <Button title="Réessayer" icon="refresh" variant="outline" onPress={load} style={{ marginTop: 12 }} />
                  ) : (
                    <Button title={t("screens.addBeneficiary")} icon="add" variant="outline" onPress={() => router.push("/beneficiaries/add" as any)} style={{ marginTop: 12 }} />
                  )}
                </View>
              ) : others.map((b, i) => (
                <BenRow key={b.id} b={b} last={i === others.length - 1} colors={colors}
                  onSend={() => router.push({ pathname: "/transfer/new", params: { beneficiary_id: b.id } } as any)}
                  onFav={() => toggleFav(b)} onDelete={() => remove(b)} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function BenRow({ b, last, colors, onSend, onFav, onDelete }: any) {
  const router = useRouter();
  const modeMap: any = {
    cash: { icon: "cash", color: "#10B981", label: "Espèces" },
    bank: { icon: "business", color: "#3B82F6", label: "Banque" },
    momo: { icon: "phone-portrait", color: "#F59E0B", label: "MoMo" },
    wallet: { icon: "wallet", color: "#8B5CF6", label: "Wallet" },
    card: { icon: "card", color: colors.primary.base, label: "Carte" },
  };
  const mode = modeMap[b.default_delivery_mode || "cash"] || modeMap.cash;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={() => router.push({ pathname: "/beneficiaries/[id]" as any, params: { id: b.id } })}
      style={[styles.brow, !last && { borderBottomWidth: 1, borderBottomColor: colors.neutrals.border }]}
    >
      <View style={[styles.avatar, { backgroundColor: colors.primary.base }]}>
        <TText variant="body" weight="extraBold" color="white">{(b.full_name || "?").charAt(0).toUpperCase()}</TText>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <TText variant="body" weight="extraBold" color={colors.neutrals.textPrimary} numberOfLines={1}>{b.full_name}</TText>
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
          <TText style={{ fontSize: 14 }}>{flagEmoji(b.country)}</TText>
          <TText variant="label" color={colors.neutrals.textSecondary} style={{ marginLeft: 4 }}>
            {b.city ? `${b.city}, ${countryName(b.country)}` : countryName(b.country)}
          </TText>
          {b.relation ? (
            <>
              <TText variant="label" color={colors.neutrals.textTertiary}> · </TText>
              <TText variant="label" color={colors.neutrals.textSecondary}>{b.relation}</TText>
            </>
          ) : null}
        </View>
        <View style={[styles.modeBadge, { backgroundColor: mode.color + "1F" }]}>
          <Ionicons name={mode.icon as any} size={10} color={mode.color} />
          <TText variant="label" weight="extraBold" color={mode.color} style={{ marginLeft: 4, fontSize: 10 }}>{mode.label}</TText>
        </View>
      </View>
      <TouchableOpacity onPress={onFav} style={[styles.roundBtn, { backgroundColor: colors.neutrals.background, borderColor: colors.neutrals.border }]}>
        <Ionicons name={b.favorite ? "star" : "star-outline"} size={18} color={b.favorite ? "#F59E0B" : colors.neutrals.textTertiary} />
      </TouchableOpacity>
      <TouchableOpacity onPress={onSend} style={[styles.roundBtn, { backgroundColor: colors.primary.base, borderColor: colors.primary.base }]}>
        <Ionicons name="paper-plane" size={16} color="white" />
      </TouchableOpacity>
      <TouchableOpacity onPress={onDelete} style={[styles.roundBtn, { backgroundColor: colors.neutrals.background, borderColor: colors.neutrals.border }]}>
        <Ionicons name="trash-outline" size={16} color="#EF4444" />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  searchBox: { flexDirection: "row", alignItems: "center", backgroundColor: "rgba(255,255,255,0.1)", borderRadius: radii.full, paddingHorizontal: 14, paddingVertical: 10, marginTop: spacing.md, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" },
  searchInput: { flex: 1, color: "white", marginLeft: 8, fontSize: 14, outlineStyle: "none" } as any,
  card: { flex: 1, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radii.full, borderWidth: 1, marginRight: 8 },
  secTitle: { letterSpacing: 1, marginTop: spacing.lg, marginBottom: 8, marginLeft: 4 },
  listBox: { borderRadius: radii.xl, borderWidth: 1 },
  brow: { flexDirection: "row", alignItems: "center", padding: spacing.md, gap: 6 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  roundBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  modeBadge: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.full, marginTop: 4 },
  groupHeader: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: radii.lg, borderWidth: 1, marginTop: spacing.md },
});
