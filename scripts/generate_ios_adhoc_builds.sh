#!/usr/bin/env bash
# ────────────────────────────────────────────────────────────────────
# generate_ios_adhoc_builds.sh — Sendbid + Paybid iOS Ad Hoc IPA
#
# Usage :
#   cd /app/frontend
#   sudo bash /app/scripts/generate_ios_adhoc_builds.sh
#
# Ce script :
#   1) Configure ASC API Key (P8) sur le projet EAS
#   2) Enregistre les devices Apple (UDIDs) pour la distribution Ad Hoc
#   3) Lance les 2 builds iOS Ad Hoc (Sendbid + Paybid)
#
# Interactive : oui, EAS demande confirmation à quelques étapes.
# ────────────────────────────────────────────────────────────────────
set -euo pipefail

cd /app/frontend

# ── Credentials Apple Developer (compte albertfas@yahoo.fr, Team 9WJ3KYG945) ──
export APPLE_ID="albertfas@yahoo.fr"
export APPLE_APP_SPECIFIC_PASSWORD="jnai-pcjd-zycy-xjgr"
export EXPO_APPLE_TEAM_ID="9WJ3KYG945"
export EXPO_ASC_API_KEY_PATH="/app/backend/secrets/AuthKey_K3WVJNZ35U.p8"
export EXPO_ASC_KEY_ID="K3WVJNZ35U"
export EXPO_ASC_ISSUER_ID="f47429e5-8828-4ff7-9d79-5a8c53c25870"

echo "══════════════════════════════════════════════════════════════"
echo "  🍎 iOS Ad Hoc IPA — Sendbid + Paybid"
echo "══════════════════════════════════════════════════════════════"
echo ""
echo "Compte Apple Developer : $APPLE_ID (Team $EXPO_APPLE_TEAM_ID)"
echo ""

# ── ÉTAPE 1 : Enregistrer les UDIDs des devices Apple ────────────────
echo "🔹 ÉTAPE 1 — Enregistrer les devices Apple (UDIDs)"
echo ""
echo "Ouvrez cette URL sur CHAQUE iPhone que vous voulez utiliser pour tester :"
echo ""
npx eas device:create --apple-team-id "$EXPO_APPLE_TEAM_ID" 2>&1 | grep -oE 'https://[^ ]+' | head -1
echo ""
echo "→ Sur chaque device :"
echo "  1. Ouvrez l'URL Safari"
echo "  2. Téléchargez le profil"
echo "  3. Réglages > Général > VPN et gestion de profil → Installer"
echo ""
read -rp "Appuyez sur ENTRÉE une fois tous les devices enregistrés..."

# Lister devices enregistrés
echo ""
echo "🔹 Devices enregistrés :"
npx eas device:list --apple-team-id "$EXPO_APPLE_TEAM_ID"
echo ""

# ── ÉTAPE 2 : Configurer les credentials iOS (cert dist + provisioning profile Ad Hoc) ──
echo "🔹 ÉTAPE 2 — Configurer les credentials Ad Hoc"
echo "→ Répondez :"
echo "     - iOS credentials : Set up a new Distribution Certificate → Yes"
echo "     - Set up a new Provisioning Profile → Yes"
echo "     - Distribution type : Ad Hoc"
echo ""
npx eas credentials --platform ios

# ── ÉTAPE 3 : Lancer les 2 builds ────────────────────────────────────
echo ""
echo "🚀 ÉTAPE 3 — Lancer les builds"
echo ""

echo "→ Build Sendbid (com.sendbid.app)..."
APP_VARIANT=sendbid npx eas build --platform ios --profile adhoc-ios-sendbid --non-interactive --no-wait

echo ""
echo "→ Build Paybid (com.paybid.app)..."
APP_VARIANT=paybid npx eas build --platform ios --profile adhoc-ios-paybid --non-interactive --no-wait

echo ""
echo "✅ Builds lancés en background. Statut :"
echo "   https://expo.dev/accounts/emergent-em-user-org_8b5be470-b5a0-4f1a-a349-d6ef49112869/projects/sendbid/builds"
echo ""
echo "⏱️  Durée typique : 12-18 min par build."
echo ""
echo "Une fois le build terminé, EAS vous fournit un lien QR + URL de téléchargement direct sur l'iPhone."
