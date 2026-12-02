/**
 * CenteredModal — remplace les bottom-sheets par des cartes centrées.
 *
 * Retour testeur PAYBID : les fenêtres ouvertes en bas d'écran sont masquées
 * par la barre de navigation Android (boutons 3 points / gestuelle) et le
 * clavier recouvre les champs. Ce composant garantit :
 * - carte centrée verticalement + horizontalement (jamais collée en bas) ;
 * - padding safe-area (barre système jamais masquée) ;
 * - KeyboardAvoidingView : la carte remonte quand le clavier s'ouvre ;
 * - hauteur max 88% avec scroll interne si le contenu déborde ;
 * - fond assombri, fermeture au tap sur le backdrop (désactivable).
 *
 * Usage :
 *   <CenteredModal visible={open} onClose={() => setOpen(false)} colors={paybidColors}>
 *     ...contenu...
 *   </CenteredModal>
 */
import React from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { spacing, radii, colors as themeColors } from "../theme";

type ModalColors = { neutrals: { surface: string; border: string } };

type Props = {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Palette à utiliser pour la carte (SENDBID par défaut, passer paybidColors côté agent). */
  colors?: ModalColors;
  /** Empêche la fermeture au tap sur le fond (formulaires critiques). */
  disableBackdropClose?: boolean;
  /** Largeur max de la carte (web / tablette). */
  maxWidth?: number;
};

export default function CenteredModal({
  visible,
  onClose,
  children,
  colors = themeColors as ModalColors,
  disableBackdropClose = false,
  maxWidth = 460,
}: Props) {
  const insets = useSafeAreaInsets();
  // Bug affichage : maxHeight "88%" en % se résolvait mal sur certains
  // appareils → carte tronquée, boutons à moitié hors de la modale.
  // Hauteur calculée en pixels = fiable partout.
  const { height: winH } = useWindowDimensions();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.flex}
        // Android gère le clavier via adjustResize (manifest) — "height"
        // compressait la carte et la faisait déborder hors écran.
        behavior={"padding"}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.backdrop,
            {
              paddingTop: Math.max(insets.top, spacing.lg),
              paddingBottom: Math.max(insets.bottom, spacing.lg),
              paddingHorizontal: spacing.lg,
            },
          ]}
          onPress={disableBackdropClose ? undefined : onClose}
        >
          <TouchableOpacity activeOpacity={1} onPress={() => {}} style={{ width: "100%", maxWidth }}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.neutrals.surface,
                  borderColor: colors.neutrals.border,
                  maxHeight: winH * 0.88,
                },
              ]}
            >
              <TouchableOpacity
                onPress={onClose}
                accessibilityLabel="Fermer"
                accessibilityRole="button"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={{
                  position: "absolute", top: 10, right: 10, zIndex: 10,
                  width: 30, height: 30, borderRadius: 15,
                  backgroundColor: "rgba(0,0,0,0.06)",
                  alignItems: "center", justifyContent: "center",
                }}
              >
                <Ionicons name="close" size={17} color="#666" />
              </TouchableOpacity>
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: spacing.lg, paddingTop: spacing.xl }}
              >
                {children}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    width: "100%",
    alignSelf: "center",
    borderRadius: radii.xxl,
    borderWidth: 1,
    overflow: "hidden",
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
});
