import React, { useCallback, useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { View, StyleSheet, TouchableOpacity, FlatList, TextInput } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { showToast } from "../../src/toastBus";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";
import { flagEmoji } from "../../src/utils/dialCodes";
import { countryName } from "../../src/utils/countryNames";
import { resolveBeneficiary } from "../../src/pickBenBus";

/**
 * Page de SÉLECTION d'un bénéficiaire (retour boss) — une vraie page plein écran
 * avec la liste des bénéficiaires, et non une bottom-sheet. Ouverte depuis le
 * flux de transfert ; filtrée par pays de destination quand fourni.
 */
/** « il y a 3 jours / 2 mois / 1 an » — dernière relation avec ce bénéficiaire. */
function timeAgo(isoDate?: string | null): string {
  if (!isoDate) return "";
  const then = new Date(isoDate).getTime();
  if (!Number.isFinite(then)) return "";
  const days = Math.floor((Date.now() - then) / 86400000);
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return "hier";
  if (days < 30) return `il y a ${days} jours`;
  const months = Math.floor(days / 30);
  if (months < 12) return months === 1 ? "il y a 1 mois" : `il y a ${months} mois`;
  const years = Math.floor(months / 12);
  return years === 1 ? "il y a 1 an" : `il y a ${years} ans`;
}

export default function PickBeneficiary() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const styles = makeStyles(colors);
  const router = useRouter();
  const params = useLocalSearchParams<{ country?: string; phone_only?: string }>();
  const [list, setList] = useState<any[] | null>(null);
  const [query, setQuery] = useState("");

  useFocusEffect(useCallback(() => {
    (async () => {
      try {
        const r = await api.get("/beneficiaries", { __silent: true } as any);
        setList(r.data || []);
      } catch (e: any) {
        showToast(apiError(e), "error");
        setList([]);
      }
    })();
  }, []));

  const cc = (params.country || "").toUpperCase();
  const qDigits = query.replace(/\D/g, "");
  const filtered = (list || []).filter((b) =>
    // phone_only=1 (flux P2P wallet) : seuls les bénéficiaires avec numéro
    (!params.phone_only || String(b.phone || "").trim().length > 0) &&
    (!cc || String(b.country || "").toUpperCase() === cc) &&
    (!query
      || String(b.full_name || "").toLowerCase().includes(query.toLowerCase())
      || (qDigits.length >= 2 && String(b.phone || "").replace(/\D/g, "").includes(qDigits)))
  ).sort((a, b) => {
    // Relations actives d'abord : dernier envoi le plus récent en tête —
    // l'utilisateur voit d'emblée à qui il a déjà envoyé de l'argent.
    const ta = a.last_transfer_at ? new Date(a.last_transfer_at).getTime() : 0;
    const tb = b.last_transfer_at ? new Date(b.last_transfer_at).getTime() : 0;
    return tb - ta;
  });

  const pick = (b: any) => {
    resolveBeneficiary(b);
    router.back();
  };

  return (
    <Screen title={t("benFlow.choose")} back scroll={false} bottomInset={false}
      right={
        <TouchableOpacity testID="ben-pick-add-btn" onPress={() => router.push("/beneficiaries/add" as any)}
          style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary.base, alignItems: "center", justifyContent: "center" }}
          hitSlop={8} accessibilityLabel="Ajouter un bénéficiaire">
          <Ionicons name="add" size={20} color="white" />
        </TouchableOpacity>
      }>
      {/* Recherche */}
      <View style={[styles.searchBox, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}>
        <Ionicons name="search" size={18} color={colors.neutrals.textTertiary} />
        <TextInput
          testID="ben-pick-search"
          value={query}
          onChangeText={setQuery}
          placeholder={t("benFlow.searchPhShort")}
          placeholderTextColor={colors.neutrals.textTertiary}
          style={{ flex: 1, marginLeft: 8, color: colors.neutrals.textPrimary, fontSize: 15, paddingVertical: 10 }}
        />
      </View>

      {list === null ? (
        <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 32 }}>Chargement…</TText>
      ) : filtered.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl }}>
          <Ionicons name="people-outline" size={52} color={colors.neutrals.textTertiary} />
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 12 }}>
            {query
              ? "Aucun bénéficiaire ne correspond à votre recherche"
              : cc
                ? t("tpl.noBeneficiaryIn", { country: countryName(cc) })
                : "Aucun bénéficiaire enregistré"}
          </TText>
          <Button
            testID="ben-pick-add"
            title={t("benFlow.add")}
            icon="person-add-outline"
            variant="outline"
            style={{ marginTop: spacing.xl }}
            onPress={() => router.push("/beneficiaries/add" as any)}
          />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(b) => String(b.id)}
          style={{ flex: 1, marginTop: spacing.sm }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <TouchableOpacity testID={`ben-pick-${item.id}`} onPress={() => pick(item)} style={styles.row} activeOpacity={0.7}>
              <View style={styles.avatar}>
                <TText weight="extraBold" color="white">{String(item.full_name || "?").charAt(0).toUpperCase()}</TText>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <TText weight="semiBold">{item.full_name}</TText>
                <TText variant="caption" color={colors.neutrals.textSecondary}>
                  {item.phone || `${flagEmoji(item.country)} ${countryName(item.country)}`}
                </TText>
                {item.transfer_count === undefined || item.transfer_count === null ? null : item.transfer_count > 0 ? (
                  <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3 }}>
                    <Ionicons name="time-outline" size={11} color={colors.primary.base} />
                    <TText variant="label" color={colors.primary.base} style={{ marginLeft: 3 }}>
                      {item.transfer_count} envoi{item.transfer_count > 1 ? "s" : ""} • dernier {timeAgo(item.last_transfer_at)}
                    </TText>
                  </View>
                ) : (
                  <TText variant="label" color={colors.neutrals.textTertiary} style={{ marginTop: 3 }}>
                    Premier envoi à cette personne
                  </TText>
                )}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.neutrals.textTertiary} />
            </TouchableOpacity>
          )}
        />
      )}
    </Screen>
  );
}

const makeStyles = (c: typeof colors) => StyleSheet.create({
  searchBox: {
    flexDirection: "row", alignItems: "center",
    borderWidth: 1, borderRadius: radii.full,
    paddingHorizontal: spacing.md,
  },
  row: {
    flexDirection: "row", alignItems: "center",
    paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: c.neutrals.border,
  },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: c.primary.base,
    alignItems: "center", justifyContent: "center",
  },
});
