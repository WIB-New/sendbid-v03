# ✅ SENDBID + PAYBID — État du déploiement OVH

**VPS** : `51.254.221.7` · Ubuntu 26.04
**Date** : juin 2026

---

## 🟢 Ce qui est déjà déployé et opérationnel

| Composant | État | Port / Version |
|---|---|---|
| **Docker Engine** | ✅ Running | 29.8.1 |
| **UFW Firewall** | ✅ Active | 22 · 80 · 443 · 3000 |
| **Dokploy UI** | ✅ Healthy | `:3000` |
| **Dokploy Traefik** | ✅ Running | :80 · :443 |
| **Dokploy PostgreSQL** | ✅ Running | :5432 (interne) |
| **MongoDB Sendbid** | ✅ Healthy | conteneur `sendbid-mongo-1` |
| **Backend Sendbid** | ✅ Healthy | conteneur `sendbid-backend-1` |
| **Traefik routing** | ✅ Configuré | `api.sendbid.app` → backend |
| **DB seed** | ✅ 84+ utilisateurs, transferts, wallets | tous rôles + partenaire zones SN/ML/BF |

### Tests validés

```
Test via Traefik avec Host: api.sendbid.app
  /                → HTTP 200 ✅  (portail SENDBID + PAYBID)
  /sendbid         → HTTP 200 ✅  (site Sendbid)
  /paybid          → HTTP 200 ✅  (site Paybid)
  /superadmin      → HTTP 200 ✅  (panel Super-Admin)
  /admin           → HTTP 200 ✅  (panel Admin)
  /agency          → HTTP 200 ✅  (panel Agence)
  /partner         → HTTP 200 ✅  (panel Partenaire)
  /mobile-agent    → HTTP 200 ✅  (panel Agent mobile)
  /api/health      → {"status":"ok","mongo":"up"}
```

---

## 🎯 Ce qu'il reste à faire (côté utilisateur)

### 1️⃣ Créer les DNS A-records

Chez votre registrar `sendbid.app`, ajoutez :

| Enregistrement | Type | Valeur | TTL |
|---|---|---|---|
| **`api.sendbid.app`** | **A** | **`51.254.221.7`** | 300 |
| `sendbid.app` | A | `51.254.221.7` | 300 (optionnel) |
| `www.sendbid.app` | A | `51.254.221.7` | 300 (optionnel) |
| `paybid.sendbid.app` | A | `51.254.221.7` | 300 (optionnel) |

Vérifiez avec : `dig +short api.sendbid.app` doit renvoyer `51.254.221.7`.

### 2️⃣ (Automatique) SSL Let's Encrypt

Dès que le DNS est propagé, la première requête HTTPS déclenchera :
- Challenge HTTP-01 sur `/.well-known/acme-challenge/`
- Émission automatique du certificat par Let's Encrypt
- Redirection HTTPS active

Aucune intervention manuelle nécessaire.

### 3️⃣ Compte admin Dokploy (optionnel)

Ouvrez `http://51.254.221.7:3000` → créer le compte admin Dokploy.
**Note** : ce compte est utile uniquement si vous voulez ré-déployer via l'interface graphique. Le déploiement actuel a été fait via `docker compose` directement (plus rapide) + un fichier Traefik dynamique.

---

## 🔧 Commandes utiles (en SSH)

```bash
ssh ubuntu@51.254.221.7

# État des conteneurs
sudo docker ps

# Logs backend
sudo docker logs sendbid-backend-1 --tail 50 -f

# Logs MongoDB
sudo docker logs sendbid-mongo-1 --tail 50

# Redémarrer le backend seul
cd /home/ubuntu/sendbid && sudo docker compose restart backend

# Redémarrer TOUT
cd /home/ubuntu/sendbid && sudo docker compose down && sudo docker compose up -d

# Backup MongoDB
sudo docker exec sendbid-mongo-1 mongodump \
  --uri "mongodb://sendbid_admin:$(grep MONGO_ROOT_PASSWORD /home/ubuntu/sendbid/.env | cut -d= -f2)@localhost:27017/sendbid?authSource=admin" \
  --archive=/tmp/backup-$(date +%F).archive

# Voir la config Traefik
sudo cat /etc/dokploy/traefik/dynamic/sendbid.yml

# Recharger Traefik (auto avec watch=true, mais si besoin)
sudo docker restart dokploy-traefik
```

---

## 📁 Fichiers clés sur le serveur

| Fichier | Rôle |
|---|---|
| `/home/ubuntu/sendbid/` | Code source (backend + docker-compose) |
| `/home/ubuntu/sendbid/.env` | Variables prod (JWT_SECRET, MONGO_PASSWORD, etc.) |
| `/home/ubuntu/sendbid/docker-compose.yml` | Stack Sendbid |
| `/etc/dokploy/traefik/dynamic/sendbid.yml` | Routes Traefik (HTTP + HTTPS + LetsEncrypt) |
| `/etc/dokploy/traefik/traefik.yml` | Config globale Traefik (géré par Dokploy) |

---

## 🔐 Comptes de démonstration (à changer en prod !)

Voir `/app/memory/test_credentials.md` et `/app/docs/PANELS_URLS.md`.

| Panel | Email | Mot de passe |
|---|---|---|
| Super-Admin | `superadmin@sendbid.app` | `SuperAdmin@123!` |
| Admin | `admin@sendbid.app` | `Admin@123!` |
| Partenaire | `partner@sendbid.app` | `Partner@123!` |
| Agence | `agency@paybid.app` | `Agency@123!` |
| Agent mobile | `agent@paybid.app` | `Agent@123!` |
| Client démo | `client@sendbid.app` | `Client@123!` (PIN 123456) |

⚠️ **En production** : ouvrez le panel Super-Admin et changez immédiatement tous ces mots de passe.

---

## 🔒 Sécurité prod recommandée

- [ ] Rotate `JWT_SECRET`, `QR_HMAC_SECRET`, `CSRF_SECRET` (dans `/home/ubuntu/sendbid/.env`)
- [ ] Rotate `MONGO_ROOT_PASSWORD` idem
- [ ] Rotate le mot de passe utilisateur `ubuntu` (SSH) → utilisez une clé SSH à la place
- [ ] `PermitRootLogin no` dans `/etc/ssh/sshd_config`
- [ ] Installez **Fail2ban** : `sudo apt install fail2ban`
- [ ] Activez la **2FA** sur Dokploy (Settings → Security)
- [ ] Configurez les **backups MongoDB** quotidiens (cron ou Dokploy)

---

*Dernière mise à jour : juin 2026*
