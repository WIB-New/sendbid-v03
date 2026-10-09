# Cahier des charges — SENDBID / PAYBID

**Projet** : Plateforme de transfert d'argent international avec réseau d'agents cash
**Version** : 1.0 — Octobre 2026
**Client** : WIB (Worldwide International Business)
**Prestataire** : Devin / Cognition

---

## 1. Contexte et objectifs

SENDBID est une plateforme fintech de transfert d'argent international. Le client (expéditeur) envoie des fonds depuis l'Europe vers l'Afrique et d'autres corridors via une application mobile. La remise des fonds au bénéficiaire s'effectue en espèces via un réseau d'agents de terrain, qui utilisent l'application PAYBID.

**Objectif principal** : permettre un transfert sécurisé, rapide et traçable de bout en bout, avec un mécanisme d'enchères descendantes entre agents pour optimiser les frais de livraison.

**Innovation clé** : le système d'enchères inversées — les agents se concurrencent à la baisse sur les frais proposés par le client, garantissant le meilleur tarif.

## 2. Cible

| Segment | Description |
|---|---|
| Particuliers (expéditeurs) | Diaspora en Europe envoyant vers l'Afrique de l'Ouest/Centrale |
| Bénéficiaires | Recevant en espèces via agents ou en Mobile Money |
| Agents PAYBID | Agents de terrain livrant le cash (indépendants ou salariés d'agence) |
| Agences partenaires | Structures locales employant des agents (compte commun d'agence) |
| Administrateurs | Équipe SENDBID (support, KYC, supervision, finance) |

## 3. Périmètre fonctionnel

### Application SENDBID (client)
- Inscription, connexion, vérification email+téléphone (OTP), PIN de sécurité
- KYC multi-niveaux (Tier 1/2/3) via Didit
- Wallet multi-devises (recharge Stripe/PayPal, retrait, virement P2P)
- Transferts internationaux (cash via agents, Mobile Money, virement bancaire)
- Système d'enchères descendantes entre agents
- Bénéficiaires, QR de retrait, reçus PDF, historique des opérations
- Chat tripartite (client/agent/bénéficiaire), notifications push/email/SMS
- Programme de fidélité, parrainage, litiges, limites

### Application PAYBID (agent)
- Gestion des enchères (voir, enchérir, accepter/décliner)
- Remise de cash avec validation par code/QR
- Caisse et flotte : compte commun d'agence, seuil de trésorerie 20%
- Gains, commissions, mouvements, demandes de fonds
- Scan QR bénéficiaire

### Panels web
- `/admin` — gestion utilisateurs, KYC, transferts, réconciliation
- `/superadmin` — configuration plateforme
- `/agency` — compte commun d'agence, agents, trésorerie
- `/partner` — partenaires de zone
- `/mobile-agent` — vue agent terrain
- `/sendbid`, `/paybid` — sites vitrines

## 4. Contraintes

| Type | Détail |
|---|---|
| Budget | Plateforme complète (backend + 2 apps + panels) |
| Technologies | Expo/React Native (mobile), FastAPI (backend), MongoDB (données), Docker/Dokploy (déploiement) |
| Réglementaire | KYC obligatoire, conformité RGPD, traçabilité des transactions, séquestre de fonds |
| Hébergement | VPS OVH (`51.195.109.156`), Dokploy, Traefik, HTTPS Let's Encrypt |
| Délai | Itérations par phases V01 → V03 |

## 5. Contraintes de qualité — "Zéro régression"

- Ne jamais casser la navigation, les routes ou les algorithmes existants
- Aucune erreur silencieuse : tous les messages serveur affichés à l'utilisateur
- Atomicité des opérations financières (pas de double débit)
- Même code source pour les 2 apps (variantes via `APP_VARIANT`)

## 6. Critères d'acceptation

- Un client peut s'inscrire, se vérifier, recharger et envoyer un transfert cash
- Un agent peut voir l'enchère, enchérir et livrer le cash au bénéficiaire
- Les panels admin permettent de superviser et traiter les KYC
- Le système fonctionne en HTTPS en production sur le serveur OVH
- Les 2 APK se connectent au backend de production
