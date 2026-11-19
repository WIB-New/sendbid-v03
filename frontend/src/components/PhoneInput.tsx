import React from "react";
import { StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { useThemedColors } from "../themeContext";
import { radii, spacing } from "../theme";
import type { PhoneField } from "../hooks/usePhoneField";
import { CountryFlag } from "./CountryFlag";

type Props = {
  field: PhoneField;
  label?: string;
  placeholder?: string;
  testID?: string;
  /** Rend l'indicatif cliquable (ouvre le sélecteur de pays) — requis quand
   * le formulaire n'a pas de champ pays dédié (ex : inscription). */
  onDialPress?: () => void;
};

/**
 * Champ téléphone : indicatif + numéro national formaté AsYouType, erreur
 * sous le champ. Si `onDialPress` est fourni, la pastille indicatif devient
 * un sélecteur de pays (drapeau + chevron).
 */
export function PhoneInput({ field, label = "Téléphone", placeholder = "6 12 34 56 78", testID, onDialPress }: Props) {
  const colors = useThemedColors();
  const hasError = !!field.error;

  const dialContent = (
    <>
      {field.countryIso ? (
        <CountryFlag code={field.countryIso} size={18} />
      ) : (
        <Ionicons name="call-outline" size={16} color={colors.neutrals.textSecondary} />
      )}
      <TText weight="semiBold" style={{ marginLeft: 6 }} color={field.countryIso ? colors.neutrals.textPrimary : colors.neutrals.textTertiary}>
        {field.dialCode}
      </TText>
      {onDialPress ? <Ionicons name="chevron-down" size={14} color={colors.neutrals.textSecondary} style={{ marginLeft: 4 }} /> : null}
    </>
  );

  return (
    <View style={{ marginBottom: spacing.md }}>
      <TText variant="label" weight="semiBold" color={colors.neutrals.textSecondary} style={{ marginBottom: 6 }}>
        {label}
      </TText>
      <View style={[styles.row, hasError && { borderColor: colors.status.error }]}>
        {onDialPress ? (
          <TouchableOpacity
            onPress={onDialPress}
            activeOpacity={0.7}
            style={[styles.dialBox, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}
          >
            {dialContent}
          </TouchableOpacity>
        ) : (
          <View style={[styles.dialBox, { borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}>
            {dialContent}
          </View>
        )}
        <TextInput
          testID={testID}
          value={field.displayValue}
          onChangeText={field.onChangeText}
          onBlur={field.onBlur}
          keyboardType="phone-pad"
          placeholder={placeholder}
          placeholderTextColor={colors.neutrals.textTertiary}
          style={[styles.numInput, { color: colors.neutrals.textPrimary, borderColor: colors.neutrals.border, backgroundColor: colors.neutrals.surface }]}
          autoComplete="tel"
        />
      </View>
      {hasError ? (
        <TText variant="caption" color={colors.status.error} style={{ marginTop: 6, marginLeft: 4 }}>
          {field.error}
        </TText>
      ) : null}
      {/* Prévisualisation E.164 : l'utilisateur voit le numéro FINAL complet
          (indicatif + national) — s'il a choisi le mauvais pays, il le repère
          immédiatement. Filet contre les numéros à même longueur qu'un autre
          pays ; la vérification OTP reste la validation définitive. */}
      {!hasError && field.valid && field.e164 ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6, marginLeft: 4 }}>
          <Ionicons name="checkmark-circle" size={14} color={colors.status.success} />
          <TText variant="caption" color={colors.status.success} style={{ marginLeft: 5 }}>
            Sera enregistré : {field.e164}
          </TText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: radii.lg,
  },
  dialBox: {
    minWidth: 84,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 14,
    borderWidth: 1,
    borderRadius: radii.lg,
  },
  numInput: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: radii.lg,
  },
});
