"""Tests unitaires — services/phone.validate_phone (libphonenumber).

Couvre : numéro valide, invalide, mauvais pays, numéro international,
cas France / Cameroun / Anguilla.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.phone import PhoneValidationError, validate_phone


class TestValidatePhone(unittest.TestCase):
    # ── Numéros valides ──────────────────────────────────────────────
    def test_fr_national(self):
        e164, iso = validate_phone("06 12 34 56 78", "FR")
        # numéro mobile FR de test plage réservée
        self.assertEqual(iso, "FR")
        self.assertTrue(e164.startswith("+33"))

    def test_fr_international(self):
        e164, iso = validate_phone("+33612345678", "FR")
        self.assertEqual((e164, iso), ("+33612345678", "FR"))

    def test_cm_national(self):
        e164, iso = validate_phone("6 90 12 34 56", "CM")
        self.assertEqual(iso, "CM")
        self.assertTrue(e164.startswith("+237"))

    def test_cm_international(self):
        e164, iso = validate_phone("+237690123456", "CM")
        self.assertEqual((e164, iso), ("+237690123456", "CM"))

    def test_ai_anguilla(self):
        # Anguilla partage l'indicatif +1 (NANP) : +1 264 xxx xxxx
        e164, iso = validate_phone("+12642351234", "AI")
        self.assertEqual((e164, iso), ("+12642351234", "AI"))

    def test_no_country_context(self):
        # Sans pays sélectionné, un international valide passe quand même.
        e164, iso = validate_phone("+33612345678", None)
        self.assertEqual(iso, "FR")

    # ── Numéros invalides ────────────────────────────────────────────
    def test_empty(self):
        with self.assertRaises(PhoneValidationError) as ctx:
            validate_phone("", "FR")
        self.assertEqual(str(ctx.exception), "Numéro invalide")

    def test_garbage(self):
        with self.assertRaises(PhoneValidationError) as ctx:
            validate_phone("abc", "FR")
        self.assertEqual(str(ctx.exception), "Numéro invalide")

    def test_too_short(self):
        with self.assertRaises(PhoneValidationError):
            validate_phone("+33612", "FR")

    def test_wrong_length_for_country(self):
        # 11 chiffres nationaux → pas un mobile FR valide
        with self.assertRaises(PhoneValidationError) as ctx:
            validate_phone("061234567890", "FR")
        self.assertEqual(str(ctx.exception), "Numéro incorrect pour ce pays")

    # ── Incohérence pays ─────────────────────────────────────────────
    def test_country_mismatch(self):
        # +237 (Cameroun) alors que le pays sélectionné est la France
        with self.assertRaises(PhoneValidationError) as ctx:
            validate_phone("+237690123456", "FR")
        self.assertEqual(str(ctx.exception), "Le numéro ne correspond pas au pays sélectionné")

    def test_mismatch_anguilla_vs_france(self):
        # Cas du bug reporté : indicatif +33, pays Anguilla
        with self.assertRaises(PhoneValidationError) as ctx:
            validate_phone("+33612345678", "AI")
        self.assertEqual(str(ctx.exception), "Le numéro ne correspond pas au pays sélectionné")


if __name__ == "__main__":
    unittest.main()
