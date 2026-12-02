import { Alert, Platform } from "react-native";

/**
 * confirmAction — bus de confirmation global (même pattern que toastBus).
 * Le ConfirmHost monté à la racine affiche la modale designée
 * (ConfirmModal — carte centrée façon maquettes) pour TOUS les appels.
 * Fallback window.confirm / Alert natif si l'hôte n'est pas encore monté.
 */
export type ConfirmRequest = {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel?: () => void;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
};

let _handler: ((req: ConfirmRequest) => void) | null = null;

/** Réservé au ConfirmHost — enregistre/désenregistre l'afficheur réel. */
export function registerConfirmHandler(fn: (req: ConfirmRequest) => void) {
  _handler = fn;
  return () => {
    _handler = null;
  };
}

export function confirmAction(
  title: string,
  message: string,
  onConfirm: () => void,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  onCancel?: () => void,
  danger = true,
) {
  if (_handler) {
    _handler({ title, message, onConfirm, onCancel, confirmLabel, cancelLabel, danger });
    return;
  }
  if (Platform.OS === "web") {
    if ((window as any).confirm(`${title}\n\n${message}`)) onConfirm();
    else onCancel?.();
    return;
  }
  Alert.alert(title, message, [
    { text: cancelLabel, style: "cancel", onPress: onCancel },
    { text: confirmLabel, style: "destructive", onPress: onConfirm },
  ]);
}
