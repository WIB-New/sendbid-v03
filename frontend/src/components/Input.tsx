import React, { forwardRef, useState } from "react";
import { TextInput, View, StyleSheet, TextInputProps, TouchableOpacity, Platform, Dimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { radii, spacing, fontFamily, fontSize } from "../theme";
import { useThemeTokens } from "../themeContext";
import { TText } from "./TText";
import { useLocale } from "../i18n";
import { tr } from "../i18n/dict";

type Props = TextInputProps & {
  label?: string;
  error?: string | null;
  icon?: keyof typeof Ionicons.glyphMap;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  onRightPress?: () => void;
  passwordToggle?: boolean;
  hint?: string;
  testID?: string;
  labelColor?: string;
  /** Surcharge du fond du conteneur (utile pour forcer blanc sur thèmes sombres). */
  boxStyle?: any;
};

export const isValidEmail = (value: string) => value.trim().length <= 254 && /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(value.trim());

export const Input = forwardRef<TextInput, Props>(function Input(
  { label, error: providedError, icon, rightIcon, onRightPress, passwordToggle, hint, secureTextEntry, testID, style, labelColor, boxStyle, onBlur, ...rest },
  ref,
) {
  const { tokens } = useThemeTokens();
  useLocale((s) => s.locale);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry);
  const [touched, setTouched] = useState(false);
  const error = (providedError ? tr(providedError) : null) || (touched && rest.keyboardType === "email-address" && rest.value && !isValidEmail(rest.value) ? tr("Saisissez une adresse email valide (ex. nom@domaine.com).") : null);
  return (
    <View style={{ width: "100%", marginBottom: spacing.md }}>
      {label ? (
        <TText variant="caption" weight="semiBold" color={labelColor || tokens.neutrals.textSecondary} style={{ marginBottom: 6 }}>
          {label}
        </TText>
      ) : null}
      <View
        style={[
          styles.box,
          {
            backgroundColor: tokens.neutrals.surface,
            borderColor: error ? tokens.status.error : focused ? tokens.primary.base : tokens.neutrals.border,
          },
          boxStyle,
        ]}
      >
        {icon ? <Ionicons name={icon} size={18} color={tokens.neutrals.textSecondary} style={{ marginRight: 8 }} /> : null}
        <TextInput
          ref={ref}
          testID={testID}
          placeholderTextColor={tokens.neutrals.textTertiary}
          onFocus={() => setFocused(true)}
          onBlur={(event) => { setFocused(false); setTouched(true); onBlur?.(event); }}
          autoCorrect={rest.keyboardType === "email-address" ? false : undefined}
          secureTextEntry={passwordToggle ? hidden : secureTextEntry}
          style={[
            {
              flex: 1,
              fontFamily: fontFamily.regular,
              fontSize: fontSize.base,
              color: tokens.neutrals.textPrimary,
              paddingVertical: 0,
              // Désactive l'outline noir par défaut du navigateur en RN Web
              ...(Platform.OS === "web" ? { outlineStyle: "none", outlineWidth: 0 } : {}),
            } as any,
            style as any,
          ]}
          {...rest}
          placeholder={typeof rest.placeholder === "string" ? tr(rest.placeholder) : rest.placeholder}
        />
        {passwordToggle ? (
          <TouchableOpacity onPress={() => setHidden((p) => !p)} hitSlop={10}>
            <Ionicons name={hidden ? "eye-outline" : "eye-off-outline"} size={20} color={tokens.neutrals.textSecondary} />
          </TouchableOpacity>
        ) : rightIcon ? (
          <TouchableOpacity onPress={onRightPress} hitSlop={10}>
            <Ionicons name={rightIcon} size={20} color={tokens.neutrals.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? (
        <TText variant="caption" color={tokens.status.error} style={{ marginTop: 4 }}>
          {error}
        </TText>
      ) : hint ? (
        <TText variant="caption" color={tokens.neutrals.textTertiary} style={{ marginTop: 4 }}>
          {hint}
        </TText>
      ) : null}
    </View>
  );
});

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const INPUT_HEIGHT = SCREEN_WIDTH < 380 ? 52 : 56;

const styles = StyleSheet.create({
  box: {
    height: INPUT_HEIGHT,
    borderRadius: radii.xl,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
  },
});
