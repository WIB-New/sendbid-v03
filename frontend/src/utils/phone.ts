/**
 * Validation/formatage téléphone — source unique : libphonenumber-js.
 * Le code pays ISO-2 est la source de vérité ; l'indicatif en est dérivé.
 */
import {
  AsYouType,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";

export type PhoneErrorCode = "invalid" | "wrong_for_country" | "country_mismatch";

// Messages traduits selon la langue de l'app — plus jamais de français
// hardcodé dans une interface anglaise (et inversement).
const PHONE_ERROR_I18N: Record<PhoneErrorCode, Record<string, string>> = {
  invalid: {
    fr: "Numéro invalide", en: "Invalid phone number", es: "Número inválido",
    ar: "رقم الهاتف غير صالح", de: "Ungültige Telefonnummer", it: "Numero non valido", pt: "Número inválido",
  },
  wrong_for_country: {
    fr: "Numéro incorrect pour ce pays", en: "Incorrect number for this country",
    es: "Número incorrecto para este país", ar: "رقم غير صحيح لهذا البلد",
    de: "Nummer für dieses Land ungültig", it: "Numero errato per questo paese",
    pt: "Número incorreto para este país",
  },
  country_mismatch: {
    fr: "Le numéro ne correspond pas au pays sélectionné", en: "The number does not match the selected country",
    es: "El número no corresponde al país seleccionado", ar: "الرقم لا يطابق البلد المحدد",
    de: "Die Nummer passt nicht zum gewählten Land", it: "Il numero non corrisponde al paese selezionato",
    pt: "O número não corresponde ao país selecionado",
  },
};

export function phoneErrorMessage(code: PhoneErrorCode): string {
  let loc = "fr";
  try {
    // Import tardif pour éviter tout cycle utils ↔ i18n au chargement.
    const { i18n } = require("../i18n");
    loc = (i18n.locale?.split("-")[0] || "fr");
  } catch {}
  return PHONE_ERROR_I18N[code][loc] || PHONE_ERROR_I18N[code].fr;
}

/** @deprecated utiliser phoneErrorMessage(code) — conservé pour compatibilité. */
export const PHONE_ERROR_MESSAGES: Record<PhoneErrorCode, string> = {
  invalid: "Numéro invalide",
  wrong_for_country: "Numéro incorrect pour ce pays",
  country_mismatch: "Le numéro ne correspond pas au pays sélectionné",
};

export type PhoneValidation = {
  ok: boolean;
  e164: string | null;
  /** Pays ISO-2 détecté du numéro (null si non déterminé) */
  country: string | null;
  error: string | null;
  errorCode: PhoneErrorCode | null;
};

/** Indicatif "+237" dérivé du code pays ISO-2, ou "+" si pays inconnu. */
export function dialCodeForCountry(iso: string | null | undefined): string {
  if (!iso || !isSupportedCountry(iso as CountryCode)) return "+";
  return `+${getCountryCallingCode(iso as CountryCode)}`;
}

/** Formate la saisie nationale au fil de la frappe (ex. "6 12 34 56 78"). */
export function formatNationalInput(raw: string, countryIso: string | null | undefined): string {
  const formatter = isSupportedCountry((countryIso || "") as CountryCode)
    ? new AsYouType(countryIso as CountryCode)
    : new AsYouType();
  return formatter.input(raw);
}

/** Détecte le pays d'un numéro collé/saisi au format international "+237…". */
export function detectCountryFromInternational(raw: string): string | null {
  if (!raw.trim().startsWith("+")) return null;
  const parsed = parsePhoneNumberFromString(raw);
  return parsed?.country ?? null;
}

/**
 * Valide un numéro.
 * @param raw        numéro saisi (national ou international +…)
 * @param countryIso pays de résidence sélectionné (ISO-2) — contexte de parsing
 *                   et pays attendu.
 */
export function validatePhone(raw: string, countryIso?: string | null): PhoneValidation {
  const input = (raw || "").trim();
  const country = countryIso && isSupportedCountry(countryIso as CountryCode) ? (countryIso as CountryCode) : undefined;

  if (!input || !/[0-9]/.test(input)) {
    return { ok: false, e164: null, country: null, error: phoneErrorMessage("invalid"), errorCode: "invalid" };
  }

  const parsed = parsePhoneNumberFromString(input, country);
  if (!parsed) {
    // Impossible à parser — si l'utilisateur a saisi un format international
    // d'un autre pays, message dédié.
    const detected = detectCountryFromInternational(input);
    const code: PhoneErrorCode = detected && country && detected !== country ? "country_mismatch" : "invalid";
    return { ok: false, e164: null, country: detected, error: phoneErrorMessage(code), errorCode: code };
  }

  // Le pays détecté du numéro doit correspondre au pays sélectionné.
  if (country && parsed.country && parsed.country !== country) {
    return { ok: false, e164: null, country: parsed.country, error: phoneErrorMessage("country_mismatch"), errorCode: "country_mismatch" };
  }

  if (!parsed.isValid()) {
    const code: PhoneErrorCode = country ? "wrong_for_country" : "invalid";
    return {
      ok: false,
      e164: null,
      country: parsed.country ?? null,
      error: phoneErrorMessage(code),
      errorCode: code,
    };
  }

  return { ok: true, e164: parsed.number, country: parsed.country ?? null, error: null, errorCode: null };
}
