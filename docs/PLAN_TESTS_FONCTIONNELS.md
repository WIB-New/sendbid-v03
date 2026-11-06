# SENDBID & PAYBID — Plan de tests fonctionnels complet

**Version 1.0** — Checklist QA pour valider chaque fonctionnalité en conditions
réelles. Chaque test indique : le scénario, les étapes, le résultat attendu,
et le statut (✅/❌). À cocher au fur et à mesure des tests.

---

## TABLE DES MATIÈRES

1. Authentification & compte
2. Sécurité (PIN / biométrie / KYC)
3. Wallet — solde, historique, moyens enregistrés
4. Recharge — chaque canal
5. Retrait — chaque canal
6. Transfert — chaque mode
7. Enchères agents (PAYBID)
8. Caisse agent & opérations guichet
9. Notifications & historique
10. Admin / partenaire (panel web)
11. Ergonomie & responsive
12. Régression & non-régression

---

## 1. AUTHENTIFICATION & COMPTE

| # | Test | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 1.1 | Inscription | Créer un compte | Compte créé, OTP reçu | ☐ |
| 1.2 | Connexion | Email+mdp | Connexion → dashboard | ☐ |
| 1.3 | Connexion PAYBID | Agent se connecte | Pas de crash → dashboard agent | ☐ |
| 1.4 | Mot de passe oublié (SENDBID) | Clic → email → reset | Reçoit le lien, pas de boucle | ☐ |
| 1.5 | Mot de passe oublié (PAYBID) | Clic → email → reset | Reçoit le lien, pas de boucle | ☐ |
| 1.6 | Création PIN | 6 chiffres | PIN enregistré | ☐ |
| 1.7 | Déconnexion | Bouton logout | Retour écran login | ☐ |
| 1.8 | Session persistante | Fermer + rouvrir app | Reste connecté | ☐ |

---

## 2. SÉCURITÉ

| # | Test | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 2.1 | PIN requis retrait | Retirer → sans PIN | Bloqué — PIN demandé | ☐ |
| 2.2 | PIN requis transfert | Créer transfert → sans PIN | Bloqué — PIN demandé | ☐ |
| 2.3 | Biométrie | Empreinte/visage | Authentifié, opération passe | ☐ |
| 2.4 | Mauvais PIN | Entrer PIN erroné | Erreur claire, pas de débit | ☐ |
| 2.5 | PIN écran centré | Ouvrir le PIN sur écran retrait | Feuille centrée, pas décalée | ☐ |
| 2.6 | KYC bloquant | Opération sans KYC vérifié | Message "KYC requis" | ☐ |
| 2.7 | Pas de double opération | Double-tap sur "Valider" | Une seule transaction | ☐ |

---

## 3. WALLET

| # | Test | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 3.1 | Solde affiché | Ouvrir wallet | Solde correct + devise | ☐ |
| 3.2 | Historique | Onglet transactions | Liste des mouvements | ☐ |
| 3.3 | Moyen enregistré | Ajouter compte momo | Sauvegardé + réutilisé au retrait | ☐ |
| 3.4 | Compte bancaire | Ajouter IBAN | Sauvegardé + pré-rempli | ☐ |
| 3.5 | Email PayPal | Ajouter PayPal | Sauvegardé + pré-rempli | ☐ |

---

## 4. RECHARGE

| # | Canal | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 4.1 | Carte (Stripe) | Recharger → carte → montant → 3DS | Solde crédité + notif | ☐ |
| 4.2 | PayPal | Recharger → PayPal → approuver | Solde crédité + notif | ☐ |
| 4.3 | Espèces agent | QR → agent scanne → encaisse | Solde crédité + notif | ☐ |
| 4.4 | Mobile money | Recharger → momo | **503 "en cours d'activation"** (agrégateur non branché) | ☐ |
| 4.5 | Faux succès | Toute recharge échouée | Erreur honnête, pas de crédit | ☐ |

---

## 5. RETRAIT

| # | Canal | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 5.1 | Espèces QR | Retirer → espèces → QR | QR affiché, polling actif | ☐ |
| 5.2 | Espèces — agent caisse ok | Agent scanne → remet | Débit client, crédit agent, notif | ☐ |
| 5.3 | Espèces — caisse insuffisante | Agent scanne (caisse vide) | Popup "Caisse insuffisante" | ☐ |
| 5.4 | Espèces — QR expiré | Attendre 15 min | Écran échec + "Régénérer" | ☐ |
| 5.5 | Banque | Retirer → IBAN → PIN | Payout créé, notif ops | ☐ |
| 5.6 | Mobile money | Retirer → momo → PIN | 503 "en cours d'activation" si non branché | ☐ |
| 5.7 | PayPal | Retirer → email → PIN | Payout PayPal, notif | ☐ |
| 5.8 | Solde insuffisant | Retirer > solde | Erreur claire, pas de débit | ☐ |

---

## 6. TRANSFERT

| # | Mode | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 6.1 | Espèces (enchères) | Créer transfert cash | BIDDING → agents reçoivent offre | ☐ |
| 6.2 | Espèces — agent trouvé | Agent accepte | AGENT_ASSIGNED → PROCESSING | ☐ |
| 6.3 | Espèces — aucun agent | 5 tours sans bid | AWAITING_ADJUSTMENT (pas de remboursement auto) | ☐ |
| 6.4 | Espèces — remise | Bénéficiaire + code/QR | COMPLETED + notif | ☐ |
| 6.5 | Banque | Transfert → virement | PENDING → COMPLETED | ☐ |
| 6.6 | Mobile money | Transfert → momo | Selon agrégateur | ☐ |
| 6.7 | VIP delivery | Option VIP | Priorité + itinéraire | ☐ |
| 6.8 | Minimum montant | Montant < min par devise | Erreur "montant minimum" | ☐ |
| 6.9 | Bénéficiaire existant | Réutiliser bénéficiaire | Pas de doublon | ☐ |

---

## 7. ENCHÈRES AGENT (PAYBID)

| # | Test | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 7.1 | Réception offre | Agent en ligne | Popup offre (montant, destination) | ☐ |
| 7.2 | Accepter | Agent → "Accepter" | Assigné, détail transfert | ☐ |
| 7.3 | Enchérir | Agent → "Enchérir" | Bid enregistré | ☐ |
| 7.4 | Décliner | Agent → "Décliner" | Offre disparaît | ☐ |
| 7.5 | % client masqué | Regarder l'offre | **client_fee_pct NON visible** — seul le gain net | ☐ |
| 7.6 | Gain affiché | Offre reçue | Montant à remettre + gain net | ☐ |
| 7.7 | Autre agent prend | 2 agents, 1 accepte | Popup disparaît chez l'autre | ☐ |

---

## 8. CAISSE AGENT & GUICHET

| # | Test | Étapes | Attendu | Statut |
|---|---|---|---|---|
| 8.1 | Solde caisse | Ouvrir "Ma caisse" | Solde réel affiché | ☐ |
| 8.2 | Déclarer espèces | Caisse → déclarer | Entrée enregistrée + solde ↑ | ☐ |
| 8.3 | Remise excédent | Caisse → remise | Sortie tracée | ☐ |
| 8.4 | Historique mouvements | Caisse → mouvements | Liste propre, filtre espèces | ☐ |
| 8.5 | Encaissement guichet | Opération cash-in | Mouvement enregistré | ☐ |
| 8.6 | Décaissement guichet | Opération cash-out | Mouvement enregistré | ☐ |
| 8.7 | Caisse insuffisante scan | Scan retrait > caisse | Blocage + message clair | ☐ |

---

## 9. NOTIFICATIONS & HISTORIQUE

| # | Test | Attendu | Statut |
|---|---|---|---|
| 9.1 | Notif transfert | Expéditeur + bénéficiaire notifiés | ☐ |
| 9.2 | Notif retrait espèces | Client notifié quand agent remet | ☐ |
| 9.3 | Notif agent | Agent notifié (offre, remise, caisse) | ☐ |
| 9.4 | Historique client | Mouvements dans wallet | ☐ |
| 9.5 | Historique agent | Opérations dans caisse | ☐ |
| 9.6 | Push | Notification push (hors app) | ☐ |

---

## 10. ADMIN / PARTENAIRE (panel web)

| # | Test | Attendu | Statut |
|---|---|---|---|
| 10.1 | Reset PIN client | PIN effacé, jamais affiché à l'admin | ☐ |
| 10.2 | Reset mot de passe | Email temporaire envoyé, pas retourné | ☐ |
| 10.3 | Blocage utilisateur | Accès révoqué | ☐ |
| 10.4 | Stats agents | Données caisse/opérations | ☐ |
| 10.5 | Validation payouts | Virements traités | ☐ |

---

## 11. ERGONOMIE & RESPONSIVE

| # | Test | Attendu | Statut |
|---|---|---|---|
| 11.1 | Mobile (app) | Tous les écrans propres | ☐ |
| 11.2 | Web | Confirmations + modales fonctionnent | ☐ |
| 11.3 | Modale PIN centrée | Pas décalée (bug corrigé) | ☐ |
| 11.4 | Modales résultat | ResultModal succès/échec | ☐ |
| 11.5 | Navigation | Pas de boucle, retours corrects | ☐ |
| 11.6 | Feedback | Bip + vibration aux actions | ☐ |

---

## 12. RÉGRESSION

| # | Vérifier | Attendu | Statut |
|---|---|---|---|
| 12.1 | Pas de crash PAYBID au login | Connexion OK | ☐ |
| 12.2 | Pas de crash "Mon agence"/"Verser au siège" | Écran caisse s'ouvre | ☐ |
| 12.3 | Écran déclarer espèces | Propre, pas de doublon | ☐ |
| 12.4 | Doublons dashboard | 1 destination par bouton | ☐ |
| 12.5 | Globe transfert | Tourne pendant la recherche | ☐ |
| 12.6 | Pas de remboursement auto | AWAITING_ADJUSTMENT | ☐ |

---

## SYNTHÈSE DES TESTS

| Canal | Prêt | Tests à passer |
|---|---|---|
| Carte (Stripe) | ✅ | 4.1 |
| PayPal | ✅ | 4.2, 5.7 |
| Banque | ✅ | 5.5, 6.5 |
| Mobile money | ⏳ | 4.4, 5.6 (503 attendu sans agrégateur) |
| Espèces | ✅ | 4.3, 5.1–5.4, 6.1–6.4 |
| Agents/Enchères | ✅ | 7.x, 8.x |
| Sécurité | ✅ | 2.x |
| Notifications | ✅ | 9.x |

**Objectif** : chaque test ✅ en conditions réelles avant ouverture.
Un canal "annoncé" qui échoue = bloquant produit.

*Document de tests fonctionnels — sendbid-v03.*
