/**
 * Helpers de vérification de compte (email + téléphone).
 * Utilisé pour bloquer les opérations financières côté client
 * (le backend revalide via require_verified_user — cf. deps.py).
 */

export const FINANCIAL_OPS_BLOCKED_MSG =
  "Il est nécessaire de vérifier votre email et votre numéro de téléphone pour effectuer un transfert ou toute autre opération";

export function isFullyVerified(user: { email_verified?: boolean; phone_verified?: boolean } | null | undefined): boolean {
  return !!user && !!user.email_verified && !!user.phone_verified;
}
