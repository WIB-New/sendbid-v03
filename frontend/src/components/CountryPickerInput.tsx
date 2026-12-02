import React, { useEffect, useMemo, useState } from "react";
import { Modal, View, TouchableOpacity, TextInput, FlatList, Platform, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { CountryFlag } from "./CountryFlag";
import { api } from "../api";
import { useThemedColors } from "../themeContext";
import { countryName } from "../utils/countryNames";

type Country = { country_code: string; country_name: string; flag?: string; currency?: string };

type Props = {
  /** Code ISO-2 actuellement choisi (source de vérité parente). */
  value: string;
  /** Appelé avec le code ISO-2 quand l'utilisateur choisit un pays. */
  onChange: (iso: string) => void;
  label?: string;
  placeholder?: string;
  testID?: string;
};

/**
 * Champ de sélection de pays — remplace les saisies ISO à la main.
 * Affiche toujours le NOM du pays (jamais le code ISO, règle produit),
 * modal de recherche alimentée par /corridors (même source que l'inscription).
 */
export function CountryPickerInput({ value, onChange, label, placeholder = "Sélectionner un pays", testID }: Props) {
  const colors = useThemedColors();
  const [countries, setCountries] = useState<Country[]>([]);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    api.get("/corridors", { params: { only_receivers: false }, __silent: true } as any)
      .then((r) => {
        const list: Country[] = Array.isArray(r.data) ? r.data : (r.data?.corridors || []);
        setCountries(list);
      })
      .catch(() => {});
  }, []);

  const selected = useMemo(
    () => countries.find((c) => c.country_code === String(value || "").trim().toUpperCase()) || null,
    [countries, value],
  );

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return countries;
    return countries.filter((c) =>
      c.country_name?.toLowerCase().includes(q) ||
      countryName(c.country_code).toLowerCase().includes(q) ||
      c.country_code?.toLowerCase().includes(q)
    );
  }, [countries, search]);

  return (
    <View style={{ marginBottom: 12 }}>
      {label ? (
        <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>{label}</TText>
      ) : null}
      <TouchableOpacity
        testID={testID}
        onPress={() => setOpen(true)}
        activeOpacity={0.7}
        style={[styles.selector, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}
      >
        {value ? (
          <>
            <CountryFlag code={value} size={20} />
            <TText variant="body" weight="semiBold" color={colors.neutrals.textPrimary} style={{ marginLeft: 10, flex: 1 }}>
              {selected?.country_name || countryName(value)}
            </TText>
          </>
        ) : (
          <TText variant="body" color={colors.neutrals.textTertiary} style={{ flex: 1 }}>{placeholder}</TText>
        )}
        <Ionicons name="chevron-down" size={18} color={colors.neutrals.textSecondary} />
      </TouchableOpacity>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent={Platform.OS === "android"}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.neutrals.background }} edges={["top", "bottom"]}>
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12 }}>
            <TText variant="body" weight="extraBold" style={{ flex: 1 }}>Choisir un pays</TText>
            <TouchableOpacity testID={testID ? `${testID}-close` : undefined} onPress={() => setOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={22} color={colors.neutrals.textPrimary} />
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }}>
            <Ionicons name="search-outline" size={18} color={colors.neutrals.textTertiary} />
            <TextInput
              placeholder="Rechercher un pays…"
              placeholderTextColor={colors.neutrals.textTertiary}
              value={search}
              onChangeText={setSearch}
              style={{ flex: 1, paddingVertical: 12, marginLeft: 8, color: colors.neutrals.textPrimary }}
              autoCorrect={false}
              autoCapitalize="none"
            />
          </View>
          <FlatList
            data={filtered}
            keyExtractor={(c) => c.country_code}
            initialNumToRender={20}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 24 }}
            ListEmptyComponent={
              <View style={{ alignItems: "center", padding: 32 }}>
                <Ionicons name="search-outline" size={48} color={colors.neutrals.textTertiary} />
                <TText variant="body" weight="bold" align="center" style={{ marginTop: 12 }}>Aucun pays trouvé</TText>
              </View>
            }
            renderItem={({ item }) => (
              <TouchableOpacity
                testID={testID ? `${testID}-item-${item.country_code}` : undefined}
                onPress={() => { onChange(item.country_code); setOpen(false); setSearch(""); }}
                style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.neutrals.border, flexDirection: "row", alignItems: "center" }}
              >
                <CountryFlag code={item.country_code} size={22} />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <TText weight="bold">{item.country_name || countryName(item.country_code)}</TText>
                </View>
                {String(value).toUpperCase() === item.country_code ? (
                  <Ionicons name="checkmark" size={18} color={colors.primary.base} />
                ) : null}
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  selector: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
});
