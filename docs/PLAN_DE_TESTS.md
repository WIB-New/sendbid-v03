# Plan de tests fonctionnels — SENDBID & PAYBID

**Version** : APK release locale (~117 MB) · **Backend** : prod Dokploy/Traefik · **Builds** : `sendbid-release.apk` / `paybid-release.apk`
**Méthode** : exécuter chaque cas sur téléphone Android réel, noter Pass/Fail + capture. Chaque action financière doit afficher un retour visible (succès/erreur) — aucun échec silencieux n'est acceptable.

## 0. Pré-requis

| # | Besoin |
|---|---|
| P1 | 2 comptes clients SENDBID vérifiés (devises différentes si possible : EUR + XAF) avec PIN et biométrie activée |
| P2 | 1 agent PAYBID approuvé, wallet agent approvisionné en e-money, caisse déclarée |
| P3 | PIN faible connu pour tests négatifs (ex. 123456 doit être refusé) |
| P4 | Accès panel admin `/admin` + DB pour contrôle comptable |
| P5 | Boîte email accessible (OTP PIN oublié, OTP signup) |

---

## 1. SENDBID — Auth & sécurité

| ID | Cas | Étapes | Attendu |
|---|---|---|---|
| AU-01 | Signup + OTP | Inscription → OTP email/SMS | Compte créé, create-pin exigé |
| AU-02 | Login + verrou | Login → app en arrière-plan > 60 s → retour | Écran « App verrouillée » → PIN/biométrie |
| AU-03 | PIN oublié | Verrouillage → « Code PIN oublié ? » → email → code → nouveau PIN ×2 | Toast « Code PIN réinitialisé », déverrouillage avec nouveau PIN, notif in-app reçue |
| AU-04 | Annuler ≠ logout | Verrouillage → vérifier libellé | Bouton « Code PIN oublié ? » (pas d'« Annuler » qui déconnecte) |
| AU-05 | PIN faible | create-pin / reset avec 111111 | Refus « PIN trop faible » |
| AU-06 | Biométrie | Toutes modales PIN (recap, P2P, retrait…) | Empreinte proposée si activée dans Sécurité |
| AU-07 | Sessions | Paramètres → Sessions → révoquer une autre | Toast succès + session retirée de la liste |

## 2. SENDBID — Wallet, P2P, retraits

| ID | Cas | Étapes | Attendu |
|---|---|---|---|
| WA-01 | P2P par téléphone | Wallet → Envoyer → tél destinataire → montant → PIN | Débit atomique, crédit converti FX, historique 2 écritures (p2p_out/in) |
| WA-02 | P2P par SBTag | Envoyer → « Scanner un SBTag (QR) » → scan QR profil | Destinataire pré-rempli, pas de retour dashboard |
| WA-03 | P2P solde insuffisant | Montant > solde | Erreur claire « Solde insuffisant », aucun débit |
| WA-04 | Auto-envoi | Son propre identifiant | Erreur « Impossible de s'envoyer à soi-même » |
| WA-05 | Retrait QR | Withdraw → QR généré | QR signé à usage unique, montant en devise wallet |
| WA-06 | Recharge carte/PayPal/banque/momo | Recharge / Retrait par ces canaux | Boutons marqués « Bientôt » (pas de faux succès) |
| WA-07 | Historique | Wallet + « Mes opérations » + accueil | Libellés FR parlants (« Fonds bloqués — transfert »), jamais `transfer_escrow` brut |

## 3. SENDBID — Transfert & enchère

| ID | Cas | Étapes | Attendu |
|---|---|---|---|
| TR-01 | Conversion instantanée | Nouveau → taper 1000 XAF | Affichage immédiat ≈ 1,52 EUR (pas « 2 »), taux « 1 EUR = 655,96 XAF » dynamique |
| TR-02 | Récap cohérent | Montant, frais, bénéficiaire reçoit, total | Toutes valeurs du même taux FX live, aucune statique |
| TR-03 | Escrow | Confirmer → PIN | Débit « Fonds bloqués — transfert » dans historique |
| TR-04 | Enchère expirée ≥ 200 EUR | Aucun agent → expiration | Remboursement auto, reçu lié au transfert, timeline complète, statut « Complété » |
| TR-05 | Relancer | Écran expiré → « Relancer » | Re-blocage atomique des fonds, nouvelle enchère ; solde vérifié |
| TR-06 | Modifier puis relancer | Écran expiré → modifier frais/bénéficiaire | Nouveau récap pré-rempli → PIN → nouvelle enchère |
| TR-07 | Chat 3 parties | Transfert assigné → chat | Envoi/réception expéditeur-agent-bénéficiaire, fermeture à la fin |
| TR-08 | « Modifier puis relancer » < 200 EUR | Transfert absorbé | Pas de remboursement — politique plateforme documentée |

## 4. PAYBID — Agent

| ID | Cas | Étapes | Attendu |
|---|---|---|---|
| AG-01 | Enchère | Offre dans la fenêtre 60 s → PIN/biométrie | Offre enregistrée, pas de double-tap, ws temps réel |
| AG-02 | Remise | Mission → code retrait client → PIN | COMPLETED, commission créditée en devise agent |
| AG-03 | Caisse — déclarer | Cash → « Déclarer approvisionnement » | Modale centrée, scrollable, safe-area, pas coupée par le clavier |
| AG-04 | Historique caisse | Cash/Float | Libellés FR (« Dépôt wallet client »), nom du client visible, référence tronquée sans débordement |
| AG-05 | Recharge client | Scan QR client → montant → PIN | Client +X / caisse agent +X / **wallet agent −X** — vérifier les 3 soldes |
| AG-06 | Retrait client | Scan QR retrait → PIN | Client −X / caisse agent −X (devise locale) / **wallet agent +X** ; montant espèces local affiché à l'agent |
| AG-07 | Liens externes | Mission → Appeler / WhatsApp / Maps | Ouverture des apps natives, pas de faux « Impossible d'ouvrir ce lien » |
| AG-08 | Float insuffisant | Recharge > wallet agent | Erreur « Solde insuffisant — rechargez auprès du partenaire », aucun crédit client |
| AG-09 | Agence / guichets | cashin / cashout agence | PIN requis, écritures communes cohérentes |

## 5. UI / UX transverse

| ID | Cas | Attendu |
|---|---|---|
| UI-01 | Toasts sur chaque action | Succès ET échecs visibles ; aucune promesse silencieuse |
| UI-02 | Spinners | Boutons API affichent le chargement, double-clic bloqué |
| UI-03 | Modales | Centrées, scrollables, pas masquées par clavier/barre navigation |
| UI-04 | i18n | Écrans principaux traduits (fr/en/es/pt/ar/de) via TText |
| UI-05 | Dark mode | Aucun texte illisible, paybidColors dynamique |
| UI-06 | Overflow | IDs/références longs tronqués, wrap, pas de débordement |

## 6. Panel admin (complément)

| ID | Cas | Attendu |
|---|---|---|
| AD-01 | Dashboard | KPIs (users, agents, transferts, volume, float, **revenus frais**, expirés) + centre d'alertes + dernières requêtes |
| AD-02 | Fiche user | Crédit → wallet_tx + audit_log + notification user |
| AD-03 | Audit | Chaque action admin tracée (acteur/avant/après/motif) |

## 7. Critères de sortie (Go/No-Go)

- ✅ 100 % des cas AU/WA/TR/AG passent — aucun Fail ouvert
- ✅ Bilan comptable nul sur chaque opération cash (client+agent+caisse somme = 0)
- ✅ Zéro libellé technique, zéro faux succès, zéro déconnexion involontaire
- ⚠️ Tout écart → bug ticket + rebuild avant diffusion

**Sign-off** : QA · Produit · Exploitation — date et version APK à consigner.
