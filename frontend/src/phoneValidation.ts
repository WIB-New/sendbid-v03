/**
 * Validation numéro de téléphone par pays — préfixe + longueur nationale.
 * Ne faites jamais confiance à la saisie libre : on vérifie le format
 * complet avant d'enregistrer un bénéficiaire ou un compte momo.
 */

type PhoneRule = { dial: string; nationalLen: number | number[]; example: string };

const RULES: Record<string, PhoneRule> = {
  SN: { dial: "221", nationalLen: 9, example: "77 123 45 67" },
  CM: { dial: "237", nationalLen: 9, example: "6XX XX XX XX" },
  BJ: { dial: "229", nationalLen: 8, example: "6X XX XX XX" },
  CI: { dial: "225", nationalLen: [8, 10], example: "0X XX XX XX XX" },
  TG: { dial: "228", nationalLen: 8, example: "9X XX XX XX" },
  ML: { dial: "223", nationalLen: 8, example: "7X XX XX XX" },
  NE: { dial: "227", nationalLen: 8, example: "9X XX XX XX" },
  BF: { dial: "226", nationalLen: 8, example: "7X XX XX XX" },
  GN: { dial: "224", nationalLen: 9, example: "6XX XX XX XX" },
  GA: { dial: "241", nationalLen: [7, 8], example: "06 XX XX XX" },
  CG: { dial: "242", nationalLen: 9, example: "06 XXX XX XX" },
  CD: { dial: "243", nationalLen: 9, example: "8XX XXX XXX" },
  KE: { dial: "254", nationalLen: 9, example: "7XX XXX XXX" },
  GH: { dial: "233", nationalLen: 9, example: "5X XXX XXXX" },
  NG: { dial: "234", nationalLen: 10, example: "80X XXX XXXX" },
  MA: { dial: "212", nationalLen: 9, example: "6XX XXX XXX" },
  DZ: { dial: "213", nationalLen: 9, example: "5XX XX XX XX" },
  TN: { dial: "216", nationalLen: 8, example: "2X XXX XXX" },
  TZ: { dial: "255", nationalLen: 9, example: "7XX XXX XXX" },
  RW: { dial: "250", nationalLen: 9, example: "7XX XXX XXX" },
  FR: { dial: "33", nationalLen: 9, example: "6 XX XX XX XX" },
};

/** Valide un numéro pour un pays donné.
 *  Accepte : "77 123 45 67", "+221771234567", "00221771234567"
 *  Retourne null si valide, sinon un message d'erreur clair. */
export function validatePhone(raw: string, countryCode?: string): string | null {
  const input = String(raw || "").trim();
  if (!input) return "Numéro requis";
  // Normalise : garde uniquement les chiffres
  let digits = input.replace(/\D/g, "");
  const rule = countryCode ? RULES[String(countryCode).toUpperCase()] : undefined;

  if (!rule) {
    // Pays inconnu : fallback générique (8-15 chiffres)
    if (!/^\d{8,15}$/.test(digits)) {
      return "Numéro invalide — saisissez 8 à 15 chiffres.";
    }
    return null;
  }

  const lens = Array.isArray(rule.nationalLen) ? rule.nationalLen : [rule.nationalLen];
  const maxLen = Math.max(...lens);
  // Retire le préfixe international s'il est présent
  if (digits.startsWith("00" + rule.dial)) digits = digits.slice(2 + rule.dial.length);
  else if (digits.startsWith(rule.dial) && digits.length > maxLen) digits = digits.slice(rule.dial.length);
  if (!lens.includes(digits.length)) {
    const lenTxt = lens.length > 1 ? `${lens.join(" ou ")}` : `${lens[0]}`;
    return `Numéro invalide — ${lenTxt} chiffres attendus (ex. ${rule.example}).`;
  }
  if (!/^\d+$/.test(digits)) return "Chiffres uniquement.";
  return null;
}

/** Numéro normalisé en format international (+dial + national) pour stockage. */
export function normalizePhone(raw: string, countryCode?: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  const rule = countryCode ? RULES[String(countryCode).toUpperCase()] : undefined;
  if (!rule) return `+${digits}`;
  const lens = Array.isArray(rule.nationalLen) ? rule.nationalLen : [rule.nationalLen];
  const maxLen = Math.max(...lens);
  if (digits.startsWith("00" + rule.dial)) digits = digits.slice(2);
  else if (digits.startsWith(rule.dial) && digits.length > maxLen) digits = digits.slice(rule.dial.length);
  return `+${rule.dial}${digits}`;
}
