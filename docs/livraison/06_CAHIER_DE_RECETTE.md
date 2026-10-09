# Cahier de recette — SENDBID / PAYBID

## Scénarios de test — résultats attendus / obtenus

| # | Scénario | Attendu | Statut |
|---|---|---|---|
| T01 | Inscription SENDBID | Compte créé, OTP email+SMS envoyés | ✅ |
| T02 | Connexion + PIN | JWT délivré, accès wallet | ✅ |
| T03 | Recharge wallet Stripe | Montant crédité via webhook | ✅ |
| T04 | Virement P2P EUR→XAF | Destinataire crédité montant converti | ✅ |
| T05 | Création transfert cash | Statut BIDDING, séquestre débité | ✅ |
| T06 | Agent PAYBID voit l'enchère | Transfert listé même pays | ✅ |
| T07 | Agent enchérit 1,8% (<2,5%) | Offre acceptée, WS broadcast | ✅ |
| T08 | Enchère invalide (> frais client) | Refus 422 | ✅ |
| T09 | Agent hors pays destination | Refus 403 | ✅ |
| T10 | Fin round → assignation | AGENT_ASSIGNED à l'offre min | ✅ |
| T11 | Retrait cash par code | COMPLETED, code à usage unique | ✅ |
| T12 | Email SMTP Gmail | `[notify] Email sent via SMTP` | ✅ |
| T13 | SMS OTP Twilio | Délivré | ⚠️ Token Twilio invalide — à régénérer |
| T14 | Panels web (7 URLs) | 200 OK | ✅ |
| T15 | Health check | `{"status":"ok","mongo":"up"}` | ✅ |
| T16 | Clavier Android | Champ jamais masqué (adjustPan) | ✅ |
| T17 | Splash vérification 1ʳᵉ connexion | Splash 3,5s → popup OTP | ✅ (fix) |
| T18 | Erreur réseau | Toast lisible, pas d'échec silencieux | ✅ |
| T19 | Recherche de pays | Liste lisible, pas de texte masqué | ✅ (thème clair forcé) |
| T20 | Changement de langue | UI mise à jour (migration i18n en cours) | ⚠️ |

## PV de recette

| | |
|---|---|
| Projet | SENDBID / PAYBID — plateforme de transfert |
| Version | V03 — production OVH `51.195.109.156` |
| Recetteur | ______ (client WIB) |
| Date | __ / __ / 2026 |
| Résultat | 18/20 validés — 2 points résiduels (token Twilio, i18n complète) |
| Décision | ☐ Recette acceptée ☐ Recette acceptée avec réserves ☐ Recette refusée |
| Signatures | Client : ______  Prestataire : ______ |
