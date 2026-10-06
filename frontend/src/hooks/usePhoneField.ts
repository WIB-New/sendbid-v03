import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  dialCodeForCountry,
  detectCountryFromInternational,
  formatNationalInput,
  validatePhone,
} from "../utils/phone";

export type UsePhoneFieldOptions = {
  /** Pays ISO-2 initial (optionnel). */
  initialCountry?: string | null;
  /** Appelé quand un numéro collé "+237…" détecte un autre pays. */
  onCountryDetected?: (iso: string) => void;
};

export type PhoneField = {
  /** Code pays ISO-2 actuellement sélectionné (source de vérité). */
  countryIso: string | null;
  /** Indicatif dérivé du pays (ex. "+237"), lecture seule. */
  dialCode: string;
  /** Valeur affichée dans le champ numéro (formatée AsYouType). */
  displayValue: string;
  /** Numéro normalisé E.164 (null tant que non valide). */
  e164: string | null;
  /** Message d'erreur à afficher (null si OK ou pas encore touché). */
  error: string | null;
  /** true si le numéro courant est valide. */
  valid: boolean;
  /** Changement de pays : maj l'indicatif + revalide le numéro saisi. */
  setCountryIso: (iso: string | null) => void;
  /** Saisie du numéro (formatage + détection international). */
  onChangeText: (text: string) => void;
  /** Marque le champ touché → valide (à appeler au blur). */
  onBlur: () => void;
  /** Force la validation et retourne le résultat. */
  validateNow: () => boolean;
  /** Réinitialise le champ. */
  reset: () => void;
};

/**
 * Hook du champ téléphone : pays (source de vérité), indicatif dérivé,
 * formatage AsYouType, détection de pays au collage "+XXX", erreurs.
 */
export function usePhoneField(opts: UsePhoneFieldOptions = {}): PhoneField {
  const { initialCountry = null, onCountryDetected } = opts;
  const [countryIso, setCountryIsoState] = useState<string | null>(initialCountry);
  const [displayValue, setDisplayValue] = useState("");
  const [touched, setTouched] = useState(false);
  const [hadError, setHadError] = useState(false);
  const [validation, setValidation] = useState(() => validatePhone("", initialCountry));
  const detectedRef = useRef<string | null>(null);

  const revalidate = useCallback((value: string, iso: string | null) => {
    const v = validatePhone(value, iso);
    setValidation(v);
    setHadError(!v.ok);
    return v;
  }, []);

  // Changement de pays → l'indicatif est dérivé, on revalide le numéro saisi.
  const setCountryIso = useCallback(
    (iso: string | null) => {
      setCountryIsoState(iso);
      detectedRef.current = null;
      if (displayValue) revalidate(displayValue, iso);
      else setValidation(validatePhone("", iso));
    },
    [displayValue, revalidate],
  );

  const onChangeText = useCallback(
    (text: string) => {
      // Collage d'un numéro international "+237…" → détection du pays.
      if (text.trim().startsWith("+")) {
        const detected = detectCountryFromInternational(text);
        if (detected && detected !== detectedRef.current) {
          detectedRef.current = detected;
          // Conserve la partie nationale dans le champ (sans l'indicatif).
          const national = text.replace(/^\+\d{1,4}/, "");
          setDisplayValue(formatNationalInput(national.replace(/\D/g, ""), detected));
          setCountryIsoState(detected);
          onCountryDetected?.(detected);
          revalidate(text, detected);
          return;
        }
      }
      const digits = text.replace(/[^\d()\s.-]/g, "");
      const formatted = formatNationalInput(digits, countryIso);
      setDisplayValue(formatted);
      // Revalide à chaque frappe une fois la première erreur affichée.
      if (touched || hadError) revalidate(formatted, countryIso);
      else setValidation(validatePhone("", countryIso)); // état neutre
    },
    [countryIso, touched, hadError, revalidate, onCountryDetected],
  );

  const onBlur = useCallback(() => {
    setTouched(true);
    revalidate(displayValue, countryIso);
  }, [displayValue, countryIso, revalidate]);

  const validateNow = useCallback(() => {
    setTouched(true);
    return revalidate(displayValue, countryIso).ok;
  }, [displayValue, countryIso, revalidate]);

  const reset = useCallback(() => {
    setDisplayValue("");
    setTouched(false);
    setHadError(false);
    detectedRef.current = null;
    setValidation(validatePhone("", countryIso));
  }, [countryIso]);

  // Si le pays change de l'extérieur (sélecteur), reflète-le.
  useEffect(() => {
    setCountryIsoState(initialCountry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCountry]);

  const error = useMemo(() => {
    if (!touched && !hadError) return null;
    return validation.error;
  }, [touched, hadError, validation]);

  return {
    countryIso,
    dialCode: dialCodeForCountry(countryIso),
    displayValue,
    e164: validation.e164,
    error,
    valid: validation.ok,
    setCountryIso,
    onChangeText,
    onBlur,
    validateNow,
    reset,
  };
}
