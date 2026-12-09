import React, { useState } from "react";
import { t, useLocale } from "../../src/i18n";
import { countryName, resolveCountryInput } from "../../src/utils/countryNames";
import { showToast } from "../../src/toastBus";
import { Platform, View, TouchableOpacity, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { goBack } from "../../src/utils/goBack";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "../../src/components/Screen";
import { TText } from "../../src/components/TText";
import { Input } from "../../src/components/Input";
import { CountryPickerInput } from "../../src/components/CountryPickerInput";
import { Button } from "../../src/components/Button";
import { api, apiError } from "../../src/api";
import { useAuth } from "../../src/store";
import { colors, spacing, radii } from "../../src/theme";
import { useThemedColors } from "../../src/themeContext";

const ID_TYPES = () => [
  { key: "passport", label: "Passeport", icon: "book-outline" as const },
  { key: "id_card", label: t("objUi.idCard"), icon: "card-outline" as const },
  { key: "driving_license", label: t("objUi.drivingLicense"), icon: "car-outline" as const },
];

export default function KycTier1() {
  useLocale((st) => st.locale);
  const colors = useThemedColors();
  const router = useRouter();
  const refreshMe = useAuth((s) => s.refreshMe);
  const user = useAuth((s) => s.user);
  // Pré-rempli depuis le profil — l'utilisateur ne retape que le strict nécessaire.
  const [f, setF] = useState({
    full_name: user?.full_name || "",
    date_of_birth: (user as any)?.date_of_birth || "",
    nationality: (user as any)?.nationality || (user as any)?.country || "",
    address: (user as any)?.address || "",
    city: (user as any)?.city || "",
    country: (user as any)?.country || "",
    id_type: "passport",
    id_number: "",
  });
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const valid =
    f.full_name.trim().length >= 3 &&
    /^\d{4}-\d{2}-\d{2}$/.test(f.date_of_birth) &&
    f.nationality.trim().length >= 2 &&
    f.address.trim().length >= 3 &&
    f.city.trim().length >= 2 &&
    f.country.trim().length >= 2 &&
    f.id_number.trim().length >= 4;

  const submit = async () => {
    setLoading(true);
    setErr(null);
    setOkMsg(null);
    try {
      await api.post("/kyc/tier1", f, { __silent: true } as any);
      await refreshMe();
      const msg = "KYC validé — votre niveau est passé à Bronze !";
      setOkMsg(msg);
      // Sur web, Alert.alert est silencieux. On affiche un message inline + on revient.
      if (Platform.OS === "web") {
        setTimeout(() => goBack(router), 800);
      } else {
        showToast(t("kycFlow.silverUnlocked"), "success");
        goBack(router);
      }
    } catch (e: any) {
      setErr(apiError(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen title="KYC Tier 1" back hero>
      <TText variant="caption" color={colors.neutrals.textSecondary} style={{ marginBottom: spacing.md }}>
        Renseignez vos informations personnelles pour passer en niveau Silver.
      </TText>
      <Input label="Nom complet" value={f.full_name} onChangeText={(v) => setF({ ...f, full_name: v })} icon="person-outline" />
      <Input label={t("kycFlow.dobLabel")} value={f.date_of_birth} onChangeText={(v) => setF({ ...f, date_of_birth: v })} icon="calendar-outline" placeholder="1990-01-31" keyboardType="numbers-and-punctuation" />
      <CountryPickerInput label={t("kycFlow.nationality")} value={f.nationality} onChange={(iso) => setF({ ...f, nationality: iso })} testID="kyc-t1-nationality" />
      <Input label="Adresse" value={f.address} onChangeText={(v) => setF({ ...f, address: v })} icon="home-outline" />
      <Input label="Ville" value={f.city} onChangeText={(v) => setF({ ...f, city: v })} icon="business-outline" />
      <CountryPickerInput label="Pays *" value={f.country} onChange={(iso) => setF({ ...f, country: iso })} testID="kyc-t1-country" />

      <TText variant="label" weight="extraBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 8 }}>{t("clean.docType")}</TText>
      <View style={styles.idTypes}>
        {ID_TYPES().map((t) => {
          const active = f.id_type === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              testID={`kyc-idtype-${t.key}`}
              onPress={() => setF({ ...f, id_type: t.key })}
              activeOpacity={0.7}
              style={[styles.idType, { borderColor: active ? colors.primary.base : colors.neutrals.border, backgroundColor: active ? colors.overlays.primarySoft : colors.neutrals.surface }]}
            >
              <Ionicons name={t.icon} size={20} color={active ? colors.primary.base : colors.neutrals.textSecondary} />
              <TText variant="caption" weight={active ? "extraBold" : "semiBold"} color={active ? colors.primary.base : colors.neutrals.textSecondary} style={{ marginTop: 4 }}>{t.label}</TText>
            </TouchableOpacity>
          );
        })}
      </View>

      <Input label={t("kycFlow.idNumber")} value={f.id_number} onChangeText={(v) => setF({ ...f, id_number: v })} icon="finger-print-outline" autoCapitalize="characters" />
      {err ? <TText variant="caption" color={colors.status.error} style={{ marginVertical: spacing.sm }}>{err}</TText> : null}
      {okMsg ? <TText variant="caption" color={colors.status.success} weight="bold" align="center" style={{ marginVertical: spacing.sm }}>{okMsg}</TText> : null}
      <Button testID="kyc-tier1-submit" title="Soumettre" onPress={submit} loading={loading} disabled={!valid} />
      {!valid ? (
        <TText variant="caption" color={colors.neutrals.textTertiary} align="center" style={{ marginTop: spacing.sm }}>
          Tous les champs sont requis (date au format YYYY-MM-DD).
        </TText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  idTypes: { flexDirection: "row", gap: 8, marginBottom: spacing.md },
  idType: { flex: 1, borderWidth: 1.5, borderRadius: radii.lg, paddingVertical: 12, alignItems: "center" },
});
