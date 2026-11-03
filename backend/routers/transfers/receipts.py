"""PDF receipt generation endpoint — design professionnel aligné sur l'app."""
import io
import logging
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, Query, Header
from fastapi.responses import StreamingResponse

from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor

from core.db import db
from core.deps import get_user_from_token

from . import router

logger = logging.getLogger("sendbid.transfers.receipts")

NAVY = HexColor("#022A6B")
NAVY_DARK = HexColor("#021B45")
GREEN = HexColor("#04D46F")
AMBER = HexColor("#F59E0B")
RED = HexColor("#EF4444")
GREY = HexColor("#6B7280")
LIGHT = HexColor("#F3F4F6")
BORDER = HexColor("#E5E7EB")
TEXT = HexColor("#111827")

_STATUS = {
    "COMPLETED": (GREEN, "TERMINÉ"),
    "PROCESSING": (HexColor("#8B5CF6"), "EN COURS"),
    "AGENT_ASSIGNED": (HexColor("#8B5CF6"), "EN COURS"),
    "BIDDING": (HexColor("#3B82F6"), "ENCHÈRE"),
    "EXPIRED": (AMBER, "EXPIRÉ"),
    "ABSORBED": (GREEN, "PRIS EN CHARGE"),
    "FAILED": (RED, "ÉCHEC"),
    "CANCELLED_USER": (GREY, "ANNULÉ"),
}
_MODE = {"cash": "Remise en espèces", "bank": "Virement bancaire", "momo": "Portefeuille mobile"}


def _fmt_dt(iso: Optional[str]) -> str:
    """Date/heure lisible en heure locale du serveur."""
    if not iso:
        return "—"
    try:
        s = iso.replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        return dt.astimezone().strftime("%d/%m/%Y à %H:%M")
    except Exception:
        return iso[:16].replace("T", " ")


def _amt(v, ccy: str) -> str:
    try:
        return f"{float(v):,.2f} {ccy}".replace(",", " ")
    except Exception:
        return f"{v} {ccy}"


@router.get("/{transfer_id}/receipt-pdf")
async def receipt_pdf(transfer_id: str, token: Optional[str] = Query(None), authorization: Optional[str] = Header(None)):
    auth_user = None
    if authorization and authorization.lower().startswith("bearer "):
        auth_user = await get_user_from_token(authorization.split(" ", 1)[1].strip())
    if not auth_user and token:
        auth_user = await get_user_from_token(token)
    if not auth_user:
        raise HTTPException(status_code=401, detail="Non authentifié")
    t = await db.transfers.find_one({"id": transfer_id, "user_id": auth_user["id"]}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Transfert introuvable")

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    ref = (t.get("reference") or t.get("id") or "")[-8:].upper()
    send_ccy = t.get("send_currency") or t.get("source_currency") or "EUR"
    recv_ccy = t.get("destination_currency") or "EUR"
    status_color, status_label = _STATUS.get(str(t.get("status", "")).upper(), (GREY, "EN ATTENTE"))

    # ── En-tête navy ──
    c.setFillColor(NAVY)
    c.rect(0, H - 34 * mm, W, 34 * mm, fill=1, stroke=0)
    c.setFillColor(GREEN)
    c.circle(22 * mm, H - 17 * mm, 5 * mm, fill=1, stroke=0)
    c.setFillColor(NAVY)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(22 * mm, H - 18 * mm, "S")
    c.setFillColorRGB(1, 1, 1)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(31 * mm, H - 18 * mm, "SENDBID")
    c.setFont("Helvetica", 9)
    c.setFillColor(HexColor("#BFD3EE"))
    c.drawString(31 * mm, H - 24 * mm, "Transfert international sécurisé")
    c.setFont("Helvetica-Bold", 11)
    c.drawRightString(W - 20 * mm, H - 18 * mm, "REÇU DE TRANSFERT")
    c.setFont("Helvetica", 8.5)
    c.drawRightString(W - 20 * mm, H - 24 * mm, f"Réf. {ref}")

    y = H - 48 * mm

    # ── Badge statut ──
    c.setFillColor(status_color)
    c.roundRect(20 * mm, y - 2 * mm, 46 * mm, 9 * mm, 2 * mm, fill=1, stroke=0)
    c.setFillColorRGB(1, 1, 1)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(43 * mm, y + 1 * mm, status_label)
    y -= 14 * mm

    # ── Montant principal ──
    c.setFillColor(LIGHT)
    c.roundRect(20 * mm, y - 18 * mm, W - 40 * mm, 18 * mm, 3 * mm, fill=1, stroke=0)
    c.setFillColor(GREY)
    c.setFont("Helvetica", 8.5)
    c.drawString(26 * mm, y - 7 * mm, "MONTANT REÇU PAR LE BÉNÉFICIAIRE")
    c.setFillColor(TEXT)
    c.setFont("Helvetica-Bold", 16)
    c.drawString(26 * mm, y - 15 * mm, _amt(t.get("receive_amount"), recv_ccy))
    if t.get("fee_amount") is not None:
        c.setFont("Helvetica", 8.5)
        c.setFillColor(GREY)
        c.drawRightString(W - 26 * mm, y - 15 * mm, f"Frais : {_amt(t.get('fee_amount'), send_ccy)}")
    y -= 28 * mm

    # ── Tableau des détails ──
    ben = t.get("beneficiary") or {}
    agent = t.get("agent_snapshot") or {}
    rows = [
        ("Bénéficiaire", ben.get("full_name") or "—"),
        ("Pays de destination", t.get("destination_country") or "—"),
        ("Mode de remise", _MODE.get(t.get("delivery_mode"), (t.get("delivery_mode") or "—").upper())),
        ("Montant envoyé", _amt(t.get("send_amount"), send_ccy)),
        ("Frais client", _amt(t.get("fee_amount"), send_ccy)),
        ("Total débité", _amt(t.get("total_amount") or (float(t.get("send_amount") or 0) + float(t.get("fee_amount") or 0)), send_ccy)),
        ("Montant reçu", _amt(t.get("receive_amount"), recv_ccy)),
        ("Taux appliqué", t.get("rate_label") or t.get("fx_rate_label") or "—"),
        ("Agent PAYBID", agent.get("full_name") or agent.get("profile_id") or "—"),
        ("Date de création", _fmt_dt(t.get("created_at"))),
        ("Date de remise", _fmt_dt(t.get("completed_at") or t.get("processing_at"))),
    ]
    c.setFont("Helvetica", 9.5)
    for i, (k, v) in enumerate(rows):
        if i % 2 == 0:
            c.setFillColor(LIGHT)
            c.rect(20 * mm, y - 2 * mm, W - 40 * mm, 7 * mm, fill=1, stroke=0)
        c.setFillColor(GREY)
        c.setFont("Helvetica", 9)
        c.drawString(24 * mm, y + 1 * mm, k)
        c.setFillColor(TEXT)
        c.setFont("Helvetica-Bold", 9.5)
        c.drawRightString(W - 24 * mm, y + 1 * mm, str(v)[:70])
        y -= 7 * mm
    y -= 6 * mm

    # ── Bloc code de retrait (seulement si actif) ──
    if t.get("status") not in ("EXPIRED", "FAILED", "CANCELLED_USER") and t.get("withdrawal_code"):
        c.setFillColor(HexColor("#DCFCE7"))
        c.setStrokeColor(GREEN)
        c.setLineWidth(1)
        c.roundRect(20 * mm, y - 20 * mm, W - 40 * mm, 20 * mm, 3 * mm, fill=1, stroke=1)
        c.setFillColor(GREEN)
        c.setFont("Helvetica-Bold", 8.5)
        c.drawCentredString(W / 2, y - 7 * mm, "CODE DE RETRAIT — À USAGE UNIQUE")
        c.setFillColor(TEXT)
        c.setFont("Helvetica-Bold", 18)
        c.drawCentredString(W / 2, y - 16 * mm, str(t["withdrawal_code"]))
        y -= 30 * mm

    # ── Sécurité / pied de page ──
    c.setStrokeColor(BORDER)
    c.setLineWidth(0.5)
    c.line(20 * mm, 30 * mm, W - 20 * mm, 30 * mm)
    c.setFillColor(GREY)
    c.setFont("Helvetica", 7.5)
    c.drawCentredString(W / 2, 24 * mm, f"Document généré le {_fmt_dt(None) or datetime.now().strftime('%d/%m/%Y à %H:%M')} — Référence {ref}")
    c.drawCentredString(W / 2, 19 * mm, "Reçu signé HMAC-SHA256 — SENDBID · Transfert international sécurisé")
    c.drawCentredString(W / 2, 14 * mm, "Conservez ce document comme preuve de transaction.")

    c.showPage()
    c.save()
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f'attachment; filename="recu-sendbid-{ref.lower()}.pdf"'})
