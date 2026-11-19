"""Libellés métier — descriptions localisées des opérations.

Objectif : toute opération visible dans l'historique client/agent/admin
porte un `label` (titre court) et une `description` (phrase métier claire),
dans la langue du compte qui la consulte (user.language, défaut "fr").

Appliqué à la LECTURE (enrichissement à la volée) → zéro migration de
données, zéro régression sur les documents existants.
"""
from typing import Any, Dict, Optional

LANGS = ("fr", "en", "es", "ar", "de", "it", "pt")
DEFAULT_LANG = "fr"


def _norm_lang(lang: Optional[str]) -> str:
    l = (lang or DEFAULT_LANG).split("-")[0].strip().lower()
    return l if l in LANGS else DEFAULT_LANG


# ────────────────────────────────────────────────────────────────────
# Titres des transactions wallet (collection wallet_tx)
# ────────────────────────────────────────────────────────────────────
_TITLES: Dict[str, Dict[str, str]] = {
    "fr": {
        "recharge": "Recharge par carte",
        "recharge_card": "Recharge par carte",
        "recharge_paypal": "Recharge PayPal",
        "recharge_cinetpay": "Recharge Mobile Money",
        "recharge_momo": "Recharge Mobile Money",
        "recharge_qr": "Recharge QR",
        "p2p_out": "Virement envoyé",
        "p2p_in": "Virement reçu",
        "p2p": "Virement entre comptes",
        "withdraw": "Retrait de fonds",
        "withdraw_bank": "Retrait bancaire",
        "withdraw_momo": "Retrait Mobile Money",
        "withdraw_paypal": "Retrait PayPal",
        "withdraw_cash_agent": "Retrait espèces chez agent",
        "recharge_cash_agent": "Dépôt espèces chez agent",
        "cashin_agent": "Dépôt espèces chez agent",
        "agent_cash_withdraw": "Retrait espèces client",
        "agent_cash_recharge": "Dépôt espèces client",
        "agent_earnings": "Gain agent",
        "transfer": "Transfert international",
        "transfer_debit": "Transfert international",
        "transfer_escrow": "Transfert international (séquestre)",
        "escrow_debit": "Transfert international (séquestre)",
        "escrow_release": "Libération de séquestre",
        "refund": "Remboursement de transfert",
        "agency_cashin": "Dépôt en agence",
        "agency_cashout": "Retrait en agence",
        "convert_out": "Conversion de devise",
        "convert_in": "Conversion de devise",
        "admin_adjustment": "Ajustement administrateur",
        "admin_credit": "Crédit administrateur",
        "admin_debit": "Débit administrateur",
        "fee": "Frais de service",
        "commission": "Commission",
        "bonus": "Bonus",
        "referral_bonus": "Bonus de parrainage",
        "loyalty_reward": "Récompense fidélité",
    },
    "en": {
        "recharge": "Card top-up",
        "recharge_card": "Card top-up",
        "recharge_paypal": "PayPal top-up",
        "recharge_cinetpay": "Mobile Money top-up",
        "recharge_momo": "Mobile Money top-up",
        "recharge_qr": "QR top-up",
        "p2p_out": "Transfer sent",
        "p2p_in": "Transfer received",
        "p2p": "Account transfer",
        "withdraw": "Funds withdrawal",
        "withdraw_bank": "Bank withdrawal",
        "withdraw_momo": "Mobile Money withdrawal",
        "withdraw_paypal": "PayPal withdrawal",
        "withdraw_cash_agent": "Cash withdrawal at agent",
        "recharge_cash_agent": "Cash deposit at agent",
        "cashin_agent": "Cash deposit at agent",
        "agent_cash_withdraw": "Client cash withdrawal",
        "agent_cash_recharge": "Client cash deposit",
        "agent_earnings": "Agent earnings",
        "transfer": "International transfer",
        "transfer_debit": "International transfer",
        "transfer_escrow": "International transfer (escrow)",
        "escrow_debit": "International transfer (escrow)",
        "escrow_release": "Escrow release",
        "refund": "Transfer refund",
        "agency_cashin": "Agency deposit",
        "agency_cashout": "Agency withdrawal",
        "convert_out": "Currency conversion",
        "convert_in": "Currency conversion",
        "admin_adjustment": "Administrator adjustment",
        "admin_credit": "Administrator credit",
        "admin_debit": "Administrator debit",
        "fee": "Service fee",
        "commission": "Commission",
        "bonus": "Bonus",
        "referral_bonus": "Referral bonus",
        "loyalty_reward": "Loyalty reward",
    },
    "es": {
        "recharge": "Recarga con tarjeta", "recharge_card": "Recarga con tarjeta",
        "recharge_paypal": "Recarga PayPal", "recharge_cinetpay": "Recarga Mobile Money",
        "recharge_momo": "Recarga Mobile Money", "recharge_qr": "Recarga QR",
        "p2p_out": "Transferencia enviada", "p2p_in": "Transferencia recibida",
        "p2p": "Transferencia entre cuentas", "withdraw": "Retiro de fondos",
        "withdraw_bank": "Retiro bancario", "withdraw_momo": "Retiro Mobile Money",
        "withdraw_paypal": "Retiro PayPal", "withdraw_cash_agent": "Retiro en efectivo en agente",
        "recharge_cash_agent": "Depósito en efectivo en agente", "cashin_agent": "Depósito en efectivo en agente",
        "agent_cash_withdraw": "Retiro en efectivo de cliente", "agent_cash_recharge": "Depósito en efectivo de cliente",
        "agent_earnings": "Ganancia de agente", "transfer": "Transferencia internacional",
        "transfer_debit": "Transferencia internacional", "transfer_escrow": "Transferencia internacional (depósito)",
        "escrow_debit": "Transferencia internacional (depósito)", "escrow_release": "Liberación de depósito",
        "refund": "Reembolso de transferencia", "agency_cashin": "Depósito en agencia",
        "agency_cashout": "Retiro en agencia", "convert_out": "Conversión de divisa",
        "convert_in": "Conversión de divisa", "admin_adjustment": "Ajuste de administrador",
        "admin_credit": "Crédito de administrador", "admin_debit": "Débito de administrador",
        "fee": "Cargo de servicio", "commission": "Comisión", "bonus": "Bono",
        "referral_bonus": "Bono de referido", "loyalty_reward": "Recompensa de fidelidad",
    },
    "ar": {
        "recharge": "شحن بالبطاقة", "recharge_card": "شحن بالبطاقة",
        "recharge_paypal": "شحن PayPal", "recharge_cinetpay": "شحن Mobile Money",
        "recharge_momo": "شحن Mobile Money", "recharge_qr": "شحن QR",
        "p2p_out": "تحويل مُرسل", "p2p_in": "تحويل مستلم",
        "p2p": "تحويل بين الحسابات", "withdraw": "سحب أموال",
        "withdraw_bank": "سحب بنكي", "withdraw_momo": "سحب Mobile Money",
        "withdraw_paypal": "سحب PayPal", "withdraw_cash_agent": "سحب نقدي لدى وكيل",
        "recharge_cash_agent": "إيداع نقدي لدى وكيل", "cashin_agent": "إيداع نقدي لدى وكيل",
        "agent_cash_withdraw": "سحب نقدي للعميل", "agent_cash_recharge": "إيداع نقدي للعميل",
        "agent_earnings": "أرباح الوكيل", "transfer": "تحويل دولي",
        "transfer_debit": "تحويل دولي", "transfer_escrow": "تحويل دولي (ضمان)",
        "escrow_debit": "تحويل دولي (ضمان)", "escrow_release": "تحرير الضمان",
        "refund": "استرداد التحويل", "agency_cashin": "إيداع في الوكالة",
        "agency_cashout": "سحب في الوكالة", "convert_out": "تحويل عملة",
        "convert_in": "تحويل عملة", "admin_adjustment": "تعديل إداري",
        "admin_credit": "رصيد إداري", "admin_debit": "خصم إداري",
        "fee": "رسوم خدمة", "commission": "عمولة", "bonus": "مكافأة",
        "referral_bonus": "مكافأة إحالة", "loyalty_reward": "مكافأة ولاء",
    },
    "de": {
        "recharge": "Kartenaufladung", "recharge_card": "Kartenaufladung",
        "recharge_paypal": "PayPal-Aufladung", "recharge_cinetpay": "Mobile-Money-Aufladung",
        "recharge_momo": "Mobile-Money-Aufladung", "recharge_qr": "QR-Aufladung",
        "p2p_out": "Überweisung gesendet", "p2p_in": "Überweisung empfangen",
        "p2p": "Kontoüberweisung", "withdraw": "Geldabhebung",
        "withdraw_bank": "Bankabhebung", "withdraw_momo": "Mobile-Money-Abhebung",
        "withdraw_paypal": "PayPal-Abhebung", "withdraw_cash_agent": "Barabhebung beim Agenten",
        "recharge_cash_agent": "Bareinzahlung beim Agenten", "cashin_agent": "Bareinzahlung beim Agenten",
        "agent_cash_withdraw": "Kunden-Barabhebung", "agent_cash_recharge": "Kunden-Bareinzahlung",
        "agent_earnings": "Agentenverdienst", "transfer": "Internationale Überweisung",
        "transfer_debit": "Internationale Überweisung", "transfer_escrow": "Internationale Überweisung (Treuhand)",
        "escrow_debit": "Internationale Überweisung (Treuhand)", "escrow_release": "Treuhand-Freigabe",
        "refund": "Überweisungserstattung", "agency_cashin": "Agentureinzahlung",
        "agency_cashout": "Agenturabhebung", "convert_out": "Währungsumrechnung",
        "convert_in": "Währungsumrechnung", "admin_adjustment": "Administrator-Anpassung",
        "admin_credit": "Administrator-Gutschrift", "admin_debit": "Administrator-Belastung",
        "fee": "Servicegebühr", "commission": "Provision", "bonus": "Bonus",
        "referral_bonus": "Empfehlungsbonus", "loyalty_reward": "Treueprämie",
    },
    "it": {
        "recharge": "Ricarica con carta", "recharge_card": "Ricarica con carta",
        "recharge_paypal": "Ricarica PayPal", "recharge_cinetpay": "Ricarica Mobile Money",
        "recharge_momo": "Ricarica Mobile Money", "recharge_qr": "Ricarica QR",
        "p2p_out": "Bonifico inviato", "p2p_in": "Bonifico ricevuto",
        "p2p": "Bonifico tra conti", "withdraw": "Prelievo di fondi",
        "withdraw_bank": "Prelievo bancario", "withdraw_momo": "Prelievo Mobile Money",
        "withdraw_paypal": "Prelievo PayPal", "withdraw_cash_agent": "Prelievo contanti presso agente",
        "recharge_cash_agent": "Deposito contanti presso agente", "cashin_agent": "Deposito contanti presso agente",
        "agent_cash_withdraw": "Prelievo contanti cliente", "agent_cash_recharge": "Deposito contanti cliente",
        "agent_earnings": "Guadagno agente", "transfer": "Trasferimento internazionale",
        "transfer_debit": "Trasferimento internazionale", "transfer_escrow": "Trasferimento internazionale (deposito)",
        "escrow_debit": "Trasferimento internazionale (deposito)", "escrow_release": "Rilascio deposito",
        "refund": "Rimborso trasferimento", "agency_cashin": "Deposito in agenzia",
        "agency_cashout": "Prelievo in agenzia", "convert_out": "Conversione di valuta",
        "convert_in": "Conversione di valuta", "admin_adjustment": "Rettifica amministratore",
        "admin_credit": "Credito amministratore", "admin_debit": "Addebito amministratore",
        "fee": "Commissione di servizio", "commission": "Commissione", "bonus": "Bonus",
        "referral_bonus": "Bonus presentazione", "loyalty_reward": "Premio fedeltà",
    },
    "pt": {
        "recharge": "Recarga com cartão", "recharge_card": "Recarga com cartão",
        "recharge_paypal": "Recarga PayPal", "recharge_cinetpay": "Recarga Mobile Money",
        "recharge_momo": "Recarga Mobile Money", "recharge_qr": "Recarga QR",
        "p2p_out": "Transferência enviada", "p2p_in": "Transferência recebida",
        "p2p": "Transferência entre contas", "withdraw": "Levantamento de fundos",
        "withdraw_bank": "Levantamento bancário", "withdraw_momo": "Levantamento Mobile Money",
        "withdraw_paypal": "Levantamento PayPal", "withdraw_cash_agent": "Levantamento em numerário no agente",
        "recharge_cash_agent": "Depósito em numerário no agente", "cashin_agent": "Depósito em numerário no agente",
        "agent_cash_withdraw": "Levantamento em numerário do cliente", "agent_cash_recharge": "Depósito em numerário do cliente",
        "agent_earnings": "Ganho de agente", "transfer": "Transferência internacional",
        "transfer_debit": "Transferência internacional", "transfer_escrow": "Transferência internacional (caução)",
        "escrow_debit": "Transferência internacional (caução)", "escrow_release": "Libertação de caução",
        "refund": "Reembolso de transferência", "agency_cashin": "Depósito na agência",
        "agency_cashout": "Levantamento na agência", "convert_out": "Conversão de divisa",
        "convert_in": "Conversão de divisa", "admin_adjustment": "Ajuste de administrador",
        "admin_credit": "Crédito de administrador", "admin_debit": "Débito de administrador",
        "fee": "Taxa de serviço", "commission": "Comissão", "bonus": "Bónus",
        "referral_bonus": "Bónus de indicação", "loyalty_reward": "Prémio de fidelidade",
    },
}

WALLET_LABELS = _TITLES["fr"]  # rétrocompat : imports existants

# ────────────────────────────────────────────────────────────────────
# Titres des mouvements de caisse agent (agent_float_movements)
# ────────────────────────────────────────────────────────────────────
_MOV_TITLES: Dict[str, Dict[str, str]] = {
    "fr": {
        "declare": "Déclaration d'espèces", "payout": "Remise au bénéficiaire",
        "cashin": "Encaissement client", "agency_cashin": "Encaissement client",
        "agency_cashout": "Décaissement client", "settlement": "Règlement au siège",
        "adjustment": "Ajustement de caisse", "transfer_payout": "Remise de transfert",
        "replenishment": "Réapprovisionnement", "loan": "Avance plateforme",
        "float_deposit": "Versement de caisse", "wallet_withdraw": "Remise espèces (retrait wallet)",
        "wallet_recharge": "Encaissement espèces (recharge wallet)",
    },
    "en": {
        "declare": "Cash declaration", "payout": "Payout to beneficiary",
        "cashin": "Client collection", "agency_cashin": "Client collection",
        "agency_cashout": "Client disbursement", "settlement": "Head office settlement",
        "adjustment": "Cash adjustment", "transfer_payout": "Transfer payout",
        "replenishment": "Replenishment", "loan": "Platform advance",
        "float_deposit": "Cash deposit", "wallet_withdraw": "Cash payout (wallet withdrawal)",
        "wallet_recharge": "Cash collection (wallet top-up)",
    },
}
# Langues restantes : titres EN (lingua franca) si absents — mieux que du
# français pour un utilisateur es/ar/de/it/pt.
for _l in ("es", "ar", "de", "it", "pt"):
    _MOV_TITLES[_l] = _MOV_TITLES["en"]

MOVEMENT_LABELS = _MOV_TITLES["fr"]  # rétrocompat


def _fmt_amount(amount: Any, currency: Optional[str]) -> str:
    try:
        return f"{abs(float(amount)):,.2f} {currency or ''}".replace(",", " ").strip()
    except (TypeError, ValueError):
        return f"{amount} {currency or ''}".strip()


def tx_label(tx: Dict[str, Any], lang: str = DEFAULT_LANG) -> str:
    """Titre court pour une transaction wallet, dans la langue demandée."""
    t = (tx.get("type") or "").strip()
    titles = _TITLES.get(_norm_lang(lang), _TITLES[DEFAULT_LANG])
    return titles.get(t) or t.replace("_", " ").capitalize() or "Opération"


def tx_description(tx: Dict[str, Any], lang: str = DEFAULT_LANG) -> str:
    """Phrase métier claire décrivant la transaction pour l'utilisateur.

    Les modèles sont localisés ; pour les langues sans gabarit dédié on
    tombe sur l'anglais (lingua franca) plutôt que le français."""
    l = _norm_lang(lang)
    t = (tx.get("type") or "").strip()
    amount = _fmt_amount(tx.get("amount"), tx.get("currency"))
    counterparty = (tx.get("counterparty") or "").strip()
    note = (tx.get("note") or "").strip()
    en = l == "en" or l not in ("fr",)  # gabarits : fr + en ; autres → en

    if t == "p2p_out":
        if en:
            base = f"Transfer of {amount} sent to {counterparty or 'a user'}"
            cp = tx.get("counterpart_amount")
            if cp and tx.get("counterpart_currency") and tx.get("counterpart_currency") != tx.get("currency"):
                base += f" — they received {_fmt_amount(cp, tx.get('counterpart_currency'))}"
            return base
        base = f"Virement de {amount} envoyé à {counterparty or 'un utilisateur'}"
        cp = tx.get("counterpart_amount")
        if cp and tx.get("counterpart_currency") and tx.get("counterpart_currency") != tx.get("currency"):
            base += f" — il a reçu {_fmt_amount(cp, tx.get('counterpart_currency'))}"
        return base
    if t == "p2p_in":
        return (f"Transfer of {amount} received from {counterparty or 'a user'}" if en
                else f"Virement de {amount} reçu de {counterparty or 'un utilisateur'}")
    if t in ("admin_adjustment", "admin_credit", "admin_debit"):
        direction = ("credited" if float(tx.get("amount") or 0) >= 0 else "debited") if en \
            else ("crédité" if float(tx.get("amount") or 0) >= 0 else "débité")
        base = (f"Your account was {direction} {amount} by the SENDBID team" if en
                else f"Votre compte a été {direction} de {amount} par l'équipe SENDBID")
        return f"{base} — {'Reason' if en else 'Motif'} : {note}" if note else base
    if t == "agency_cashin":
        return (f"Deposit of {amount} made at an agency" + (f" — {note}" if note else "") if en
                else f"Dépôt de {amount} effectué en agence" + (f" — {note}" if note else ""))
    if t == "agency_cashout":
        return (f"Withdrawal of {amount} made at an agency" + (f" — {note}" if note else "") if en
                else f"Retrait de {amount} effectué en agence" + (f" — {note}" if note else ""))
    if t in ("transfer", "transfer_debit", "escrow_debit", "transfer_escrow"):
        return (f"Transfer of {amount} being processed" if en
                else f"Transfert de {amount} en cours de traitement")
    if t == "refund":
        return (f"Refund of {amount} to your wallet" if en
                else f"Remboursement de {amount} sur votre transfert")
    if t in ("recharge", "recharge_card", "recharge_paypal", "recharge_cinetpay", "recharge_momo", "recharge_qr", "recharge_cash_agent", "cashin_agent"):
        return (f"Top-up of {amount} to your wallet" if en
                else f"Recharge de {amount} sur votre portefeuille")
    if t in ("withdraw", "withdraw_bank"):
        return (f"Withdrawal of {amount} from your wallet" if en
                else f"Retrait de {amount} depuis votre portefeuille")
    if t in ("withdraw_momo", "withdraw_paypal"):
        return (f"Withdrawal of {amount} from your wallet" if en
                else f"Retrait de {amount} depuis votre portefeuille")
    if t == "withdraw_cash_agent":
        return (f"Cash withdrawal of {amount} handed by {counterparty or 'a PAYBID agent'}" if en
                else f"Retrait de {amount} en espèces remis par {counterparty or 'un agent PAYBID'}")
    if t == "recharge_cash_agent":
        return f"Cash deposit of {amount} collected by {counterparty or 'a PAYBID agent'}" if en \
            else f"Dépôt de {amount} en espèces encaissé par {counterparty or 'un agent PAYBID'}"
    if t in ("convert_out", "convert_in"):
        cp_amt = tx.get("counterpart_amount")
        cp_ccy = tx.get("counterpart_currency")
        if cp_amt and cp_ccy:
            if en:
                return (f"Conversion of {_fmt_amount(cp_amt, cp_ccy)} into {amount}" if t == "convert_in"
                        else f"Conversion of {amount} into {_fmt_amount(cp_amt, cp_ccy)}")
            return (f"Conversion de {_fmt_amount(cp_amt, cp_ccy)} en {amount}" if t == "convert_in"
                    else f"Conversion de {amount} en {_fmt_amount(cp_amt, cp_ccy)}")
        return ("Conversion of " + amount) if en else f"Conversion de {amount}"
    if note:
        return note
    label = tx_label(tx, lang)
    return f"{label} — {amount}"


def movement_label(mv: Dict[str, Any], lang: str = DEFAULT_LANG) -> str:
    """Titre court pour un mouvement de caisse agent."""
    t = (mv.get("type") or mv.get("movement_type") or "").strip()
    titles = _MOV_TITLES.get(_norm_lang(lang), _MOV_TITLES[DEFAULT_LANG])
    return titles.get(t) or t.replace("_", " ").capitalize() or "Mouvement"


def movement_description(mv: Dict[str, Any], lang: str = DEFAULT_LANG) -> str:
    """Phrase métier claire pour un mouvement de caisse agent."""
    l = _norm_lang(lang)
    en = l != "fr"
    t = (mv.get("type") or mv.get("movement_type") or "").strip()
    amount = _fmt_amount(mv.get("amount_signed", mv.get("amount")), mv.get("currency"))
    reason = (mv.get("reason") or mv.get("note") or "").strip()

    if t == "declare":
        return (f"Declaration of {amount} in cash" + (f" — {reason}" if reason else "") if en
                else f"Déclaration de {amount} en espèces" + (f" — {reason}" if reason else ""))
    if t == "payout":
        return (f"Payout of {amount} to the beneficiary" + (f" — {reason}" if reason else "") if en
                else f"Remise de {amount} au bénéficiaire" + (f" — {reason}" if reason else ""))
    if t in ("cashin", "agency_cashin"):
        return "Collection from a client" if en else "Encaissement auprès d'un client"
    if t == "agency_cashout":
        return "Disbursement to a client" if en else "Décaissement au profit d'un client"
    if t == "wallet_withdraw":
        return ("Cash handed to a client (wallet withdrawal)" if en
                else "Remise de {amount} en espèces à un client (retrait wallet)".format(amount=amount))
    if t == "wallet_recharge":
        return ("Cash collected from a client (wallet top-up)" if en
                else "Encaissement de {amount} en espèces d'un client (recharge wallet)".format(amount=amount))
    if t == "settlement":
        return (f"Settlement of {amount} to head office" + (f" — {reason}" if reason else "") if en
                else f"Versement de {amount} au siège" + (f" — {reason}" if reason else ""))
    if t == "adjustment":
        return (f"Cash adjustment of {amount}" if en else f"Ajustement de caisse de {amount}")
    if reason:
        return reason
    return f"{movement_label(mv, lang)} — {amount}"


def enrich_tx(tx: Dict[str, Any], lang: str = DEFAULT_LANG) -> Dict[str, Any]:
    """Ajoute label + description localisés (non destructif).

    Toujours régénérés à la lecture : même si un `label` historique a été
    stocké en français à l'écriture, l'utilisateur le lit dans SA langue."""
    tx["label"] = tx_label(tx, lang)
    tx["description"] = tx_description(tx, lang)
    return tx


def enrich_movement(mv: Dict[str, Any], lang: str = DEFAULT_LANG) -> Dict[str, Any]:
    """Ajoute label + description à un mouvement de caisse (non destructif)."""
    mv["label"] = movement_label(mv, lang)
    mv["description"] = movement_description(mv, lang)
    return mv
