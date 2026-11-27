import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/** True quand le clavier virtuel est visible — permet de replier les
 *  zones décoratives (hero) pour laisser la place aux formulaires. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return undefined;
    const show = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return visible;
}
