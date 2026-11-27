/**
 * ConfirmModal — confirmation visuelle pour les actions sensibles PAYBID.
 *
 * Remplace window.confirm / Alert.alert par une carte centrée au design de
 * l'app (cohérent mobile + web PC). Usage :
 *   <ConfirmModal visible={confirmLogout} title="Se déconnecter"
 *     message="Voulez-vous vraiment quitter ?" confirmLabel="Se déconnecter"
 *     danger onConfirm={onLogout} onCancel={() => setConfirmLogout(false)} />
 */
import React from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import CenteredModal from "./CenteredModal";
import { TText } from "./TText";
import { useThemedPaybidColors } from "../themeContext";
import { paybidColors as staticColors } from "../paybidTheme";
import { spacing, radii } from "../theme";

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  icon?: string;
  /** Rouge destructif (déconnexion, suppression…). Défaut : primaire. */
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Palette SendBid ou PayBid — les deux partagent les clés utilisées ici. */
  colors?: any;
};

export default function ConfirmModal({
  visible, title, message, confirmLabel = "Confirmer", cancelLabel = "Annuler",
  icon, danger, busy, onConfirm, onCancel, colors,
}: Props) {
  const themed = useThemedPaybidColors();
  const c = colors || themed;
  const accent = danger ? c.status.error : c.primary.base;
  return (
    <CenteredModal visible={visible} onClose={busy ? () => {} : onCancel} colors={c} maxWidth={400}>
      <View style={{ alignItems: "center" }}>
        <View style={[styles.iconWrap, { backgroundColor: danger ? c.overlays.errorSoft : c.overlays.pendingSoft }]}>
          <Ionicons name={(icon || (danger ? "warning-outline" : "help-circle-outline")) as any} size={30} color={accent} />
        </View>
        <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 12 }}>{title}</TText>
        {message ? (
          <TText variant="caption" color={c.neutrals.textSecondary} align="center" style={{ marginTop: 6 }}>{message}</TText>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: spacing.lg }}>
        <TouchableOpacity style={[styles.btn, { borderColor: c.neutrals.border }]} onPress={onCancel} disabled={busy}>
          <TText weight="bold" color={c.neutrals.textSecondary}>{cancelLabel}</TText>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btn, { backgroundColor: accent, borderColor: accent }]} onPress={onConfirm} disabled={busy}>
          <TText weight="extraBold" color="white">{busy ? "…" : confirmLabel}</TText>
        </TouchableOpacity>
      </View>
    </CenteredModal>
  );
}

const styles = StyleSheet.create({
  iconWrap: { width: 56, height: 56, borderRadius: radii.full, alignItems: "center", justifyContent: "center" },
  btn: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: radii.full, paddingVertical: 13, borderWidth: 1 },
});
