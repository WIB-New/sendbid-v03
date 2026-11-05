/**
 * ResultModal — composant réutilisable pour présenter un résultat d'opération.
 *
 * Un seul composant pour tous les cas "résultat" de l'app :
 *   <ResultModal visible type="success" title="..." message="..." primaryAction={{label,onPress}} secondaryAction={{label,onPress}} details={[{label,value}]} />
 *
 * - type "success" | "error" | "warning" | "info" → icône + couleur de marque
 * - details : lignes clé/valeur optionnelles (montant, référence…)
 * - primaryAction : bouton principal (action métier)
 * - secondaryAction : lien discret (fermer, réessayer…)
 *
 * Rendu professionnel : icône dans un cercle coloré, titre centré, message
 * explicatif, carte de détails optionnelle, boutons d'action clairs.
 */
import React from "react";
import { View, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import CenteredModal from "./CenteredModal";
import { TText } from "./TText";
import { Button } from "./Button";
import { spacing, radii } from "../theme";

export type ResultType = "success" | "error" | "warning" | "info";

type Action = { label: string; onPress: () => void; icon?: any };
type Detail = { label: string; value: string };

type Props = {
  visible: boolean;
  onClose: () => void;
  type?: ResultType;
  title: string;
  message?: string;
  details?: Detail[];
  primaryAction?: Action;
  secondaryAction?: Action;
  /** Couleurs optionnelles (paybidColors côté agent — sinon palette SENDBID). */
  colors?: any;
  disableBackdropClose?: boolean;
};

const CONF: Record<ResultType, { icon: any; color: string; soft: string }> = {
  success: { icon: "checkmark-circle", color: "#16A34A", soft: "#E6F8F0" },
  error:   { icon: "close-circle",     color: "#EF4444", soft: "#FEE2E2" },
  warning: { icon: "alert-circle",     color: "#F59E0B", soft: "#FEF3C7" },
  info:    { icon: "information-circle", color: "#3B82F6", soft: "#DBEAFE" },
};

export default function ResultModal({
  visible,
  onClose,
  type = "info",
  title,
  message,
  details,
  primaryAction,
  secondaryAction,
  colors,
  disableBackdropClose = false,
}: Props) {
  const c = CONF[type];
  const palette = colors;
  return (
    <CenteredModal visible={visible} onClose={onClose} colors={palette} disableBackdropClose={disableBackdropClose}>
      <View style={styles.wrap}>
        <View style={[styles.iconWrap, { backgroundColor: c.soft }]}>
          <Ionicons name={c.icon} size={44} color={c.color} />
        </View>
        <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: spacing.md }}>{title}</TText>
        {message ? (
          <TText variant="caption" color={palette?.neutrals?.textSecondary || "#6B7280"} align="center" style={{ marginTop: 6, lineHeight: 17 }}>
            {message}
          </TText>
        ) : null}
        {details && details.length > 0 ? (
          <View style={[styles.detailsCard, { borderColor: palette?.neutrals?.border || "#E5E7EB" }]}>
            {details.map((d, i) => (
              <View key={i} style={[styles.detailRow, i < details.length - 1 && { borderBottomWidth: 1, borderBottomColor: palette?.neutrals?.border || "#E5E7EB" }]}>
                <TText variant="caption" color={palette?.neutrals?.textSecondary || "#6B7280"} style={{ flex: 1 }}>{d.label}</TText>
                <TText variant="caption" weight="extraBold">{d.value}</TText>
              </View>
            ))}
          </View>
        ) : null}
        {primaryAction ? (
          <Button
            title={primaryAction.label}
            icon={primaryAction.icon}
            onPress={primaryAction.onPress}
            style={{ marginTop: spacing.lg, width: "100%", backgroundColor: palette?.primary?.base || "#022a6b" }}
          />
        ) : null}
        {secondaryAction ? (
          <TouchableOpacity onPress={secondaryAction.onPress} style={{ marginTop: spacing.sm, padding: 8, flexDirection: "row", alignItems: "center" }}>
            {secondaryAction.icon ? <Ionicons name={secondaryAction.icon} size={14} color={palette?.neutrals?.textTertiary || "#9CA3AF"} /> : null}
            <TText variant="caption" color={palette?.neutrals?.textTertiary || "#9CA3AF"} style={secondaryAction.icon ? { marginLeft: 4 } : undefined}>
              {secondaryAction.label}
            </TText>
          </TouchableOpacity>
        ) : null}
      </View>
    </CenteredModal>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  iconWrap: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  detailsCard: { width: "100%", borderWidth: 1, borderRadius: radii.lg, marginTop: spacing.md, overflow: "hidden" },
  detailRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});
