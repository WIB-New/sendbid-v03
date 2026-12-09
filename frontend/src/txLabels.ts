/**
 * Libellés des types de transactions wallet.
 *
 * Source de vérité : le backend renvoie `tx.label`/`tx.description` déjà
 * localisés dans la langue du compte (services/labels.py). Ce fichier ne
 * sert que de SECOURS quand l'API n'en fournit pas — les libellés de
 * secours sont en anglais neutre (lingua franca) plutôt qu'en français.
 */
import { t } from "./i18n";
import { ccy } from "./utils/money";

const LABELS: Record<string, string> = {
  recharge: "Wallet top-up",
  recharge_card: "Card top-up",
  recharge_cash_agent: "Cash top-up (agent)",
  recharge_paypal: "PayPal top-up",
  recharge_qr: "QR top-up",
  recharge_momo: "Mobile Money top-up",
  wallet_recharge: "Wallet top-up",
  topup: "Wallet top-up",
  transfer_escrow: "Funds locked — transfer",
  transfer_release: "Payout to agent",
  transfer_pickup: "Cash handed to beneficiary",
  refund: "Refund",
  withdraw: "Withdrawal",
  withdraw_bank: "Bank withdrawal",
  withdraw_cash_agent: "Cash withdrawal (agent)",
  withdraw_momo: "Mobile Money withdrawal",
  withdraw_paypal: "PayPal withdrawal",
  wallet_withdraw: "Wallet withdrawal",
  p2p_in: "Transfer received",
  p2p_out: "Transfer sent",
  declare: "Cash declaration",
  payout: "Beneficiary payout",
  cashin: "Client collection",
  cashin_agent: "Cash deposit (agent)",
  settlement: "Head office settlement",
  adjustment: "Adjustment",
  transfer_payout: "Transfer payout",
  fee: "Service fee",
  bonus: "Bonus",
  agency_cashin: "Agency deposit",
  agent_earnings: "Agent earnings",
  agent_cash_withdraw: "Client cash withdrawal",
  agent_cash_recharge: "Client cash deposit",
  convert_in: "Currency conversion",
  convert_out: "Currency conversion",
  admin_adjustment: "Manual adjustment",
  admin_credit: "Administrator credit",
  admin_debit: "Administrator debit",
};

export function txLabel(tx: any): string {
  if (!tx) return "Operation";
  if (tx.label) return tx.label;
  const type = String(tx.type || tx.kind || "").toLowerCase();
  return LABELS[type] || tx.type || "Operation";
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

/**
 * Taux affiché de la parité FORTE vers la FAIBLE (règle boss) — jamais
 * « 1 XAF = 0,0015 EUR », toujours « 1 EUR = 655,96 XAF ».
 * `rate` = nombre d'unités de `toCcy` pour 1 `fromCcy`.
 */
export function fmtRateStrongToWeak(rate: number, fromCcy: string, toCcy: string): string {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return "—";
  return rate >= 1
    ? `1 ${ccy(fromCcy)} = ${fmtRate(rate)} ${ccy(toCcy)}`
    : `1 ${ccy(toCcy)} = ${fmtRate(1 / rate)} ${ccy(fromCcy)}`;
}

/** Modes de remise — libellés localisés (clés delivery.* du dictionnaire). */
export function modeLabel(mode?: string): string {
  const m = String(mode || "").toLowerCase();
  const key = `delivery.${m}`;
  const v = t(key);
  return v === key ? t("delivery.cash") : v;
}
