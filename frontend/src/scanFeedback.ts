/** Feedback scan : bip sonore + vibration de confirmation.
 *  Réutilisé par tous les scanners QR (agent PAYBID, client SENDBID). */
import { Audio } from "expo-av";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

let _sound: Audio.Sound | null = null;
let _paySound: Audio.Sound | null = null;

export async function scanFeedback() {
  try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
  if (Platform.OS === "web") return;
  try {
    if (!_sound) {
      const { sound } = await Audio.Sound.createAsync(
        require("../assets/sounds/beep.wav"), { shouldPlay: false });
      _sound = sound;
    }
    await _sound.replayAsync();
  } catch {}
}

/** Bip + vibration au succès d'un paiement (transfert, recharge, retrait). */
export async function paymentFeedback() {
  try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch {}
  if (Platform.OS === "web") return;
  try {
    if (!_paySound) {
      const { sound } = await Audio.Sound.createAsync(
        require("../assets/sounds/notify.wav"), { shouldPlay: false });
      _paySound = sound;
    }
    await _paySound.replayAsync();
  } catch {}
}
