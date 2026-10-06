/**
 * VerificationReminder — pop-up de rappel quotidien de vérification.
 *
 * Remplace VerificationShieldFloating (bouclier flottant supprimé) :
 *  - S'affiche max 1×/jour à l'ouverture de l'app tant que le compte
 *    n'est pas vérifié (email OU téléphone).
 *  - Boutons « Vérifier » / « Plus tard » + croix — toujours ignorable.
 *  - Héberge aussi la VerificationPopup (flux OTP) unique, montée au
 *    niveau racine pour être accessible depuis n'importe quel écran.
 */
import React, { useEffect, useRef, useState } from "react";
import { Modal, StyleSheet, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { TText } from "./TText";
import { Button } from "./Button";
import VerificationPopup from "./VerificationPopup";
import { api } from "../api";
import { useAuth } from "../store";
import { useVerifPopup } from "../uiState";
import { radii, spacing } from "../theme";
import { useThemedColors } from "../themeContext";
import { isFullyVerified } from "../utils/verification";

const storageKey = (userId: string) => `sb_verif_remind_${userId}`;
const todayKey = () => new Date().toISOString().slice(0, 10); // YYYY-MM-DD

export default function VerificationReminder() {
  const colors = useThemedColors();
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);
  const popupOpen = useVerifPopup((s) => s.open);
  const showPopup = useVerifPopup((s) => s.show);
  const hidePopup = useVerifPopup((s) => s.hide);

  const [reminderOpen, setReminderOpen] = useState(false);
  const checkedRef = useRef<string | null>(null);

  const needsVerification = !!user && !isFullyVerified(user);

  // Rappel quotidien : une seule fois par jour et par utilisateur.
  useEffect(() => {
    if (!needsVerification || !user?.id) return;
    if (checkedRef.current === user.id) return;
    checkedRef.current = user.id;
    let cancelled = false;
    (async () => {
      try {
        const last = await AsyncStorage.getItem(storageKey(user.id));
        if (cancelled || last === todayKey()) return;
        await AsyncStorage.setItem(storageKey(user.id), todayKey());
        if (!cancelled) setReminderOpen(true);
      } catch {
        if (!cancelled) setReminderOpen(true); // en cas d'erreur storage, on rappelle quand même
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, needsVerification]);

  const openVerification = () => {
    setReminderOpen(false);
    showPopup();
  };

  // Fermeture de la popup OTP : mémorise côté serveur que le rappel
  // post-1ère-connexion a été présenté, puis rafraîchit le profil.
  const handlePopupClose = async () => {
    hidePopup();
    try {
      await api.post("/auth/mark-verification-popup-shown");
      await refreshMe();
    } catch {}
  };

  if (!needsVerification) return null;

  return (
    <>
      {/* === Rappel quotidien (ignorable) === */}
      <Modal
        visible={reminderOpen && !popupOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setReminderOpen(false)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.sheet, { backgroundColor: colors.neutrals.surface }]}>
            <TouchableOpacity
              testID="verif-reminder-close"
              onPress={() => setReminderOpen(false)}
              style={styles.closeBtn}
              accessibilityLabel="Fermer"
            >
              <Ionicons name="close" size={20} color={colors.neutrals.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.iconWrap, { backgroundColor: "#FEF3C7" }]}>
              <Ionicons name="shield-checkmark-outline" size={28} color="#B45309" />
            </View>
            <TText variant="subtitle" weight="extraBold" align="center" style={{ marginTop: 10 }}>
              Vérifiez votre compte
            </TText>
            <TText variant="caption" color={colors.neutrals.textSecondary} align="center" style={{ marginTop: 8, lineHeight: 19 }}>
              Il est nécessaire de vérifier votre email et votre numéro de téléphone pour effectuer un transfert ou toute autre opération.
            </TText>

            <View style={{ width: "100%", marginTop: spacing.lg }}>
              <Button testID="verif-reminder-verify" title="Vérifier" onPress={openVerification} icon="shield-checkmark-outline" />
              <TouchableOpacity testID="verif-reminder-later" onPress={() => setReminderOpen(false)} style={{ alignSelf: "center", paddingVertical: 12 }}>
                <TText variant="caption" weight="semiBold" color={colors.neutrals.textSecondary}>
                  Plus tard
                </TText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* === Popup de vérification OTP (instance unique, niveau racine) === */}
      <VerificationPopup visible={popupOpen} onClose={handlePopupClose} />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  sheet: {
    width: "100%",
    maxWidth: 380,
    borderRadius: radii.xxl,
    padding: spacing.lg,
    paddingTop: spacing.xl,
    alignItems: "center",
  },
  closeBtn: {
    position: "absolute",
    top: 10,
    right: 10,
    padding: 8,
    zIndex: 2,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
