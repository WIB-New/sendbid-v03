# SENDBID & PAYBID
## Dossier de mise en service des moyens de paiement

**Document destiné à la direction — lecture non technique**

Ce dossier explique, en langage clair, comment fonctionne chaque moyen de
paiement dans nos applications, ce que voit le client à chaque étape, ce qui
est déjà opérationnel, et **les décisions à prendre** pour tout rendre 100 %
fonctionnel. Aucune lecture de code n'est nécessaire.

---

## TABLE DES MATIÈRES

1. Résumé exécutif — où on en est en une page
2. Les opérations proposées à nos clients
3. Scénarios détaillés par moyen de paiement
4. Ce qui est prêt / ce qui manque (état réel)
5. Les décisions à prendre et les démarches
6. Plan d'activation recommandé

---

## 1. RÉSUMÉ EXÉCUTIF

Nos applications permettent de **recharger un portefeuille**, d'**envoyer de
l'argent** et de **retirer**. Chaque opération peut passer par plusieurs
canaux (carte bancaire, PayPal, virement bancaire, mobile money, espèces
chez un agent).

**Aujourd'hui :**

| Canal | État | Ce qu'il reste à faire |
|---|---|---|
| Carte bancaire (Visa/Mastercard via Stripe) | ✅ Prêt | Ouvrir le compte Stripe "live" (compte test existant) |
| PayPal | ✅ Prêt | Passer les clés "live" et activer les versements PayPal |
| Espèces chez un agent PAYBID | ✅ Prêt | Déployer les agents sur le terrain |
| Virement bancaire | ✅ Prêt (traitement manuel) | Automatiser ou garder validation par nos équipes |
| Mobile Money (MTN, Orange, Wave…) | ⏳ À connecter | **Signer un contrat avec un agrégateur** + intégration technique courte |

**Le point bloquant principal :** le mobile money. Toute l'interface est
déjà construite dans les applications — il ne manque que le branchement
avec un fournisseur (agrégateur) et le contrat associé. C'est la décision
business la plus importante de ce dossier.

---

## 2. LES OPÉRATIONS PROPOSÉES AUX CLIENTS

Trois opérations, chacune disponible via plusieurs moyens de paiement :

| Opération | Ce que fait le client | Moyens disponibles |
|---|---|---|
| **RECHARGER** | Alimenter son portefeuille SENDBID | Carte bancaire · PayPal · Espèces chez agent · *(Mobile money — à activer)* |
| **TRANSFÉRER** | Envoyer de l'argent à un proche | Espèces chez agent (enchères) · Virement bancaire · Mobile money |
| **RETIRER** | Sortir l'argent de son portefeuille | Espèces chez agent · Compte bancaire · PayPal · *(Mobile money — à activer)* |

### Sécurité intégrée sur toutes les opérations

- **Code PIN à 6 chiffres** ou **empreinte/visage** obligatoire avant chaque
  opération financière — impossible de payer sans.
- **Vérification d'identité (KYC)** obligatoire pour les opérations sensibles
  — conformité réglementaire.
- **Confirmation** demandée avant chaque action importante.
- **Aucun faux succès** : si un service est indisponible, le client voit un
  message clair — jamais une validation mensongère.

---

## 3. SCÉNARIOS DÉTAILLÉS PAR MOYEN DE PAIEMENT

### 3.1 CARTE BANCAIRE (Visa / Mastercard)

**Le fournisseur : Stripe** — le standard mondial de la carte en ligne
(Amazon, Uber…). Sécurisé, conforme PCI-DSS, authentification 3D Secure
obligatoire en Europe (SMS ou app bancaire du client).

#### Simulation — Recharge de 100 € par carte

```
1. Marie ouvre SENDBID → onglet Portefeuille → "Recharger"
2. Elle choisit "Carte bancaire" → saisit 100 €
3. Confirme avec son PIN ou son empreinte
4. Une page de paiement Stripe sécurisée s'ouvre
   → elle entre sa carte → validation 3DS par sa banque
5. ✅ "Recharge réussie" — son solde passe à 100 €
   + notification + entrée dans l'historique
```

**Côté argent** : Stripe encaisse sur son compte, nous reverse (commission
~1,5 % + 0,25 € par transaction en zone UE). Le crédit du client est
**atomique** : impossible d'être débité sans recevoir le solde.

**Actions à mener :**

- ✅ Fait : intégration technique terminée
- ⏳ À faire : valider le compte Stripe "live" (documents entreprise) +
  activer le webhook de confirmation (1 jour de travail)

---

### 3.2 PAYPAL

**Le fournisseur : PayPal** — compte professionnel PayPal requis.

#### Simulation — Recharge de 50 € via PayPal

```
1. Marie choisit "Recharger" → "PayPal" → 50 € → PIN
2. Une fenêtre PayPal s'ouvre → elle se connecte et approuve
3. Retour automatique dans l'app
4. ✅ Solde crédité + notification
```

#### Simulation — Retrait vers son compte PayPal

```
1. Elle choisit "Retirer" → "PayPal" → son email PayPal → 50 € → PIN
2. Le montant part de son portefeuille vers son compte PayPal
3. ✅ "Transfert en cours — délai 1 à 3 minutes" + notification
```

**Côté argent** : commission PayPal (~2 % + 0,35 €) affichée au client
avant validation.

**Actions à mener :**

- ✅ Fait : intégration terminée (testée en mode sandbox)
- ⏳ À faire : créer l'app PayPal "live", activer **PayPal Payouts**
  (versements automatiques — à demander au support PayPal)

---

### 3.3 VIREMENT BANCAIRE (retrait SEPA)

#### Simulation — Retrait de 200 € vers son compte

```
1. Marie choisit "Retirer" → "Banque"
2. Elle entre le nom de sa banque + son IBAN (vérifié) → 200 € → PIN
3. Récap : 200 € + 1 € de frais = 201 € débités
4. ✅ "Virement programmé — délai 1 à 2 jours ouvrés"
5. Nos opérations valident → le virement part
6. Notification quand c'est traité
```

**Côté argent** : aujourd'hui chaque virement est **validé manuellement par
nos opérations** — sécuritaire mais nécessite une équipe. Automatisation
possible via un partenaire bancaire (MANGOPAY, Lemonway…) — décision à
prendre selon le volume.

**Actions à mener :**

- ✅ Fait : flux fonctionnel avec validation ops
- 🔀 Décision : garder le traitement manuel OU signer un partenaire SEPA
  pour l'automatiser

---

### 3.4 ESPÈCES CHEZ UN AGENT PAYBID

**Le cœur du réseau** : des agents agréés PAYBID qui encaissent et remettent
des espèces. Chaque agent a une **caisse** (espèces disponibles) gérée dans
son app.

#### Simulation A — Marie recharge 50 000 XAF en espèces

```
1. Marie → "Recharger" → "Espèces" → 50 000 XAF → PIN
2. Un QR code s'affiche (valable 15 minutes)
3. Chez l'agent : il ouvre PAYBID → "Scanner" → scanne son QR
4. L'agent voit : "Dépôt — encaisser 50 000 XAF de Marie"
5. Elle lui donne les espèces → il confirme avec son PIN
6. ✅ Son solde est crédité instantanément + notification des deux côtés
   — la caisse de l'agent augmente du même montant
```

#### Simulation B — Marie retire 50 000 XAF en espèces

```
1. Marie → "Retirer" → "Espèces" → 50 000 XAF → PIN
2. Un QR code s'affiche (valable 15 minutes)
3. L'agent scanne → son app vérifie SA CAISSE immédiatement :
   — Si caisse suffisante : "Remettre 50 000 XAF" proposé
   — Si caisse vide : message rouge "Caisse insuffisante"
     + bouton "Gérer ma caisse" (pas d'échec devant le client)
4. L'agent remet les espèces → confirme PIN
5. ✅ Marie voit "Espèces remises par l'agent" instantanément
   — son portefeuille est débité, l'argent électronique revient à l'agent
   + historique et notifications des deux côtés
6. Si le QR expire (15 min) : écran d'échec propre + "Régénérer un QR"
   — aucun débit effectué
```

**Sécurité intégrée** : QR signé à usage unique, expiration 15 min,
vérification caisse avant remise, traçabilité complète de chaque mouvement
de caisse (qui, quand, combien, avec quel client).

**Actions à mener :**

- ✅ Fait : tout le système technique est prêt
- ⏳ À faire : recruter/activer les agents réels + approvisionner leurs
  caisses + définir les zones de couverture

---

### 3.5 MOBILE MONEY — LE CHANTIER PRIORITAIRE

**Le canal le plus important pour nos marchés** (Afrique francophone :
MTN MoMo, Orange Money, Wave, Moov…). Toute l'interface est déjà prête
dans les applications — le client peut déjà voir l'option, choisir son
opérateur et son numéro. **Ce qui manque : le branchement au fournisseur.**

#### Simulation cible — Retrait de 30 000 XAF vers MTN MoMo

```
1. Marie → "Retirer" → "Mobile Money" → MTN MoMo → son numéro
   (enregistré dans ses moyens de paiement)
2. 30 000 XAF + frais affichés → PIN
3. L'argent arrive sur son téléphone en quelques secondes
4. ✅ "Retrait vers MTN MoMo (•••2368) effectué" + notification
```

#### État actuel — honnêteté du système

- Sans agrégateur configuré, le client voit :
  *"Le retrait vers un portefeuille mobile est en cours d'activation —
  utilisez Espèces (chez un agent) ou Banque pour le moment."*
- **Aucun faux succès** — c'est voulu.

#### Ce qu'il faut pour l'activer — décision business

**1. Choisir l'agrégateur** (un seul contrat peut couvrir plusieurs
opérateurs/pays) :

| Option | Couverture | Remarque |
|---|---|---|
| **CinetPay** | Multi-opérateurs Afrique de l'Ouest | Agrégateur local — souvent le plus simple au départ |
| **Wave** | SN, CI, ML, BF, UG… | Très fort en UEMOA, frais bas |
| **Orange Money** | SN, CI, ML, CM, BF, GN… | Négocier avec Orange B2B |
| **MTN MoMo** | CI, GH, UG, CM, ZM, RW… | Négocier avec MTN B2B |

**2. Signer le contrat** → obtenir les clés API + la documentation +
les frais de transaction.

**3. Intégration technique** : côté serveur, ajouter le connecteur du
provider (~2–5 jours selon l'agrégateur) + activer le drapeau de config.
L'application n'a **rien à modifier** — elle est déjà prête.

**4. Tests en réel** puis ouverture au public.

---

## 4. ÉTAT RÉEL — PRÊT VS MANQUANT

| Ce qui marche déjà | Ce qui manque |
|---|---|
| Recharge carte (Stripe) — technique ✅ | Compte Stripe "live" validé |
| Recharge + retrait PayPal | Clés "live" + activation Payouts |
| Retrait bancaire (validation ops) | Automatisation si volume élevé |
| Retrait/recharge espèces chez agent | Agents réels à déployer |
| Enchères agents pour transferts cash | Backend à redéployer sur le serveur |
| Sécurité complète (PIN, bio, KYC) | — |
| Notifications + historiques | — |
| Interface mobile money (UI prête) | **Contrat agrégateur + connecteur** |

**Point d'attention opérationnel** : les dernières corrections serveur
sont prêtes mais doivent être **redéployées** sur le serveur de production
(action Dokploy, ~30 min) — sinon les apps connectent à l'ancienne version.

---

## 5. LES DÉCISIONS À PRENDRE

| # | Décision | Impact | Qui |
|---|---|---|---|
| 1 | **Signer un agrégateur mobile money** (lequel ?) | Débloque le canal le plus stratégique | Direction |
| 2 | Valider compte Stripe live + PayPal live | Active carte + PayPal en production | Direction + finance |
| 3 | Traitement banque : manuel ops ou partenaire auto | Selon volume attendu | Direction ops |
| 4 | Plan de déploiement agents PAYBID (villes, caisses initiales) | Réseau espèces opérationnel | Direction ops |
| 5 | Redeploy serveur + nouvelles APK | Met en prod toutes les corrections | Technique (déjà prêt) |

---

## 6. PLAN D'ACTIVATION RECOMMANDÉ

| Ordre | Action | Durée estimée | Bloque |
|---|---|---|---|
| 1 | Redeploy serveur + installer nouvelles APK | 1 jour | — |
| 2 | Stripe live + PayPal live | 2–5 jours (validation comptes) | — |
| 3 | Choisir + signer agrégateur mobile money | 1–4 semaines (négo) | Mobile money |
| 4 | Connecteur momo côté serveur | 2–5 jours après signature | Mobile money |
| 5 | Déployer agents + approvisionner caisses | Selon recrutement | Espèces |
| 6 | Tests de bout en bout sur chaque canal | 2–3 jours | — |
| 7 | Ouverture au public | — | — |

**Objectif : chaque moyen de paiement testé en conditions réelles avant
ouverture — aucun canal "annoncé" qui ne fonctionne pas réellement.**

---

*Document préparé pour la direction — novembre 2025.*
*Pour toute question technique : voir le document d'intégration technique
complet (INTEGRATION_PAIEMENTS_COMPLETE.md).*
