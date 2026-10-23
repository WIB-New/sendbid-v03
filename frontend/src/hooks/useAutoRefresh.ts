/**
 * useAutoRefresh — rafraîchissement automatique des écrans.
 *
 * Appelle `load()` périodiquement tant que l'écran est focalisé ET que
 * l'app est au premier plan. Seul le tick périodique est déclenché ici —
 * le chargement initial reste géré par le useFocusEffect existant de l'écran.
 *
 * Garde-fous :
 * - pas de tick concurrent (un load en cours bloque le suivant)
 * - suspendu quand l'app passe en arrière-plan (AppState)
 * - le loader n'est jamais appelé si l'écran perd le focus
 *
 * Usage :
 *   const load = useCallback(async () => { ... }, []);
 *   useFocusEffect(useCallback(() => { load(); }, [load]));
 *   useAutoRefresh(load, 20000);  // re-poll toutes les 20s
 */
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

export function useAutoRefresh(load: () => void | Promise<void>, intervalMs = 20000) {
  const running = useRef(false);
  const loadRef = useRef(load);
  loadRef.current = load;

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      const tick = async () => {
        if (!mounted || running.current) return;
        if (AppState.currentState !== "active") return;
        running.current = true;
        try {
          await loadRef.current();
        } catch {
          /* l'écran gère son propre affichage d'erreur */
        } finally {
          running.current = false;
        }
      };
      const timer = setInterval(tick, intervalMs);
      return () => {
        mounted = false;
        clearInterval(timer);
      };
    }, [intervalMs]),
  );
}
