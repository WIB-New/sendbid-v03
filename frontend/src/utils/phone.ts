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
    return { ok: false, e164: null, country: null, error: PHONE_ERROR_MESSAGES.invalid, errorCode: "invalid" };
  }

  const parsed = parsePhoneNumberFromString(input, country);
  if (!parsed) {
    // Impossible à parser — si l'utilisateur a saisi un format international
    // d'un autre pays, message dédié.
    const detected = detectCountryFromInternational(input);
    const code: PhoneErrorCode = detected && country && detected !== country ? "country_mismatch" : "invalid";
    return { ok: false, e164: null, country: detected, error: PHONE_ERROR_MESSAGES[code], errorCode: code };
  }

  // Le pays détecté du numéro doit correspondre au pays sélectionné.
  if (country && parsed.country && parsed.country !== country) {
    return { ok: false, e164: null, country: parsed.country, error: PHONE_ERROR_MESSAGES.country_mismatch, errorCode: "country_mismatch" };
  }

  if (!parsed.isValid()) {
    const code: PhoneErrorCode = country ? "wrong_for_country" : "invalid";
    return {
      ok: false,
      e164: null,
      country: parsed.country ?? null,
      error: PHONE_ERROR_MESSAGES[code],
      errorCode: code,
    };
  }

  return { ok: true, e164: parsed.number, country: parsed.country ?? null, error: null, errorCode: null };
}
