// Tests unitaires — frontend/src/utils/phone.ts
// Exécution : node tests/phone.test.mjs  (Node ≥ 24, strip-types natif)
import assert from "node:assert/strict";
import {
  validatePhone,
  dialCodeForCountry,
  formatNationalInput,
  detectCountryFromInternational,
  PHONE_ERROR_MESSAGES,
} from "../frontend/src/utils/phone.ts";

let passed = 0;
function t(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}\n    ${e.message}`);
    process.exitCode = 1;
  }
}

// ── Numéros valides ─────────────────────────────────────────────
t("FR national → E.164", () => {
  const r = validatePhone("06 12 34 56 78", "FR");
  assert.equal(r.ok, true);
  assert.equal(r.country, "FR");
  assert.ok(r.e164.startsWith("+33"));
});

t("FR international", () => {
  const r = validatePhone("+33612345678", "FR");
  assert.equal(r.e164, "+33612345678");
});

t("CM national → E.164 +237", () => {
  const r = validatePhone("6 90 12 34 56", "CM");
  assert.equal(r.ok, true);
  assert.equal(r.country, "CM");
  assert.ok(r.e164.startsWith("+237"));
});

t("AI Anguilla (+1 264)", () => {
  const r = validatePhone("+12642351234", "AI");
  assert.equal(r.e164, "+12642351234");
  assert.equal(r.country, "AI");
});

// ── Numéros invalides ───────────────────────────────────────────
t("vide → Numéro invalide", () => {
  const r = validatePhone("", "FR");
  assert.equal(r.ok, false);
  assert.equal(r.error, PHONE_ERROR_MESSAGES.invalid);
});

t("trop court → Numéro invalide", () => {
  const r = validatePhone("+33612", "FR");
  assert.equal(r.ok, false);
});

t("mauvaise longueur FR → Numéro incorrect pour ce pays", () => {
  const r = validatePhone("061234567890", "FR");
  assert.equal(r.ok, false);
  assert.equal(r.errorCode, "wrong_for_country");
});

// ── Incohérences pays ───────────────────────────────────────────
t("+237 alors que pays=FR → country_mismatch", () => {
  const r = validatePhone("+237690123456", "FR");
  assert.equal(r.ok, false);
  assert.equal(r.errorCode, "country_mismatch");
  assert.equal(r.error, PHONE_ERROR_MESSAGES.country_mismatch);
});

t("+33 alors que pays=AI (cas du bug) → country_mismatch", () => {
  const r = validatePhone("+33612345678", "AI");
  assert.equal(r.ok, false);
  assert.equal(r.errorCode, "country_mismatch");
});

// ── Détection au collage international ──────────────────────────
t("paste +237… détecte CM", () => {
  assert.equal(detectCountryFromInternational("+237690123456"), "CM");
});

t("paste +33… détecte FR", () => {
  assert.equal(detectCountryFromInternational("+33612345678"), "FR");
});

t("pas de + → null", () => {
  assert.equal(detectCountryFromInternational("0612345678"), null);
});

// ── Indicatif dérivé du pays ────────────────────────────────────
t("dialCodeForCountry", () => {
  assert.equal(dialCodeForCountry("FR"), "+33");
  assert.equal(dialCodeForCountry("CM"), "+237");
  assert.equal(dialCodeForCountry("AI"), "+1"); // NANP partagé — 264 = indicatif régional
  assert.equal(dialCodeForCountry(null), "+");
  assert.equal(dialCodeForCountry("XX"), "+");
});

// ── Formatage AsYouType ─────────────────────────────────────────
t("formatNationalInput FR groupe par 2", () => {
  const out = formatNationalInput("0612345678", "FR");
  assert.equal(out, "06 12 34 56 78");
});

console.log(`\n${passed} tests OK${process.exitCode ? " — échecs présents" : ""}`);
