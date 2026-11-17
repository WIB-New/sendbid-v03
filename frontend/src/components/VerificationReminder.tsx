/**
 * VerificationReminder — hôte unique de la VerificationPopup (flux OTP).
 *
 * Le rappel quotidien en pop-up est remplacé par les bandeaux d'alerte en
 * haut de l'accueil (VerificationBanners). Ce composant ne montre plus
 * aucune fenêtre automatique : il expose seulement la popup OTP, ouverte
 * à la demande via useVerifPopup().show() (bandeau accueil, icônes, écrans
 * de sécurité…).
 */
import React from "react";
import VerificationPopup from "./VerificationPopup";
import { api } from "../api";
import { useAuth } from "../store";
import { useVerifPopup } from "../uiState";
import { isFullyVerified } from "../utils/verification";

export default function VerificationReminder() {
  const user = useAuth((s) => s.user);
  const refreshMe = useAuth((s) => s.refreshMe);
  const popupOpen = useVerifPopup((s) => s.open);
  const hidePopup = useVerifPopup((s) => s.hide);

  const needsVerification = !!user && !isFullyVerified(user);
  if (!needsVerification) return null;

  // Fermeture de la popup OTP : mémorise côté serveur que la vérification
  // a été présentée, puis rafraîchit le profil.
  const handlePopupClose = async () => {
    hidePopup();
    try {
      await api.post("/auth/mark-verification-popup-shown");
      await refreshMe();
    } catch {}
  };

  return <VerificationPopup visible={popupOpen} onClose={handlePopupClose} />;
}
