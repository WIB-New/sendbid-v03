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
  wallet_withdraw: "Retrait du wallet",
  p2p_in: "Virement reçu",
  p2p_out: "Virement envoyé",
  declare: "Déclaration de caisse",
  payout: "Paiement bénéficiaire",
  cashin: "Encaissement client",
  settlement: "Versement au siège",
  adjustment: "Régularisation",
  transfer_payout: "Remise transfert",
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

/** Devises sans centimes → 0 décimale, le reste → 2. */
export function amountDecimals(ccy?: string): number {
  return ["XAF", "XOF", "JPY", "KRW", "CLP", "GNF"].includes((ccy || "").toUpperCase()) ? 0 : 2;
}

/** Formate un montant selon sa devise. */
export function fmtAmount(n: number, ccy?: string): string {
  return n.toFixed(amountDecimals(ccy));
}

/** Taux de change avec précision adaptative — jamais "0.00". */
export function fmtRate(r: number): string {
  if (!r || !Number.isFinite(r) || r <= 0) return "—";
  return r >= 100 ? r.toFixed(2) : r >= 0.01 ? r.toFixed(4) : r.toFixed(6);
}

/** Libellés métier FR des modes de remise — jamais de CASH/BANK/MOMO brut. */
const DELIVERY_MODE_LABELS: Record<string, string> = {
  cash: "Espèces",
  bank: "Virement bancaire",
  momo: "Portefeuille mobile",
};
export function modeLabel(mode?: string): string {
  return DELIVERY_MODE_LABELS[String(mode || "").toLowerCase()] || "Espèces";
}
