"""Libellés métier — descriptions françaises propres des opérations.

Objectif : toute opération visible dans l'historique client/agent/admin
porte un `label` (titre court) et une `description` (phrase métier claire),
y compris les opérations déclenchées par un administrateur.

Appliqué à la LECTURE (enrichissement à la volée) → zéro migration de
données, zéro régression sur les documents existants.
"""
from typing import Any, Dict, Optional

# ────────────────────────────────────────────────────────────────────
# Types de transactions wallet (collection wallet_tx)
# ────────────────────────────────────────────────────────────────────
WALLET_LABELS = {
    "recharge": "Recharge par carte",
    "recharge_paypal": "Recharge PayPal",
    "recharge_cinetpay": "Recharge Mobile Money",
    "recharge_momo": "Recharge Mobile Money",
    "p2p_out": "Virement envoyé",
    "p2p_in": "Virement reçu",
    "p2p": "Virement entre comptes",
    "withdraw": "Retrait de fonds",
    "withdraw_bank": "Retrait bancaire",
    "withdraw_cash_agent": "Retrait espèces chez agent",
    "recharge_cash_agent": "Dépôt espèces chez agent",
    "transfer": "Transfert international",
    "transfer_debit": "Transfert international",
    "escrow_debit": "Transfert international (séquestre)",
    "escrow_release": "Libération de séquestre",
    "refund": "Remboursement de transfert",
    "agency_cashin": "Dépôt en agence",
    "agency_cashout": "Retrait en agence",
    "admin_adjustment": "Ajustement administrateur",
    "admin_credit": "Crédit administrateur",
    "admin_debit": "Débit administrateur",
    "convert_out": "Conversion de devise",
    "convert_in": "Conversion de devise",
    "fee": "Frais de service",
    "commission": "Commission",
    "bonus": "Bonus",
    "referral_bonus": "Bonus de parrainage",
    "loyalty_reward": "Récompense fidélité",
}

# ────────────────────────────────────────────────────────────────────
# Types de mouvements de caisse agent (agent_float_movements / float_movements)
# ────────────────────────────────────────────────────────────────────
MOVEMENT_LABELS = {
    "declare": "Déclaration d'espèces",
    "payout": "Remise au bénéficiaire",
    "cashin": "Encaissement client",
    "agency_cashin": "Encaissement client",
    "agency_cashout": "Décaissement client",
    "settlement": "Règlement au siège",
    "adjustment": "Ajustement de caisse",
    "transfer_payout": "Remise de transfert",
    "replenishment": "Réapprovisionnement",
    "loan": "Avance plateforme",
    "float_deposit": "Versement de caisse",
    "wallet_withdraw": "Remise espèces (retrait wallet)",
    "wallet_recharge": "Encaissement espèces (recharge wallet)",
}


def _fmt_amount(amount: Any, currency: Optional[str]) -> str:
    try:
        return f"{abs(float(amount)):,.2f} {currency or ''}".replace(",", " ").strip()
    except (TypeError, ValueError):
        return f"{amount} {currency or ''}".strip()


def tx_label(tx: Dict[str, Any]) -> str:
    """Titre court pour une transaction wallet."""
    t = (tx.get("type") or "").strip()
    return WALLET_LABELS.get(t) or t.replace("_", " ").capitalize() or "Opération"


def tx_description(tx: Dict[str, Any]) -> str:
    """Phrase métier claire décrivant la transaction pour l'utilisateur."""
    t = (tx.get("type") or "").strip()
    amount = _fmt_amount(tx.get("amount"), tx.get("currency"))
    counterparty = (tx.get("counterparty") or "").strip()
    note = (tx.get("note") or "").strip()

    if t == "p2p_out":
        base = f"Virement de {amount} envoyé à {counterparty or 'un utilisateur'}"
        cp = tx.get("counterpart_amount")
        if cp and tx.get("counterpart_currency") and tx.get("counterpart_currency") != tx.get("currency"):
            base += f" — il a reçu {_fmt_amount(cp, tx.get('counterpart_currency'))}"
        return base
    if t == "p2p_in":
        return f"Virement de {amount} reçu de {counterparty or 'un utilisateur'}"
    if t in ("admin_adjustment", "admin_credit", "admin_debit"):
        direction = "crédité" if float(tx.get("amount") or 0) >= 0 else "débité"
        base = f"Votre compte a été {direction} de {amount} par l'équipe SENDBID"
        return f"{base} — Motif : {note}" if note else base
    if t == "agency_cashin":
        return f"Dépôt de {amount} effectué en agence" + (f" — {note}" if note else "")
    if t == "agency_cashout":
        return f"Retrait de {amount} effectué en agence" + (f" — {note}" if note else "")
    if t in ("transfer", "transfer_debit", "escrow_debit"):
        return f"Transfert de {amount} en cours de traitement"
    if t in ("convert_out", "convert_in"):
        cp_amt = tx.get("counterpart_amount")
        cp_ccy = tx.get("counterpart_currency")
        if cp_amt and cp_ccy:
            return f"Conversion de {_fmt_amount(cp_amt, cp_ccy)} en {amount}" if t == "convert_in" \
                else f"Conversion de {amount} en {_fmt_amount(cp_amt, cp_ccy)}"
        return f"Conversion de {amount}"
    if t == "refund":
        return f"Remboursement de {amount} sur votre transfert"
    if t in ("recharge", "recharge_paypal", "recharge_cinetpay", "recharge_momo"):
        return f"Recharge de {amount} sur votre portefeuille"
    if t in ("withdraw", "withdraw_bank"):
        return f"Retrait de {amount} depuis votre portefeuille"
    if t == "withdraw_cash_agent":
        return f"Retrait de {amount} en espèces remis par {counterparty or 'un agent PAYBID'}"
    if t == "recharge_cash_agent":
        return f"Dépôt de {amount} en espèces encaissé par {counterparty or 'un agent PAYBID'}"
    if note:
        return note
    label = tx_label(tx)
    return f"{label} — {amount}"


def movement_label(mv: Dict[str, Any]) -> str:
    """Titre court pour un mouvement de caisse agent."""
    t = (mv.get("type") or mv.get("movement_type") or "").strip()
    return MOVEMENT_LABELS.get(t) or t.replace("_", " ").capitalize() or "Mouvement"


def movement_description(mv: Dict[str, Any]) -> str:
    """Phrase métier claire pour un mouvement de caisse agent."""
    t = (mv.get("type") or mv.get("movement_type") or "").strip()
    amount = _fmt_amount(mv.get("amount_signed", mv.get("amount")), mv.get("currency"))
    reason = (mv.get("reason") or mv.get("note") or "").strip()

    if t == "declare":
        return f"Déclaration de {amount} en espèces" + (f" — {reason}" if reason else "")
    if t == "payout":
        return f"Remise de {amount} au bénéficiaire" + (f" — {reason}" if reason else "")
    if t in ("cashin", "agency_cashin"):
        return f"Encaissement de {amount} auprès d'un client"
    if t == "agency_cashout":
        return f"Décaissement de {amount} au profit d'un client"
    if t == "wallet_withdraw":
        return f"Remise de {amount} en espèces à un client (retrait wallet)"
    if t == "wallet_recharge":
        return f"Encaissement de {amount} en espèces d'un client (recharge wallet)"
    if t == "settlement":
        return f"Versement de {amount} au siège" + (f" — {reason}" if reason else "")
    if t == "adjustment":
        return f"Ajustement de caisse de {amount}" + (f" — {reason}" if reason else "")
    if reason:
        return reason
    return f"{movement_label(mv)} — {amount}"


def enrich_tx(tx: Dict[str, Any]) -> Dict[str, Any]:
    """Ajoute label + description à une transaction (non destructif)."""
    if not tx.get("label"):
        tx["label"] = tx_label(tx)
    if not tx.get("description"):
        tx["description"] = tx_description(tx)
    return tx


def enrich_movement(mv: Dict[str, Any]) -> Dict[str, Any]:
    """Ajoute label + description à un mouvement de caisse (non destructif)."""
    if not mv.get("label"):
        mv["label"] = movement_label(mv)
    if not mv.get("description"):
        mv["description"] = movement_description(mv)
    return mv
