"""Test fonctionnel end-to-end des demandes de paiement (wallet P2P).

Utilisateurs semés directement en DB (pas d'envoi OTP réel) :
  A crée une demande de 100 EUR → la partage à B → B consulte le récap →
  B paie avec son PIN → soldes + notifications + statut PAID + journal.
Lance : env312/Scripts/python.exe test_payreq.py  (backend :8001 requis)
"""
import asyncio
import os
import sys
import httpx
from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, os.path.dirname(__file__))
from core.db import db, iso, now_utc  # noqa: E402
from core.security import create_access_token, hash_password, gen_id  # noqa: E402

BASE = "http://127.0.0.1:8001/api"
PIN = "481516"
results = []


def ok(name, cond, extra=""):
    results.append((name, bool(cond)))
    print(("PASS" if cond else "FAIL"), name, extra)


async def seed_user(phone, email, name, pid):
    uid = gen_id()
    await db.users.update_one({"email": email}, {"$set": {
        "id": uid, "email": email, "phone": phone, "full_name": name,
        "profile_id": pid, "country": "FR",
        "email_verified": True, "phone_verified": True,
        "kyc_tier": 1, "kyc_status": "verified",
        "pin_hash": hash_password(PIN), "pin_attempts": 0,
        "password_hash": hash_password("Test1234!"),
        "created_at": iso(now_utc()),
    }}, upsert=True)
    await db.wallets.update_one({"user_id": uid}, {"$set": {
        "id": f"w-{uid}", "user_id": uid, "balance": 500.0, "currency": "EUR",
    }}, upsert=True)
    return uid, create_access_token(uid)


async def main():
    async with httpx.AsyncClient(timeout=30) as client:
        uid_a, tok_a = await seed_user("+15550001001", "req.a@test.sb", "Alice Requester", "SBAAA001")
        uid_b, tok_b = await seed_user("+15550001002", "req.b@test.sb", "Bob Payer", "SBBBB002")
        ha = {"Authorization": f"Bearer {tok_a}"}
        hb = {"Authorization": f"Bearer {tok_b}"}
        ok("2 comptes semés + tokens", uid_a and uid_b)

        # 1. A crée une demande de 100 EUR
        r = await client.post(f"{BASE}/wallet/payment-requests", json={"amount": 100, "note": "Test E2E"}, headers=ha)
        ok("create 200", r.status_code == 200, r.text[:200])
        rid = r.json()["id"]
        ok("pay_link payreq", "payreq/" in r.json().get("pay_link", ""))

        # 2. B récupère le récap pré-rempli
        r = await client.get(f"{BASE}/wallet/payment-requests/{rid}", headers=hb)
        d = r.json()
        ok("recap pré-rempli", d.get("requester_name") == "Alice Requester" and d.get("amount") == 100)
        ok("frais = 0", d.get("fees") == 0.0)
        ok("débit = 100 EUR", d.get("debit_amount") == 100 and d.get("debit_currency") == "EUR")
        ok("solde suffisant détecté", d.get("sufficient") is True)

        # 3. Partage → notification in-app chez B
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid}/share",
                              json={"recipient_identifier": "req.b@test.sb"}, headers=ha)
        ok("share 200", r.status_code == 200, r.text[:150])
        r = await client.get(f"{BASE}/notifications", headers=hb)
        body = r.json()
        notifs = body.get("items", []) if isinstance(body, dict) else body
        hit = [n for n in notifs if (n.get("data") or {}).get("pay_request_id") == rid]
        ok("notification reçue chez B", len(hit) > 0, hit[0]["body"][:80] if hit else "aucune")
        if hit:
            ok("message story conforme", "Voulez-vous valider le transfert" in hit[0]["body"])

        # 4. Mauvais PIN → refusé
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid}/pay", json={"pin": "999999"}, headers=hb)
        ok("mauvais PIN refusé", r.status_code in (400, 401), r.text[:120])

        # 5. B paie avec le bon PIN
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid}/pay", json={"pin": PIN}, headers=hb)
        ok("pay 200", r.status_code == 200, r.text[:200])
        d = r.json()
        ok("nouveau solde B = 400", d.get("new_balance") == 400)
        wa = await db.wallets.find_one({"user_id": uid_a})
        ok("wallet A crédité 600", wa and wa["balance"] == 600)

        # 6. Rejouer → 409 (usage unique)
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid}/pay", json={"pin": PIN}, headers=hb)
        ok("double paiement bloqué (409)", r.status_code == 409)

        # 7. Statut PAID côté A
        r = await client.get(f"{BASE}/wallet/payment-requests/{rid}", headers=ha)
        ok("statut PAID + payer_name", r.json().get("status") == "PAID" and r.json().get("payer_name") == "Bob Payer")

        # 8. Solde insuffisant → erreur + invite recharge (600 > 500, cap T1=1000)
        r = await client.post(f"{BASE}/wallet/payment-requests", json={"amount": 600}, headers=ha)
        rid2 = r.json()["id"]
        r = await client.get(f"{BASE}/wallet/payment-requests/{rid2}", headers=hb)
        ok("insufficient détecté", r.json().get("sufficient") is False)
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid2}/pay", json={"pin": PIN}, headers=hb)
        ok("pay refusé solde insuffisant", r.status_code == 400 and "insuffisant" in r.text.lower())
        r = await client.get(f"{BASE}/wallet/payment-requests/{rid2}", headers=ha)
        ok("demande redevenue PENDING", r.json().get("status") == "PENDING")

        # 9. Annulation par A
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid2}/cancel", headers=ha)
        ok("cancel 200", r.status_code == 200)
        r = await client.post(f"{BASE}/wallet/payment-requests/{rid2}/pay", json={"pin": PIN}, headers=hb)
        ok("pay après cancel refusé", r.status_code == 409)

        # 10. Journal wallet_tx des 2 côtés
        txs_a = await db.wallet_tx.count_documents({"user_id": uid_a, "pay_request_id": rid})
        txs_b = await db.wallet_tx.count_documents({"user_id": uid_b, "pay_request_id": rid})
        ok("journal wallet_tx des 2 côtés", txs_a == 1 and txs_b == 1, f"A={txs_a} B={txs_b}")

        # 11. Notifications de résultat des 2 côtés
        ra = await client.get(f"{BASE}/notifications", headers=ha)
        body_a = ra.json()
        items_a = body_a.get("items", []) if isinstance(body_a, dict) else body_a
        ok("notif 'Paiement reçu' chez A",
           any(n.get("title") == "Paiement reçu" and (n.get("data") or {}).get("pay_request_id") == rid for n in items_a))

        # Nettoyage : les comptes de test restent en base dev, pas de secrets
    fails = [n for n, c in results if not c]
    print(f"\n=== {len(results) - len(fails)}/{len(results)} PASS ===")
    if fails:
        print("ÉCHECS:", fails)
        sys.exit(1)


asyncio.run(main())
