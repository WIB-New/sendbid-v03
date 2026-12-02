/**
 * Conversion code pays ISO-2 → nom de pays lisible.
 *
 * Règle produit (retour boss) : jamais d'ISO affiché dans l'app —
 * on affiche toujours le nom du pays ("Cameroun", pas "CM").
 *
 * Stratégie :
 *  1. `Intl.DisplayNames` (disponible web + Hermes moderne) → traduit dans
 *     la langue de l'utilisateur.
 *  2. Table statique française en secours (couvre tous les corridors SENDBID).
 *  3. Ultime recours : le code lui-même (ne devrait jamais arriver).
 */
import { i18n } from "../i18n";

/** Noms français des pays des corridors SENDBID (secours si Intl indisponible). */
const FR_NAMES: Record<string, string> = {
  // Afrique
  MA: "Maroc", DZ: "Algérie", TN: "Tunisie", LY: "Libye", GM: "Gambie",
  SN: "Sénégal", MR: "Mauritanie", ML: "Mali", GN: "Guinée", CI: "Côte d'Ivoire",
  BF: "Burkina Faso", NE: "Niger", TG: "Togo", BJ: "Bénin", MU: "Maurice",
  LR: "Libéria", SL: "Sierra Leone", GH: "Ghana", NG: "Nigeria", TD: "Tchad",
  CF: "Centrafrique", CM: "Cameroun", CV: "Cap-Vert", ST: "São Tomé-et-Principe", GQ: "Guinée équatoriale",
  GA: "Gabon", CG: "Congo", CD: "RD Congo", AO: "Angola", GW: "Guinée-Bissau",
  SC: "Seychelles", SD: "Soudan", RW: "Rwanda", ET: "Éthiopie", SO: "Somalie",
  DJ: "Djibouti", KE: "Kenya", TZ: "Tanzanie", UG: "Ouganda", BI: "Burundi",
  MZ: "Mozambique", ZM: "Zambie", MG: "Madagascar", RE: "La Réunion", ZW: "Zimbabwe",
  NA: "Namibie", MW: "Malawi", LS: "Lesotho", BW: "Botswana", SZ: "Eswatini",
  ZA: "Afrique du Sud", EG: "Égypte",
  // Europe
  FR: "France", ES: "Espagne", IT: "Italie", GB: "Royaume-Uni", DE: "Allemagne",
  NL: "Pays-Bas", BE: "Belgique", PT: "Portugal", CH: "Suisse", AT: "Autriche",
  DK: "Danemark", SE: "Suède", NO: "Norvège", PL: "Pologne", GR: "Grèce",
  IE: "Irlande", FI: "Finlande", LU: "Luxembourg", MT: "Malte", CY: "Chypre",
  CZ: "Tchéquie", SK: "Slovaquie", HU: "Hongrie", RO: "Roumanie", BG: "Bulgarie",
  HR: "Croatie", SI: "Slovénie", EE: "Estonie", LV: "Lettonie", LT: "Lituanie",
  IS: "Islande",
  // Amérique
  US: "États-Unis", CA: "Canada", MX: "Mexique",
  AR: "Argentine", BR: "Brésil", CL: "Chili", CO: "Colombie", VE: "Venezuela",
  PE: "Pérou", EC: "Équateur", PY: "Paraguay", UY: "Uruguay", BO: "Bolivie",
  // Asie
  CN: "Chine", IN: "Inde", JP: "Japon", KR: "Corée du Sud", ID: "Indonésie",
  PH: "Philippines", TH: "Thaïlande", VN: "Viêt Nam", MY: "Malaisie", SG: "Singapour",
  PK: "Pakistan", BD: "Bangladesh", LK: "Sri Lanka", MM: "Birmanie", IR: "Iran",
  TR: "Turquie",
  // MENA
  SA: "Arabie saoudite", AE: "Émirats arabes unis", IL: "Israël", LB: "Liban", JO: "Jordanie",
  SY: "Syrie", IQ: "Irak", KW: "Koweït", OM: "Oman", PS: "Palestine",
  BH: "Bahreïn", QA: "Qatar", YE: "Yémen",
  // Océanie
  AU: "Australie", NZ: "Nouvelle-Zélande",
};

const displayNamesCache: Record<string, Intl.DisplayNames | null> = {};

function intlDisplayNames(locale: string): Intl.DisplayNames | null {
  if (!(locale in displayNamesCache)) {
    try {
      if (typeof Intl !== "undefined" && (Intl as any).DisplayNames) {
        displayNamesCache[locale] = new (Intl as any).DisplayNames([locale], { type: "region" });
      } else {
        displayNamesCache[locale] = null;
      }
    } catch {
      displayNamesCache[locale] = null;
    }
  }
  return displayNamesCache[locale] || null;
}

/**
 * Nom lisible d'un pays depuis son code ISO-2.
 * @param iso  ex. "CM"
 * @param locale  langue voulue (défaut : langue courante de l'app, sinon fr)
 */
export function countryName(iso: string | null | undefined, locale?: string): string {
  const code = String(iso || "").trim().toUpperCase();
  if (!code) return "";
  const lang = (locale || i18n?.locale || "fr").split("-")[0];
  const dn = intlDisplayNames(lang);
  if (dn) {
    try {
      const name = dn.of(code);
      // Intl renvoie le code lui-même quand il ne connaît pas la région.
      if (name && name !== code) return name;
    } catch {}
  }
  return FR_NAMES[code] || code;
}

/** Résout une saisie utilisateur (nom ou code ISO) vers le code ISO-2, ou null. */
export function resolveCountryInput(input: string): string | null {
  const v = String(input || "").trim();
  if (!v) return null;
  if (/^[A-Za-z]{2}$/.test(v)) {
    const code = v.toUpperCase();
    if (FR_NAMES[code]) return code;
    const dn = intlDisplayNames("fr");
    try { if (dn && dn.of(code) && dn.of(code) !== code) return code; } catch {}
    return null;
  }
  // Saisie d'un nom : compare aux noms français connus (insensible casse/accents légers)
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const needle = norm(v);
  for (const [code, name] of Object.entries(FR_NAMES)) {
    if (norm(name) === needle) return code;
  }
  return null;
}
