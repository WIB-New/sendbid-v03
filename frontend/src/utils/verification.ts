/**
 * Helpers de vérification de compte (email + téléphone).
 * Utilisé pour bloquer les opérations financières côté client
 * (le backend revalide via require_verified_user — cf. deps.py).
 */

import { t } from "../i18n";

/** Message traduit — fonction (pas const) pour suivre la locale active. */
export function financialOpsBlockedMsg(): string {
  return t("verification.financialOpsBlocked");
}

export function isFullyVerified(user: { email_verified?: boolean; phone_verified?: boolean } | null | undefined): boolean {
  return !!user && !!user.email_verified && !!user.phone_verified;
}
