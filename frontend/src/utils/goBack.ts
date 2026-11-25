import type { Router } from "expo-router";

/**
 * Retour arrière sûr : si la pile de navigation est vide (arrivée directe
 * par URL sur le web — le collègue ouvre le lien signup en plein écran),
 * router.back() ne fait rien et l'utilisateur reste coincé. Dans ce cas on
 * rebascule vers `fallback` (par défaut "/", qui re-route selon la session).
 */
export function goBack(router: Router, fallback: string = "/") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as any);
}
