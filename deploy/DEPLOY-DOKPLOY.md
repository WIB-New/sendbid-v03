# 🚀 Déploiement SENDBID / PAYBID sur VPS OVH avec Dokploy

## 📋 Prérequis

- ✅ VPS OVH Ubuntu 26.04 (`51.195.109.156`)
- ✅ Accès SSH `ubuntu@51.195.109.156` (port 22)
- ✅ Domaine `sendbid.app` géré par un registrar (DNS accessible)
- ✅ Repo GitHub avec le code (optionnel — sinon upload manuel)

---

## 🌐 Étape 0 — DNS

Chez votre registrar de nom de domaine, créez ces enregistrements **A** pointant vers `51.195.109.156` :

| Domaine | Type | Valeur | TTL |
|---|---|---|---|
| `sendbid.app` | A | `51.195.109.156` | 300 |
| `www.sendbid.app` | A | `51.195.109.156` | 300 |
| `sendbid.ovh.net` | A | `51.195.109.156` | 300 |
| `paybid.sendbid.app` | A | `51.195.109.156` | 300 |
| `dokploy.sendbid.app` | A | `51.195.109.156` | 300 |

**Vérification** : `dig +short sendbid.ovh.net` doit renvoyer `51.195.109.156`.

---

## 🖥️ Étape 1 — Préparer le VPS

Depuis votre machine locale :

```bash
# Copier le script d'installation sur le serveur
scp /app/deploy/install-dokploy-ubuntu.sh ubuntu@51.195.109.156:/tmp/

# Se connecter et exécuter
ssh ubuntu@51.195.109.156
sudo bash /tmp/install-dokploy-ubuntu.sh
```

Le script :
1. Met à jour Ubuntu
2. Installe Docker Engine + Compose plugin
3. Configure le firewall UFW (22, 80, 443, 3000)
4. Installe Dokploy (via l'installeur officiel)

⏱️ Durée : 5–8 min.

---

## 🎛️ Étape 2 — Configuration Dokploy

1. Ouvrez `http://51.195.109.156:3000` → créez le compte admin
2. **Settings → Server**
   - Domain : `dokploy.sendbid.app`
   - HTTPS : activer Let's Encrypt (email valide)
3. **Settings → Git** (optionnel)
   - Connectez votre GitHub / GitLab
   - Ajoutez le repo `sendbid`

---

## 📦 Étape 3 — Déployer les 4 services

### 3.1 Créer un projet

Dashboard → **New Project** → nom : `sendbid` → type : **Docker Compose**

### 3.2 Source du code

Deux options :

**Option A — GitHub** (recommandé, redeploy auto sur push)
- Repository : `<votre-org>/sendbid`
- Branch : `main`
- Compose path : `docker-compose.yml`

**Option B — Upload manuel**
- Compressez `/app` en `.tar.gz`
- Uploadez via l'interface Dokploy

### 3.3 Variables d'environnement

Copiez le contenu de `deploy/.env.production.example` dans **Environment** et remplissez :

**Obligatoire — À GÉNÉRER (chaînes aléatoires 64 caractères) :**
```bash
JWT_SECRET=$(openssl rand -hex 32)
QR_HMAC_SECRET=$(openssl rand -hex 32)
CSRF_SECRET=$(openssl rand -hex 32)
MONGO_ROOT_PASSWORD=$(openssl rand -base64 24 | tr -d '=+/')
```

**Obligatoire — À DÉFINIR :**
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- `DEMO_CLIENT_EMAIL`, `DEMO_CLIENT_PASSWORD`, `DEMO_CLIENT_PIN`
- `STRIPE_API_KEY`, `STRIPE_WEBHOOK_SECRET` (si Stripe utilisé)
- `EXPO_PUBLIC_STRIPE_PK`

**Optionnel** : Twilio, SendGrid, PayPal, DIDIT, Google Maps, CinetPay, Emergent LLM.

### 3.4 Domaines par service

| Service | Domain | HTTPS |
|---|---|---|
| `backend` | `sendbid.ovh.net` | Let's Encrypt |
| `sendbid-frontend` | `sendbid.app` + `www.sendbid.app` | Let's Encrypt |
| `paybid-frontend` | `paybid.sendbid.app` | Let's Encrypt |
| `mongo` | *(interne)* | — |

Les labels Traefik sont déjà déclarés dans `docker-compose.yml` — Dokploy les picke automatiquement.

### 3.5 Deploy

Cliquez **Deploy** — Dokploy va :
1. Cloner le repo
2. Build les 4 conteneurs (5–8 min sur premier build)
3. Provisionner les certificats Let's Encrypt
4. Démarrer la stack

---

## ✅ Étape 4 — Vérifier

```bash
# Backend healthcheck
curl https://sendbid.ovh.net/api/health
# → {"status":"ok","mongo":"up"}

# Frontend Sendbid
curl -I https://sendbid.app
# → HTTP/2 200

# Frontend Paybid
curl -I https://paybid.sendbid.app
# → HTTP/2 200

# Panel Admin (login page)
curl -I https://sendbid.ovh.net/api/web/admin
# → HTTP/2 200
```

Ouvrez dans le navigateur :
- <https://sendbid.app> → app client
- <https://paybid.sendbid.app> → app agent
- <https://sendbid.ovh.net/api/web/admin> → panel admin (`admin@sendbid.app` / `Admin@123!`)
- <https://sendbid.ovh.net/api/web/superadmin> → super admin
- <https://sendbid.ovh.net/api/web/partner> → partenaire
- <https://sendbid.ovh.net/api/web/agency> → agence
- <https://sendbid.ovh.net/api/web/agent> → agent mobile

---

## 🔄 Étape 5 — Mises à jour

**Auto** (si repo GitHub connecté) : `git push origin main` → Dokploy redeploy.

**Manuel** : Dashboard → projet → **Redeploy**.

---

## 🗄️ Backups MongoDB

Dokploy → Service `mongo` → **Backups** → Schedule quotidien.
Ou en CLI :
```bash
docker exec sendbid_mongo_1 mongodump \
  --uri "mongodb://sendbid_admin:${MONGO_ROOT_PASSWORD}@localhost:27017/sendbid?authSource=admin" \
  --archive=/tmp/backup-$(date +%F).archive
```

---

## 🐛 Dépannage

### Le backend ne démarre pas
```bash
docker logs sendbid_backend_1 --tail 100
```
Vérifiez `MONGO_URL` et que `mongo` est **healthy** (`docker ps`).

### Certificats Let's Encrypt en échec
- Vérifiez que le DNS pointe bien vers le VPS : `dig +short sendbid.ovh.net`
- Vérifiez que le port 80 est ouvert (UFW) : `sudo ufw status`
- Traefik logs : `docker logs dokploy-traefik --tail 50`

### 502 Bad Gateway sur `sendbid.ovh.net`
- Le backend n'a pas encore fini son startup (attendez 40–60 s le premier boot)
- Traefik n'est pas connecté au réseau `dokploy-network` : `docker network inspect dokploy-network`

### Reset complet
```bash
cd /var/lib/dokploy/projects/sendbid
docker compose down -v   # ATTENTION : -v efface le volume MongoDB
docker compose up -d
```

---

## 🔐 Sécurité recommandée

- [ ] Changez le mot de passe SSH `ubuntu` → clé SSH uniquement
- [ ] Désactivez le login root : `PermitRootLogin no` dans `/etc/ssh/sshd_config`
- [ ] Activez **Fail2ban** pour SSH : `apt install fail2ban`
- [ ] Rotate `JWT_SECRET` / `CSRF_SECRET` tous les 6 mois
- [ ] Sauvegardez `MONGO_ROOT_PASSWORD` dans un password manager
- [ ] Activez **2FA** sur le compte Dokploy admin
- [ ] Restreignez l'accès à Dokploy UI : Settings → firewall par IP

---

## 📞 Support

- Dokploy docs : <https://docs.dokploy.com>
- Traefik : <https://doc.traefik.io/traefik/>
- Issues : dépôt GitHub Sendbid

*Dernière mise à jour : juin 2026*
