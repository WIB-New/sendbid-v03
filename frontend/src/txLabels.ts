/**
 * Libellés FR parlants pour les types de transactions wallet.
 * Utilisé par l'accueil, l'historique et le détail d'opération pour que
 * l'utilisateur ne voie jamais un type technique brut (ex. "transfer_escrow").
 */
const LABELS: Record<string, string> = {
  recharge: "Recharge du wallet",
  recharge_card: "Recharge par carte",
  recharge_cash_agent: "Recharge en espèces (agent)",
  recharge_paypal: "Recharge PayPal",
  recharge_qr: "Recharge QR",
  recharge_momo: "Recharge Mobile Money",
  wallet_recharge: "Recharge du wallet",
  topup: "Recharge du wallet",
  transfer_escrow: "Fonds bloqués — transfert",
  transfer_release: "Versement à l'agent",
  transfer_pickup: "Retrait remis au bénéficiaire",
  refund: "Remboursement",
  withdraw: "Retrait",
  withdraw_bank: "Retrait bancaire",
  withdraw_cash_agent: "Retrait en espèces (agent)",
  withdraw_momo: "Retrait Mobile Money",
  withdraw_paypal: "Retrait PayPal",
  p2p_in: "Argent reçu (P2P)",
  p2p_out: "Argent envoyé (P2P)",
  fee: "Frais de service",
  bonus: "Bonus",
  agency_cashin: "Encaissement agence",
  agent_earnings: "Gain agent",
  admin_adjustment: "Ajustement manuel",
};

export function txLabel(tx: any): string {
  if (!tx) return "Opération";
  if (tx.label) return tx.label;
  const type = String(tx.type || tx.kind || "").toLowerCase();
  return LABELS[type] || tx.type || "Opération";
}
