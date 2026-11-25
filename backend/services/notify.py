"""Notification service: real SMS (Twilio) + Email (SendGrid) with French templates.

In development mode, codes are also logged to console for easier testing.
Test domains/numbers (e.g. client@sendbid.app, +33000000000) are SKIPPED to avoid
sending real messages during automated testing.
"""
import os
import logging
import asyncio
from typing import Optional
from html import escape, unescape
from urllib.parse import urlsplit

from twilio.rest import Client as TwilioClient
from twilio.base.exceptions import TwilioRestException
from sendgrid import SendGridAPIClient
from sendgrid.helpers.mail import Mail, Email, To, Content

from core.config import IS_PROD, _is_local_host

logger = logging.getLogger("sendbid.notify")

# --- Config ---
TWILIO_SID = os.getenv("TWILIO_ACCOUNT_SID")
TWILIO_TOKEN = os.getenv("TWILIO_AUTH_TOKEN")
TWILIO_FROM = os.getenv("TWILIO_FROM_NUMBER") or os.getenv("TWILIO_FROM_PHONE")
SENDGRID_KEY = os.getenv("SENDGRID_API_KEY")
SENDGRID_FROM = os.getenv("SENDGRID_FROM_EMAIL", "noreply@sendbid.app")
SENDGRID_FROM_NAME = os.getenv("SENDGRID_FROM_NAME", "SENDBID")

# SMTP fallback (Gmail or any SMTP relay) — used when SendGrid is not configured
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
SMTP_FROM = os.getenv("SMTP_FROM") or SMTP_USER
SMTP_FROM_NAME = os.getenv("SMTP_FROM_NAME", "SENDBID")
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes")

_smtp_configured = bool(SMTP_HOST and SMTP_USER and SMTP_PASSWORD)

_twilio = TwilioClient(TWILIO_SID, TWILIO_TOKEN) if TWILIO_SID and TWILIO_TOKEN else None
_sg = SendGridAPIClient(SENDGRID_KEY) if SENDGRID_KEY else None

# --- Test guards: do NOT spam real services during dev/testing ---
TEST_EMAIL_DOMAINS = {"sendbid.app", "example.com", "test.com"}
TEST_PHONE_PREFIXES = ("+33000", "+1555")  # Twilio test/magic numbers

def _is_test_email(addr: str) -> bool:
    if not addr:
        return True
    domain = addr.split("@")[-1].lower() if "@" in addr else ""
    return domain in TEST_EMAIL_DOMAINS

def _is_test_phone(num: str) -> bool:
    return not num or any(num.startswith(p) for p in TEST_PHONE_PREFIXES)


# ---------------- SMS ----------------
async def send_sms(to: str, body: str) -> bool:
    """Send SMS via Twilio. Returns True on success / skip, False on error."""
    if _is_test_phone(to):
        logger.info(f"[notify] SMS SKIPPED (test number) to={to}: {body[:60]}")
        # En prod un skip n'est PAS un succès : l'appelant doit savoir que rien n'est parti
        return not IS_PROD
    if not _twilio or not TWILIO_FROM:
        logger.warning("[notify] Twilio not configured — SMS not sent")
        return False
    try:
        # Twilio SDK is sync; run in thread pool
        msg = await asyncio.to_thread(
            lambda: _twilio.messages.create(to=to, from_=TWILIO_FROM, body=body)
        )
        logger.info(f"[notify] SMS sent to={to} sid={msg.sid}")
        return True
    except TwilioRestException as e:
        logger.error(f"[notify] Twilio error to={to}: code={e.code} msg={e.msg}")
        return False
    except Exception as e:
        logger.error(f"[notify] SMS failed to={to}: {e}")
        return False


# ---------------- Email ----------------
async def send_email(to: str, subject: str, html: str, plain: Optional[str] = None) -> bool:
    """Send email via MailHub > SendGrid > SMTP. True on success / skip, False on error."""
    if _is_test_email(to):
        logger.info(f"[notify] EMAIL SKIPPED (test domain) to={to}: {subject}")
        # En prod un skip n'est PAS un succès : l'appelant doit savoir que rien n'est parti
        return not IS_PROD
    from services.mailhub import mh_enabled, mh_send_email
    if mh_enabled():
        return await mh_send_email(to, subject, html, plain or _strip_html(html))
    if _sg:
        try:
            message = Mail(
                from_email=Email(SENDGRID_FROM, "PAYBID" if subject.startswith("PAYBID —") else SENDGRID_FROM_NAME),
                to_emails=To(to),
                subject=subject,
                plain_text_content=Content("text/plain", plain or _strip_html(html)),
                html_content=Content("text/html", html),
            )
            resp = await asyncio.wait_for(asyncio.to_thread(lambda: _sg.send(message)), timeout=20)
            logger.info(f"[notify] Email sent to={to} status={resp.status_code}")
            return resp.status_code in (200, 201, 202)
        except Exception as e:
            logger.error(f"[notify] SendGrid failed to={to}: {e}")
            return False
    if not _smtp_configured:
        logger.warning("[notify] No email provider configured — email not sent")
        return False
    try:
        await asyncio.to_thread(_smtp_send, to, subject, html, plain or _strip_html(html))
        logger.info(f"[notify] Email sent via SMTP to={to}")
        return True
    except Exception as e:
        logger.error(f"[notify] SMTP email failed to={to}: {e}")
        return False


def _smtp_send(to: str, subject: str, html: str, plain: str) -> None:
    import smtplib
    from email.mime.multipart import MIMEMultipart
    from email.mime.text import MIMEText
    from email.utils import formataddr

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = formataddr(("PAYBID" if subject.startswith("PAYBID —") else SMTP_FROM_NAME, SMTP_FROM))
    msg["To"] = to
    msg.attach(MIMEText(plain, "plain", "utf-8"))
    msg.attach(MIMEText(html, "html", "utf-8"))
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as server:
        if SMTP_USE_TLS:
            server.starttls()
        server.login(SMTP_USER, SMTP_PASSWORD)
        server.sendmail(SMTP_FROM, [to], msg.as_string())


def _strip_html(s: str) -> str:
    import re
    s = re.sub(r"<(head|style)\b[^>]*>.*?</\1>", "", s, flags=re.S | re.I)
    s = re.sub(r"<br\s*/?>|</(?:p|div|tr)>", "\n", s, flags=re.I)
    return unescape(re.sub(r"<[^>]+>", "", s)).strip()


async def _email_brand(email: str) -> str:
    from core.db import db
    user = await db.users.find_one({"email": email.strip().lower()}, {"role": 1})
    return "PAYBID" if user and user.get("role") in {"agent", "super_agent", "partner", "guichet", "agency_manager", "controller", "agent_admin", "agent_controller"} else "SENDBID"


# ---------------- High-level templates ----------------
async def notify_signup_otp(email: str, phone: str, email_code: str, phone_code: str, full_name: str = "") -> dict:
    """Send signup verification OTPs via both email + SMS (parallel).
    Returns {'email': bool, 'sms': bool} indicating delivery results.
    """
    brand = await _email_brand(email)
    email_html = _render_otp_email(email_code, full_name).replace("SENDBID", brand)
    sms_body = f"SENDBID — Votre code de vérification : {phone_code}\nValide 3 minutes. Ne le partagez jamais."

    if not IS_PROD:
        logger.info(f"[OTP] DEV email={email_code} phone={phone_code}")

    email_ok, sms_ok = await asyncio.gather(
        send_email(email, f"{brand} — Vérifiez votre email", email_html),
        send_sms(phone, sms_body),
        return_exceptions=False,
    )
    return {"email": bool(email_ok), "sms": bool(sms_ok)}


async def notify_password_reset(email: str, reset_url: str, full_name: str = "") -> bool:
    brand = await _email_brand(email)
    html = _render_reset_email(reset_url, full_name).replace("SENDBID", brand)
    return await send_email(email, f"{brand} — Réinitialisation de votre mot de passe", html)


async def notify_verification_reminder(email: str, full_name: str = "") -> bool:
    """Rappel périodique envoyé tant que le compte n'est pas vérifié (email+téléphone)."""
    brand = await _email_brand(email)
    html = _render_verification_reminder_email(full_name).replace("SENDBID", brand)
    return await send_email(email, f"{brand} — Finalisez la vérification de votre compte", html)


async def notify_transfer_created(email: str, phone: str, withdrawal_code: str, amount: float, currency: str, beneficiary: str) -> dict:
    sms = f"SENDBID — Transfert créé. Code retrait : {withdrawal_code} ({amount:.0f} {currency} pour {beneficiary}). À usage unique."
    html = _render_transfer_email(withdrawal_code, amount, currency, beneficiary)
    e_ok, s_ok = await asyncio.gather(
        send_email(email, "SENDBID — Votre transfert est confirmé", html),
        send_sms(phone, sms),
        return_exceptions=False,
    )
    return {"email": bool(e_ok), "sms": bool(s_ok)}


# ---------------- Templates ----------------
def _otp_layout(title: str, intro: str, code: str, footer: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:#f8fafc;">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">
        <tr><td style="background-color:#0F4C81;background-image:linear-gradient(135deg,#0F4C81,#10B981);padding:32px;text-align:center;color:#fff;">
          <div style="font-size:28px;font-weight:800;letter-spacing:2px;">SENDBID</div>
          <div style="font-size:14px;opacity:0.9;margin-top:4px;">{title}</div>
        </td></tr>
        <tr><td style="padding:32px 24px;color:#0F172A;">
          <p style="margin:0 0 16px 0;font-size:16px;">{intro}</p>
          <div style="background:#E6EFF7;border-radius:12px;padding:24px;text-align:center;margin:24px 0;">
            <div style="font-size:13px;color:#64748B;letter-spacing:1px;">CODE</div>
            <div style="font-size:36px;font-weight:800;color:#0F4C81;letter-spacing:8px;margin-top:8px;">{escape(code)}</div>
          </div>
          <p style="margin:0;font-size:13px;color:#64748B;">{footer}</p>
        </td></tr>
        <tr><td style="padding:16px 24px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;color:#475569;text-align:center;">
          SENDBID — Transferts internationaux sécurisés.<br>
          Cet email est confidentiel. Si vous ne l'avez pas demandé, ignorez-le.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>"""


def _render_otp_email(code: str, name: str) -> str:
    intro = f"Bonjour{(' ' + escape(name)) if name else ''},<br>Voici votre code de vérification SENDBID :"
    footer = "Code valide 3 minutes. Ne le communiquez à personne, même à un agent SENDBID."
    return _otp_layout("Vérification d'email", intro, code, footer)


def _render_reset_email(url: str, name: str) -> str:
    parts = urlsplit(url)
    scheme_ok = parts.scheme in {"https", "sendbid", "paybid"} or (
        parts.scheme == "http" and _is_local_host(parts.hostname or "")
    )
    if not scheme_ok:
        raise ValueError("Lien de réinitialisation invalide")
    url = escape(url, quote=True)
    name = escape(name)
    return f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:#f8fafc;">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">
        <tr><td style="background-color:#0F4C81;background-image:linear-gradient(135deg,#0F4C81,#10B981);padding:32px;text-align:center;color:#fff;">
          <div style="font-size:28px;font-weight:800;letter-spacing:2px;">SENDBID</div>
          <div style="font-size:14px;opacity:0.9;margin-top:4px;">Réinitialisation du mot de passe</div>
        </td></tr>
        <tr><td style="padding:32px 24px;color:#0F172A;">
          <p style="margin:0 0 16px 0;font-size:16px;">Bonjour{(' ' + name) if name else ''},</p>
          <p style="margin:0 0 16px 0;">Vous avez demandé à réinitialiser votre mot de passe. Cliquez sur le bouton ci-dessous :</p>
          <p style="text-align:center;margin:32px 0;">
            <a href="{url}" style="background:#10B981;color:#fff;padding:14px 28px;border-radius:12px;text-decoration:none;font-weight:bold;display:inline-block;">Réinitialiser mon mot de passe</a>
          </p>
          <p style="font-size:13px;color:#64748B;">Lien valide 10 minutes. Si vous n'avez pas fait cette demande, ignorez cet email.</p>
          <p style="font-size:11px;color:#475569;word-break:break-all;">URL : {url}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>"""


def _render_transfer_email(code: str, amount: float, currency: str, beneficiary: str) -> str:
    intro = f"Votre transfert vers <b>{escape(beneficiary)}</b> ({amount:.2f} {escape(currency)}) est confirmé.<br>Code de retrait à transmettre :"
    footer = "Code à usage unique. À fournir au bénéficiaire avec une pièce d'identité chez l'agent."
    return _otp_layout("Transfert confirmé", intro, code, footer)


def _render_verification_reminder_email(name: str) -> str:
    name = escape(name)
    return f"""<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;background:#f8fafc;">
  <table width="100%" cellpadding="0" cellspacing="0">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">
        <tr><td style="background-color:#0F4C81;background-image:linear-gradient(135deg,#0F4C81,#10B981);padding:32px;text-align:center;color:#fff;">
          <div style="font-size:28px;font-weight:800;letter-spacing:2px;">SENDBID</div>
          <div style="font-size:14px;opacity:0.9;margin-top:4px;">Vérification de votre compte</div>
        </td></tr>
        <tr><td style="padding:32px 24px;color:#0F172A;">
          <p style="margin:0 0 16px 0;font-size:16px;">Bonjour{(' ' + name) if name else ''},</p>
          <p style="margin:0 0 16px 0;">Votre compte n'est pas encore entièrement vérifié. Pour sécuriser votre compte et débloquer les transferts et autres opérations, veuillez vérifier votre <b>adresse email</b> et votre <b>numéro de téléphone</b> depuis l'application.</p>
          <p style="margin:0;font-size:13px;color:#64748B;">Ouvrez l'app SENDBID → la fenêtre de vérification vous guidera en quelques secondes.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>"""
