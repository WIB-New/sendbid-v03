/**
 * Formatage monétaire global SENDBID/PAYBID — 12/06/2026 (item 2).
 *
 * Format européen UNIQUE pour TOUTE l'app :
 *   - Séparateur de milliers : « »  (espace — groupes de 3 chiffres)
 *   - Séparateur décimal     : « , »  (virgule)
 *   - 2 décimales fixes
 *   - Devise positionnée après le montant, séparée par un espace insécable
 *
 * Exemples :
 *   formatMoney(1500.5)            → "1 500,50 EUR"
 *   formatMoney(1500.5, "XOF")     → "1 500,50 XOF"
 *   formatMoney(0)                  → "0,00 EUR"
 *   formatMoney(1234567.89, "EUR")  → "1 234 567,89 EUR"
 *   formatMoney(2.5, "EUR", { withCurrency: false }) → "2,50"
 */
import { localeTag } from "../i18n";

export type MoneyOpts = {
  withCurrency?: boolean;   // par défaut true
  decimals?: number;        // par défaut 2
  symbol?: boolean;         // si true, remplace "EUR" par "€", "USD" par "$"
};

// Catalogue unique des devises supportées (EUR + corridors Afrique/monde)
// — source de vérité partagée par Portefeuille, Préférences, ouverture de
// portefeuille, convertisseur. Toute devise ajoutée ici apparaît partout.
export const SUPPORTED_CURRENCIES: string[] = [
  "EUR", "USD", "GBP", "CHF", "CAD", "AUD", "JPY", "CNY",
  "XOF", "XAF", "MAD", "TND", "DZD", "EGP", "NGN", "GHS", "KES",
  "ZAR", "RWF", "UGX", "TZS", "ETB", "MWK", "MZN", "AOA", "CDF",
  "SLL", "GMD", "GNF", "MGA", "MUR", "BIF",
];

/**
 * Libellé d'affichage d'une devise — décision produit : les codes ISO
 * XOF/XAF ne sont JAMAIS montrés à l'utilisateur ; on affiche « Francs CFA ».
 * Les codes ISO restent utilisés en interne (API, logique, clés) — cette
 * fonction est purement cosmétique et ne doit être appliquée qu'au rendu.
 */
export function currencyLabel(code: string | null | undefined): string {
  const c = (code || "").toUpperCase();
  if (c === "XOF" || c === "XAF") return "Francs CFA";
  return c || "";
}

// Symboles courts pour TOUTES les devises supportées — règle produit :
// aucun code ISO (XAF, XOF, EUR…) ne doit apparaître dans l'interface.
// Les codes restent la source de vérité côté serveur / API.
export const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: "€",
  USD: "$",
  GBP: "£",
  CHF: "CHF",
  CAD: "C$",
  AUD: "A$",
  JPY: "¥",
  CNY: "¥",
  XOF: "FCFA",
  XAF: "FCFA",
  MAD: "DH",
  TND: "DT",
  DZD: "DA",
  EGP: "E£",
  NGN: "₦",
  GHS: "₵",
  KES: "KSh",
  ZAR: "R",
  RWF: "FRw",
  UGX: "USh",
  TZS: "TSh",
  ETB: "Br",
  MWK: "MK",
  MZN: "MT",
  AOA: "Kz",
  CDF: "FC",
  SLL: "Le",
  GMD: "D",
  GNF: "FG",
  MGA: "Ar",
  MUR: "₨",
  BIF: "FBu",
};

/**
 * Affichage compact d'une devise à côté d'un montant : symbole si connu
 * (€, FCFA, C$…), libellé sinon. Garantit que XOF/XAF n'apparaissent
 * JAMAIS comme codes ISO bruts dans l'UI.
 *   ccy("XAF") → "FCFA"   ccy("EUR") → "€"   ccy("NGN") → "NGN"
 */
export function ccy(code: string | null | undefined): string {
  const c = (code || "").toUpperCase();
  return CURRENCY_SYMBOLS[c] || currencyLabel(c);
}

export function formatMoney(amount: number | string | null | undefined, currency: string = "EUR", opts: MoneyOpts = {}): string {
  const withCurrency = opts.withCurrency !== false;
  const decimals = opts.decimals ?? 2;
  const useSymbol = opts.symbol === true;

  const n = Number(amount);
  if (!Number.isFinite(n)) {
    return withCurrency ? `0,00 ${useSymbol ? (CURRENCY_SYMBOLS[currency] || currencyLabel(currency)) : currencyLabel(currency)}` : "0,00";
  }

  // Format avec Intl dans la locale active — produit "1 500,50" en fr-FR.
  // Tous les types d'espaces de groupement (normal, insécable U+00A0, fine
  // U+202F) sont normalisés en espace insécable pour ne jamais couper le montant.
  const normalized = new Intl.NumberFormat(localeTag(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: true,
  }).format(n).replace(/[\s\u00A0\u202F]/g, "\u00A0");

  if (!withCurrency) return normalized;
  const cur = useSymbol ? (CURRENCY_SYMBOLS[currency] || currencyLabel(currency)) : currencyLabel(currency);
  return `${normalized} ${cur}`;
}

/**
 * Masquage du montant (mode "œil fermé") : conserve la devise.
 */
export function maskMoney(currency: string = "EUR"): string {
  return `•••••• ${currencyLabel(currency)}`;
}
