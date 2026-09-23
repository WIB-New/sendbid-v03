#!/usr/bin/env bash
# Non-interactive iOS Ad Hoc build trigger.
# Runs 2 EAS iOS builds in the background using ASC API Key credentials.
set -euo pipefail

cd /app/frontend

export APPLE_ID="albertfas@yahoo.fr"
export APPLE_APP_SPECIFIC_PASSWORD="jnai-pcjd-zycy-xjgr"
export EXPO_APPLE_TEAM_ID="9WJ3KYG945"
export EXPO_ASC_API_KEY_PATH="/app/backend/secrets/AuthKey_K3WVJNZ35U.p8"
export EXPO_ASC_KEY_ID="K3WVJNZ35U"
export EXPO_ASC_ISSUER_ID="f47429e5-8828-4ff7-9d79-5a8c53c25870"

LOG_DIR="/app/logs"
mkdir -p "$LOG_DIR"

echo "=== [$(date)] Triggering iOS Ad Hoc build : SENDBID ==="
APP_VARIANT=sendbid npx eas build \
  --platform ios \
  --profile adhoc-ios-sendbid \
  --non-interactive \
  --no-wait 2>&1 | tee -a "$LOG_DIR/ios_build_sendbid.log" || echo "Sendbid build kickoff failed"

echo ""
echo "=== [$(date)] Triggering iOS Ad Hoc build : PAYBID ==="
APP_VARIANT=paybid npx eas build \
  --platform ios \
  --profile adhoc-ios-paybid \
  --non-interactive \
  --no-wait 2>&1 | tee -a "$LOG_DIR/ios_build_paybid.log" || echo "Paybid build kickoff failed"

echo ""
echo "=== [$(date)] DONE ==="
echo "Check builds at: https://expo.dev/accounts/emergent-em-user-org_8b5be470-b5a0-4f1a-a349-d6ef49112869/projects/sendbid/builds"
