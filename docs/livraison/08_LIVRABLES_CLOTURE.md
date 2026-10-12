# Livrables de clôture — SENDBID / PAYBID

## Code source
- Dépôt : `https://github.com/WIB-New/sendbid-v03` (branche `main`)
- `frontend/` (Expo/RN), `backend/` (FastAPI), `docker-compose.yml`, `deploy/`, `docs/`

## Applications livrées
| Artefact | Package | Lien |
|---|---|---|
| APK SENDBID | `com.sendbid.app` | `https://expo.dev/artifacts/eas/LeY80nZIqjBAX0MH1EYqp1w-KFLZ3f3hUKAZWzcv44M.apk` |
| APK PAYBID | `com.paybid.app` | `https://expo.dev/artifacts/eas/YB_Gw9Gcgp8l__qobIXjlzRHBgSZregP9CzrWFAtgKE.apk` |
| Web preview | — | `https://sendbid.51-195-109-156.sslip.io/sendbid` |

## Documentation livrée (`docs/livraison/`)
1. Cahier des charges
2. Spécifications fonctionnelles
3. Conception UX/UI
4. Architecture et modèle de données
5. API + README
6. Cahier de recette + PV
7. Déploiement et exploitation
8. Livrables de clôture (ce document)

## Accès fournis
- VPS OVH `51.195.109.156` (SSH), Dokploy
- Comptes test : agent `agent@paybid.app`, manager `hq@paybid.app`, agence `agency@paybid.app`, runner `runner@paybid.app`
- ⚠️ Rotation des secrets recommandés après livraison (JWT, Twilio, Stripe, SMTP)

## État fonctionnel à livraison
Transferts, enchères descendantes, wallet, P2P multi-devises, KYC Didit, SMTP Gmail, panels — **opérationnels**.
SMS Twilio et push Firebase : codes prêts, en attente d'identifiants finaux client.
