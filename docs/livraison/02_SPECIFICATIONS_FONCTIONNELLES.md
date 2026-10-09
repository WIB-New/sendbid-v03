# Spécifications fonctionnelles — SENDBID / PAYBID

## Modules et user stories

### M1 — Authentification et gestion des utilisateurs

**En tant que** nouveau client, **je veux** créer un compte avec email, téléphone, pays et ville **afin de** pouvoir utiliser l'application.
- Critères d'acceptation : pays sélectionné AVANT le téléphone (l'indicatif s'adapte), acceptation CGU obligatoire, OTP email + SMS envoyés, code PIN à 6 chiffres créé.
- Vérification anti-réutilisation : email et téléphone uniques, reprise de compte non finalisé autorisée.

**En tant que** client, **je veux** me connecter avec email/téléphone/ID profil + mot de passe.
- Session JWT 7 jours, biométrie optionnelle, liste des sessions actives.

**Rôles** : `client`, `agent`, `super_agent`, `admin`, `super_admin`, `partner`, `hq` (siège agence), `runner` (agent mobile indépendant).

### M2 — KYC (Know Your Customer)

**En tant que** client, **je veux** prouver mon identité par paliers pour débloquer des plafonds.
- Tier 1 : infos personnelles (nom, date de naissance, adresse)
- Tier 2 : document d'identité via Didit (workflow `DIDIT_WORKFLOW_ID`)
- Tier 3 : vérification renforcée
- États : `none` → `pending` → `verified` / `rejected`

### M3 — Wallet

**En tant que** client, **je veux** recharger mon wallet par carte (Stripe) ou PayPal.
- Packages : 20/50/100/250 € + montant libre (5–500 €)
- Webhook Stripe pour le crédit automatique

**En tant que** client, **je veux** envoyer un virement P2P gratuit à un autre utilisateur.
- Conversion automatique devise expéditeur → devise destinataire (pivot EUR)
- Zéro frais, instantané, PIN requis, débit atomique (pas de double débit)

### M4 — Transferts internationaux

**En tant que** client, **je veux** envoyer de l'argent vers 250 pays.
- Modes de livraison : `cash` (agent), `mobile_money`, `bank`
- Brouillon → confirmation PIN → débit wallet en séquestre
- Frais en % (bornés par le corridor : `fee_percent_min`/`fee_percent_max`)
- Code de retrait unique + QR HMAC signé

**En tant que** bénéficiaire, **je reçois** un code à usage unique pour retirer le cash chez l'agent.

### M5 — Système d'enchères descendantes (cœur du produit)

**En tant que** client, mon transfert cash entre en `BIDDING` et les agents se concurrencent à la baisse.

Règles de gestion :
- 5 rounds × 10 agents × 60 secondes
- Éligibilité agent : même pays destination, `available`, `kyc_tier ≥ 3`, non suspendu, pas de retard
- Scoring composite : proximité 30%, réputation 25%, solde 10%, capacité cash 10%, réclamations 10%, points 10%, ancienneté 5%
- Enchère strictement descendante : chaque offre < frais client ET < meilleure offre actuelle ET < propre offre précédente
- Plancher : `max(0.5%, frais_client − 1.5%)`
- Commission : plateforme 20% / agent 80%
- Fallback : <200€ → `ABSORBED` (plateforme prend en charge) ; ≥200€ → `EXPIRED` (client peut relancer)
- Fast-finish : si tous les agents ont répondu, le round se termine sans attendre

**En tant qu'** agent PAYBID, **je veux** voir les enchères ouvertes, baisser mon taux, accepter au taux client ou décliner.

### M6 — Cycle de vie du transfert

`DRAFT → BIDDING → AGENT_ASSIGNED → (remise cash, code validé) → READY_FOR_PICKUP → COMPLETED`
+ `CANCELLED`, `EXPIRED`, `ABSORBED`, `REFUNDED`, `DISPUTED`

### M7 — PAYBID agence / compte commun

- Compte de caisse **partagé par agence** (pas de flotte individuelle par caissier)
- Seuil de trésorerie automatique 20%
- Mouvements zone/partenaire (cash + wallet)
- Renommage « Activités » → « Gestion »

### M8 — Notifications

- Push (Firebase/Expo), email (SMTP Gmail / SendGrid), SMS (Twilio)
- OTP signup, reset mot de passe, transfert créé, enchères, assignation agent, rappels de vérification

### M9 — Chat et litiges

- Chat tripartite auto-créé à l'assignation (client/agent/bénéficiaire)
- Chat support intégré (bot + escalation conseiller)
- Litiges : création, suivi, résolution admin

### M10 — Panels web

- `/admin` : users, KYC, transferts, réconciliation financière, agents
- `/superadmin` : configuration corridors, devises, frais
- `/agency` : compte commun, agents, trésorerie, mouvements
- `/partner` : zones, sous-agents, statistiques
- `/mobile-agent` : opérations terrain simplifiées
