import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

/** True quand le clavier virtuel est visible — permet de replier les
 *  zones décoratives (hero) pour laisser la place aux formulaires. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") {
      const vv = window.visualViewport;
      // Clavier virtuel détecté uniquement quand LES 3 conditions sont réunies :
      // 1) un champ de texte a le focus, 2) appareil tactile (pointer: coarse),
      // 3) le viewport a réellement rétréci (>20%) par rapport à sa hauteur max.
      // Sans le rétrécissement réel, un simple clic dans un champ sur PC tactile
      // replierait le hero à tort — et sans le coarse pointer, un zoom desktop
      // ferait de même.
      const isField = (el: EventTarget | null) =>
        el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
      let base = vv?.height ?? window.innerHeight;
      const check = () => {
        const focused = isField(document.activeElement);
        const h = vv?.height ?? window.innerHeight;
        if (!focused) base = Math.max(base, h);
        setVisible(focused && coarse && h < base * 0.8);
      };
      const onBlur = () => setTimeout(check, 120);
      vv?.addEventListener("resize", check);
      document.addEventListener("focusin", check);
      document.addEventListener("focusout", onBlur);
      return () => {
        vv?.removeEventListener("resize", check);
        document.removeEventListener("focusin", check);
        document.removeEventListener("focusout", onBlur);
      };
    }
    const show = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return visible;
}
