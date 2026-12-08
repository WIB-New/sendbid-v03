import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, useWindowDimensions } from "react-native";

/**
 * useKeyboardPadding — padding-bottom à appliquer au contenu scrollable pour
 * que le clavier ne recouvre ni les champs ni les boutons.
 *
 * Pourquoi pas KeyboardAvoidingView ? Avec edge-to-edge (Android 15+ /
 * targetSdk 35+), le système NE redimensionne plus la fenêtre quand le clavier
 * s'ouvre : il glisse PAR-DESSUS le contenu. Sur les anciens Android,
 * adjustResize fonctionne encore — ajouter du padding en plus y produirait un
 * double décalage. Ce hook mesure donc l'espace DÉJÀ récupéré par le
 * redimensionnement système (hauteur max fenêtre − hauteur courante) et ne
 * compense que le reste. Résultat correct dans les deux mondes, et sur iOS.
 */
export function useKeyboardPadding(): number {
  const { height: windowH } = useWindowDimensions();
  const maxWindowH = useRef(windowH);
  const [kbHeight, setKbHeight] = useState(0);

  // La hauteur max observée = fenêtre sans clavier
  if (kbHeight === 0 && windowH > maxWindowH.current) {
    maxWindowH.current = windowH;
  }

  useEffect(() => {
    if (Platform.OS === "web") return; // le navigateur gère le scroll vers le champ focalisé
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (e) => setKbHeight(e.endCoordinates?.height ?? 0)
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKbHeight(0)
    );
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (kbHeight === 0) return 0;
  // Part du clavier déjà compensée par le redimensionnement système de la fenêtre
  const alreadyResized = Math.max(0, maxWindowH.current - windowH);
  return Math.max(0, kbHeight - alreadyResized);
}
