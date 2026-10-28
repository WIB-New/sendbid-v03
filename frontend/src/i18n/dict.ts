/**
 * dict — traduction par chaîne-source française.
 *
 * Les écrans contiennent beaucoup de texte français en dur (sans clés t()).
 * Plutôt que de réécrire chaque écran, `tr()` traduit la chaîne source :
 *   - locale "fr" → retourne la source telle quelle
 *   - autre locale → lookup dans le dictionnaire de cette langue
 *   - clé absente → fallback français (dégradation gracieuse)
 *
 * Utilisé automatiquement par TText sur ses enfants string, et par les
 * composants partagés (Input placeholder/hint, toasts…).
 */
import { i18n } from "./index";

import en from "./dict_en";
import ar from "./dict_ar";
import es from "./dict_es";
import de from "./dict_de";
import it from "./dict_it";
import pt from "./dict_pt";

const DICTS: Record<string, Record<string, string>> = { en, ar, es, de, it, pt };

/** Traduit une chaîne française source vers la locale active. */
export function tr(source: string): string {
  const loc = (i18n.locale as string) || "fr";
  if (loc === "fr") return source;
  const dict = DICTS[loc];
  if (!dict) return source;
  const key = source.replace(/\s+/g, " ").trim();
  return dict[key] ?? source;
}
