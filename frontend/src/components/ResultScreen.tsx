import React, { useEffect, useRef } from "react";
import { View, Animated, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { Button } from "./Button";
import { colors, spacing, radii } from "../theme";

export type ResultKind = "success" | "warning" | "error" | "info";

const KIND_CONFIG: Record<ResultKind, { icon: string; color: string; soft: string }> = {
  success: { icon: "checkmark-circle", color: colors.status.success, soft: colors.overlays.successSoft },
  warning: { icon: "warning", color: colors.status.pending, soft: colors.overlays.pendingSoft },
  error: { icon: "close-circle", color: colors.status.error, soft: colors.overlays.errorSoft },
  info: { icon: "information-circle", color: colors.status.info, soft: colors.overlays.infoSoft },
};

/**
 * Écran de résultat réutilisable — succès, avertissement, erreur, information.
 * Centré sur l'écran, icône animée (rebond à l'arrivée), titre + message +
 * action principale et action secondaire optionnelles.
 *
 * Usage :
 *   <ResultScreen kind="success" title="Recharge confirmée"
 *     message="+25 000 Francs CFA crédités"
 *     actionLabel="Retour au portefeuille" onAction={...} />
 */
export function ResultScreen({
  kind,
  title,
  message,
  actionLabel,
  actionIcon,
  onAction,
  secondaryLabel,
  onSecondary,
  testID,
}: {
  kind: ResultKind;
  title: string;
  message?: string;
  actionLabel?: string;
  actionIcon?: any;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  testID?: string;
}) {
  const cfg = KIND_CONFIG[kind];
  const scale = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 12 }),
      Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }),
    ]).start();
  }, [scale, fade]);

  return (
    <View testID={testID} style={styles.wrap}>
      <Animated.View style={[styles.iconCircle, { backgroundColor: cfg.soft, transform: [{ scale }] }]}>
        <Ionicons name={cfg.icon as any} size={52} color={cfg.color} />
      </Animated.View>
      <Animated.View style={{ opacity: fade, alignItems: "center", width: "100%" }}>
        <TText variant="title" weight="extraBold" align="center" style={{ marginTop: spacing.lg }}>
          {title}
        </TText>
        {message ? (
          <TText variant="body" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: spacing.sm, paddingHorizontal: spacing.lg }}>
            {message}
          </TText>
        ) : null}
        {actionLabel && onAction ? (
          <Button title={actionLabel} icon={actionIcon} onPress={onAction} style={{ marginTop: spacing.xl, alignSelf: "stretch" }} />
        ) : null}
        {secondaryLabel && onSecondary ? (
          <Button title={secondaryLabel} variant="ghost" onPress={onSecondary} style={{ marginTop: spacing.sm, alignSelf: "stretch" }} />
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: spacing.xxxl },
  iconCircle: { width: 96, height: 96, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
});
