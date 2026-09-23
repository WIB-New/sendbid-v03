#!/usr/bin/env bash
# install-dokploy-ubuntu.sh — Ubuntu 22.04 / 24.04 / 26.04
#
# Prépare un VPS Ubuntu OVH pour Sendbid/Paybid en installant :
#   - Mises à jour APT
#   - Docker Engine + Compose plugin
#   - Pare-feu UFW (SSH / HTTP / HTTPS / 3000 Dokploy)
#   - Dokploy (installeur officiel)
#
# Usage :
#   sudo bash /tmp/install-dokploy-ubuntu.sh
#
# Testé sur : Ubuntu 22.04 (jammy), 24.04 (noble), 26.04 (resolute)

set -euo pipefail

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
log()   { echo -e "${GREEN}[$(date +%H:%M:%S)]${NC} $*"; }
warn()  { echo -e "${YELLOW}[$(date +%H:%M:%S)] ⚠${NC} $*"; }
error() { echo -e "${RED}[$(date +%H:%M:%S)] ✗${NC} $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || error "Lancez ce script en root ou avec sudo."

export DEBIAN_FRONTEND=noninteractive

log "📦 1/6 — Mise à jour système…"
apt-get update -qq
apt-get upgrade -y -qq
apt-get install -y -qq ca-certificates curl wget git ufw jq gnupg lsb-release

CODENAME=$(lsb_release -cs)
UBUNTU_VERSION=$(lsb_release -rs)
log "OS : Ubuntu ${UBUNTU_VERSION} (${CODENAME})"

log "🔥 2/6 — Firewall UFW (22 / 80 / 443 / 3000)…"
ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp   comment 'SSH' >/dev/null
ufw allow 80/tcp   comment 'HTTP + LetsEncrypt' >/dev/null
ufw allow 443/tcp  comment 'HTTPS' >/dev/null
ufw allow 3000/tcp comment 'Dokploy UI' >/dev/null
ufw --force enable >/dev/null

if ! command -v docker >/dev/null 2>&1; then
  log "🐳 3/6 — Installation Docker Engine…"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
  chmod a+r /etc/apt/keyrings/docker.gpg

  # Ubuntu 26.04 (resolute) : pas de canal Docker dédié → fallback sur "noble" (24.04) qui est compat binaire
  DOCKER_CODENAME="$CODENAME"
  case "$CODENAME" in
    resolute|oracular|plucky) DOCKER_CODENAME="noble"; warn "Ubuntu $CODENAME sans canal Docker → fallback sur 'noble' (24.04)";;
  esac

  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${DOCKER_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable docker --now
  log "✓ Docker installé : $(docker --version)"
else
  log "✓ Docker déjà présent : $(docker --version)"
fi

# ── Autoriser ubuntu à utiliser docker sans sudo (bonus) ──
if id ubuntu >/dev/null 2>&1; then
  usermod -aG docker ubuntu || true
fi

log "🚀 4/6 — Installation Dokploy…"
if docker ps -a --format '{{.Names}}' | grep -q "^dokploy$"; then
  warn "Conteneur 'dokploy' déjà présent — skip."
else
  curl -sSL https://dokploy.com/install.sh | sh
fi

log "🔍 5/6 — Vérification…"
sleep 12
docker ps --format '{{.Names}}' | grep -q dokploy \
  && log "✓ Dokploy actif" \
  || warn "Dokploy pas encore visible — patientez 30–60 s puis 'docker ps'."

IP_PUB=$(curl -s -4 --max-time 5 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')

echo
echo "╔══════════════════════════════════════════════════════════════════════╗"
echo "║                    ✅ SERVEUR PRÊT                                    ║"
echo "╠══════════════════════════════════════════════════════════════════════╣"
echo "║                                                                        ║"
echo "║  🌍 Dokploy UI : http://${IP_PUB}:3000"
echo "║                                                                        ║"
echo "║  📋 PROCHAINES ÉTAPES :                                                ║"
echo "║                                                                        ║"
echo "║  1) DNS A-records pointant vers ${IP_PUB} :"
echo "║       api.sendbid.app                                                  ║"
echo "║       sendbid.app                                                      ║"
echo "║       www.sendbid.app                                                  ║"
echo "║       paybid.sendbid.app                                               ║"
echo "║                                                                        ║"
echo "║  2) Ouvrez http://${IP_PUB}:3000 → créez le compte admin Dokploy       ║"
echo "║                                                                        ║"
echo "║  3) Settings > Server > SSL/TLS : activez Let's Encrypt                ║"
echo "║                                                                        ║"
echo "║  4) Projet 'sendbid' → Compose → docker-compose.yml                   ║"
echo "║     Copiez le contenu de deploy/.env.production.example                ║"
echo "║     Remplissez toutes les variables <changez_moi>                      ║"
echo "║     Deploy !                                                           ║"
echo "║                                                                        ║"
echo "║  Guide complet : deploy/DEPLOY-DOKPLOY.md                              ║"
echo "║                                                                        ║"
echo "╚══════════════════════════════════════════════════════════════════════╝"
