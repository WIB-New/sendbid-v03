/**
 * /payment-methods/list.tsx — Vue "Voir tout" par type de moyen de paiement.
 *
 * Ouverte depuis /payment-methods (accordéons) via `router.push({ pathname, params: { type } })`.
 * `type` ∈ { "cards", "momo", "paypal" }.
 */
import React, { useCallback, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { confirmAction } from "../../src/confirm";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "../../src/components/TText";
import { api } from "../../src/api";
import { spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";

const TYPE_META: Record<string, { title: string; accent: string; icon: any; filter: string; emptyIcon: any; emptyText: string }> = {
  cards: { title: "Toutes mes cartes", accent: "", icon: "card", filter: "card", emptyIcon: "card-outline", emptyText: "Aucune carte enregistrée" },
  momo: { title: "Tous mes portefeuilles mobiles", accent: "#F59E0B", icon: "phone-portrait", filter: "momo", emptyIcon: "phone-portrait-outline", emptyText: "Aucun compte mobile money" },
  paypal: { title: "Tous mes comptes PayPal", accent: "#003087", icon: "logo-paypal", filter: "paypal", emptyIcon: "logo-paypal", emptyText: "Aucun compte PayPal" },
  bank: { title: "Tous mes comptes bancaires", accent: "#0F766E", icon: "business", filter: "bank", emptyIcon: "business-outline", emptyText: "Aucun compte bancaire" },
};

// Même liste que payment-methods.tsx — sinon les comptes d'opérateurs
// manquants s'affichent sans nom ni couleur dans la vue « Voir tout ».
const MOBILE_PROVIDERS = [
  { id: "orange_money", name: "Orange Money", colors: ["#FF7900", "#F59E0B"] },
  { id: "wave", name: "Wave", colors: ["#1DCDFE", "#0EA5E9"] },
  { id: "mtn_momo", name: "MTN MoMo", colors: ["#FFCC00", "#F59E0B"] },
  { id: "moov_money", name: "Moov Money", colors: ["#0066CC", "#003D80"] },
  { id: "free_money", name: "Free Money", colors: ["#E2001A", "#B91C1C"] },
  { id: "airtel_money", name: "Airtel Money", colors: ["#ED1C24", "#DC2626"] },
  { id: "mpesa", name: "M-Pesa", colors: ["#4BB543", "#16A34A"] },
  { id: "tigo_pesa", name: "Tigo Pesa", colors: ["#0033A0", "#1D4ED8"] },
  { id: "vodafone_cash", name: "Vodafone Cash", colors: ["#E60000", "#B91C1C"] },
  { id: "express_union", name: "Express Union", colors: ["#0072CE", "#0369A1"] },
];

export default function PaymentMethodsList() {
  useLocale((st) => st.locale);
  const themed = useThemedColors();
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type: string }>();
  const [items, setItems] = useState<any[]>([]);

  const meta = TYPE_META[type as string] || TYPE_META.cards;
  const accent = meta.accent || themed.primary.base;

  const load = useCallback(async () => {
    try {
      const r = await api.get("/payment-methods");
      const all = r.data || [];
      setItems(all.filter((m: any) => m.type === meta.filter));
    } catch {}
  }, [meta.filter]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const remove = (m: any) => {
    confirmAction(
      "Supprimer ce moyen de paiement ?",
      t("tpl.irreversibleAction", { name: m.label || m.provider || m.type }),
      async () => { try { await api.delete(`/payment-methods/${m.id}`); load(); } catch {} },
      "Supprimer",
    );
  };

  const renderItem = (m: any) => {
    if (m.type === "card") {
      return (
        <View style={[styles.row, { backgroundColor: themed.neutrals.surface, borderColor: themed.neutrals.border }]}>
          <View style={[styles.icon, { backgroundColor: accent }]}>
            <Ionicons name="card" size={20} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{m.label || "Carte"} •••• {m.last4 || "—"}</TText>
            <TText variant="label" color={themed.neutrals.textSecondary}>Expire {m.exp_month || "—"}/{m.exp_year || "—"}</TText>
          </View>
          <TouchableOpacity testID={`rm-${m.id}`} onPress={() => remove(m)} style={[styles.trash, { backgroundColor: themed.overlays.errorSoft }]}>
            <Ionicons name="trash-outline" size={16} color="#EF4444" />
          </TouchableOpacity>
        </View>
      );
    }
    if (m.type === "momo") {
      const provider = MOBILE_PROVIDERS.find((p) => p.id === m.provider);
      return (
        <View style={[styles.row, { backgroundColor: themed.neutrals.surface, borderColor: themed.neutrals.border }]}>
          <LinearGradient colors={(provider?.colors || ["#F59E0B", "#D97706"]) as any} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.icon}>
            <Ionicons name="phone-portrait" size={18} color="white" />
          </LinearGradient>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{m.label || provider?.name || m.provider}</TText>
            <TText variant="label" color={themed.neutrals.textSecondary}>{m.phone || "—"}</TText>
            {m.full_name ? <TText variant="label" color={themed.neutrals.textTertiary}>{m.full_name}</TText> : null}
          </View>
          <TouchableOpacity testID={`rm-${m.id}`} onPress={() => remove(m)} style={[styles.trash, { backgroundColor: themed.overlays.errorSoft }]}>
            <Ionicons name="trash-outline" size={16} color="#EF4444" />
          </TouchableOpacity>
        </View>
      );
    }
    if (m.type === "bank" || m.iban) {
      return (
        <View style={[styles.row, { backgroundColor: themed.neutrals.surface, borderColor: themed.neutrals.border }]}>
          <View style={[styles.icon, { backgroundColor: accent }]}>
            <Ionicons name="business" size={20} color="white" />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{m.bank_name || m.label || "Compte bancaire"}</TText>
            <TText variant="label" color={themed.neutrals.textSecondary}>{m.iban ? `${m.iban.slice(0, 4)} •••• ${m.iban.slice(-4)}` : "—"}</TText>
            {m.holder ? <TText variant="label" color={themed.neutrals.textTertiary}>{m.holder}</TText> : null}
          </View>
          <TouchableOpacity testID={`rm-${m.id}`} onPress={() => remove(m)} style={[styles.trash, { backgroundColor: themed.overlays.errorSoft }]}>
            <Ionicons name="trash-outline" size={16} color="#EF4444" />
          </TouchableOpacity>
        </View>
      );
    }
    // paypal
    return (
      <View style={[styles.row, { backgroundColor: themed.neutrals.surface, borderColor: themed.neutrals.border }]}>
        <View style={[styles.icon, { backgroundColor: accent }]}>
          <Ionicons name="logo-paypal" size={20} color="white" />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <TText variant="body" weight="extraBold" color={themed.neutrals.textPrimary}>{m.label || "PayPal"}</TText>
          <TText variant="label" color={themed.neutrals.textSecondary}>{m.email || "—"}</TText>
        </View>
        <TouchableOpacity testID={`rm-${m.id}`} onPress={() => remove(m)} style={[styles.trash, { backgroundColor: themed.overlays.errorSoft }]}>
          <Ionicons name="trash-outline" size={16} color="#EF4444" />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: accent }}>
      <LinearGradient colors={[accent, accent] as any} style={styles.hero}>
        <SafeAreaView edges={["top"]}>
          <View style={styles.heroTop}>
            <TouchableOpacity onPress={() => goBack(router)} style={styles.iconBtn}>
              <Ionicons name="chevron-back" size={22} color="white" />
            </TouchableOpacity>
            <TText variant="body" weight="extraBold" color="white">{meta.title}</TText>
            <View style={{ width: 36 }} />
          </View>
          <View style={{ marginTop: spacing.md, alignItems: "center" }}>
            <TText variant="title" weight="extraBold" color="white">{items.length}</TText>
            <TText variant="label" color="rgba(255,255,255,0.85)" style={{ marginTop: 2 }}>
              enregistré{items.length > 1 ? "s" : ""}
            </TText>
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView style={[styles.card, { backgroundColor: themed.neutrals.background }]} contentContainerStyle={styles.cardInner}>
        {items.length === 0 ? (
          <View style={{ padding: spacing.xxl, alignItems: "center" }}>
            <Ionicons name={meta.emptyIcon} size={48} color={themed.neutrals.textTertiary} />
            <TText variant="caption" color={themed.neutrals.textSecondary} style={{ marginTop: 12 }}>{meta.emptyText}</TText>
          </View>
        ) : (
          <View style={{ gap: 10 }}>{items.map((m) => <View key={m.id}>{renderItem(m)}</View>)}</View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: spacing.sm },
  iconBtn: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  card: { flex: 1, borderTopLeftRadius: radii.xxl, borderTopRightRadius: radii.xxl, marginTop: -spacing.lg },
  cardInner: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  row: { flexDirection: "row", alignItems: "center", padding: spacing.md, borderRadius: radii.xl, borderWidth: 1 },
  icon: { width: 44, height: 44, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  trash: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
