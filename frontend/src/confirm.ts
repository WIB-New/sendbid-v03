import { Alert, Platform } from "react-native";

/** Confirmation multiplateforme : window.confirm sur web, Alert natif
 *  sur iOS/Android. Alert.alert n'existe pas sur react-native-web —
 *  sans ce helper, les confirmations critiques passaient en silence. */
export function confirmAction(title: string, message: string, onConfirm: () => void, confirmLabel = "Confirmer", cancelLabel = "Annuler", onCancel?: () => void) {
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
