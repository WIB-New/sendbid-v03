"""
Massive DB Seeder — Phase 1 of Message 676.

Populates the DB with ~80 realistic users (multi-country), 300+ transfers with mixed statuses,
15 Paybid agents with cashboxes (sub-agents), beneficiaries, wallet transactions,
disputes, agent earnings, and 3-party chat messages.

USAGE:
  python -m scripts.seed_data           # normal seed (idempotent-ish; skips if users already exist)
  python -m scripts.seed_data --reset   # wipes seeded docs first (keeps admin/demo accounts)

The seeder is designed to work ON TOP of the existing seed.py (which creates admin, demo client,
demo agent, and corridors). This script only adds MASS data.
"""
import asyncio
import argparse
import random
import sys
import logging
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from core.db import db, now_utc, iso  # noqa: E402
from core.security import gen_id, hash_password  # noqa: E402

logging.basicConfig(level=logging.INFO, format="[seed_data] %(message)s")
log = logging.getLogger(__name__)

random.seed(42)  # deterministic

# =====================================================================
# GEO / LOCALE DATA
# =====================================================================
COUNTRIES = [
    # code, name, currency, fx_to_eur, dial, cities, flag
    ("FR", "France", "EUR", 1.0, "+33", ["Paris", "Lyon", "Marseille", "Toulouse", "Nice", "Bordeaux"], "🇫🇷"),
    ("BE", "Belgique", "EUR", 1.0, "+32", ["Bruxelles", "Anvers", "Liège", "Charleroi"], "🇧🇪"),
    ("CH", "Suisse", "CHF", 0.95, "+41", ["Genève", "Zurich", "Lausanne"], "🇨🇭"),
    ("CA", "Canada", "CAD", 1.45, "+1", ["Montréal", "Toronto", "Ottawa"], "🇨🇦"),
    ("US", "États-Unis", "USD", 1.08, "+1", ["New York", "Miami", "Atlanta"], "🇺🇸"),
    ("SN", "Sénégal", "XOF", 655.957, "+221", ["Dakar", "Thiès", "Saint-Louis"], "🇸🇳"),
    ("CI", "Côte d'Ivoire", "XOF", 655.957, "+225", ["Abidjan", "Bouaké", "Yamoussoukro"], "🇨🇮"),
    ("ML", "Mali", "XOF", 655.957, "+223", ["Bamako", "Sikasso", "Ségou"], "🇲🇱"),
    ("BF", "Burkina Faso", "XOF", 655.957, "+226", ["Ouagadougou", "Bobo-Dioulasso"], "🇧🇫"),
    ("CM", "Cameroun", "XAF", 655.957, "+237", ["Douala", "Yaoundé", "Bafoussam"], "🇨🇲"),
    ("MA", "Maroc", "MAD", 10.8, "+212", ["Casablanca", "Rabat", "Marrakech"], "🇲🇦"),
    ("NG", "Nigeria", "NGN", 1650.0, "+234", ["Lagos", "Abuja", "Port Harcourt"], "🇳🇬"),
    ("GH", "Ghana", "GHS", 16.5, "+233", ["Accra", "Kumasi", "Tamale"], "🇬🇭"),
    ("BJ", "Bénin", "XOF", 655.957, "+229", ["Cotonou", "Porto-Novo"], "🇧🇯"),
    ("TG", "Togo", "XOF", 655.957, "+228", ["Lomé", "Kara"], "🇹🇬"),
]

FIRST_NAMES = [
    "Aïcha", "Mariam", "Fatou", "Awa", "Sokhna", "Bineta", "Ndeye", "Aminata",
    "Mamadou", "Ibrahim", "Ousmane", "Moussa", "Souleymane", "Cheikh", "Modou",
    "Karim", "Youssef", "Hassan", "Rachid", "Abdel", "Sofiane", "Farid",
    "Chinwe", "Adaeze", "Nneka", "Kwame", "Kofi", "Yaw", "Ama",
    "Sophie", "Camille", "Julien", "Pierre", "Marc", "Laurent", "Nathalie",
    "Emma", "Lucas", "Léa", "Hugo", "Chloé", "Nathan",
]

LAST_NAMES = [
    "Diallo", "Sow", "Ndiaye", "Ba", "Cissé", "Traoré", "Fall", "Diop", "Gueye",
    "Koné", "Ouattara", "Bamba", "Touré", "Yao", "Kouassi", "Kouamé",
    "El Idrissi", "Bennani", "Alaoui", "Cherkaoui", "Tazi",
    "Okafor", "Eze", "Adekunle", "Asante", "Mensah", "Osei",
    "Martin", "Bernard", "Dubois", "Moreau", "Laurent", "Simon", "Michel",
]

# =====================================================================
# HELPERS
# =====================================================================

def rand_phone(dial_code: str) -> str:
    return f"{dial_code}{random.randint(600000000, 799999999)}"


def rand_name() -> str:
    return f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"


def rand_ts(days_ago_max: int = 90) -> str:
    return iso(now_utc() - timedelta(
        days=random.randint(0, days_ago_max),
        hours=random.randint(0, 23),
        minutes=random.randint(0, 59),
    ))


# =====================================================================
# SEEDING FUNCTIONS
# =====================================================================

async def seed_users(count: int = 80):
    """Create mass client users with KYC + wallet + beneficiaries + wallet_tx."""
    if await db.users.count_documents({"role": "user", "email": {"$regex": "^user\\d+@sendbid.demo"}}) >= count:
        log.info(f"[users] {count}+ mass users already present, skipping")
        return

    created_ids = []
    for i in range(count):
        country = random.choice(COUNTRIES)
        code, cname, currency, _, dial, cities, _ = country
        first = random.choice(FIRST_NAMES)
        last = random.choice(LAST_NAMES)
        full_name = f"{first} {last}"
        city = random.choice(cities)
        uid = gen_id()
        profile_id = f"SB2{str(100000 + i).zfill(6)}"
        email = f"user{i+1}@sendbid.demo"
        kyc_tier = random.choices([0, 1, 2, 3], weights=[10, 40, 40, 10])[0]
        kyc_status = "verified" if kyc_tier >= 1 else "pending"
        loyalty = {0: "None", 1: "Silver", 2: "Gold", 3: "Platinum"}[kyc_tier]
        wallet_bal = round(random.uniform(0, 5000), 2)

        # user
        await db.users.update_one(
            {"email": email},
            {"$set": {
                "id": uid, "profile_id": profile_id, "email": email,
                "phone": rand_phone(dial), "full_name": full_name,
                "password_hash": hash_password("Demo@2026!"),
                "pin_hash": hash_password("123456"),
                "pin_attempts": 0, "pin_locked_until": None,
                "email_verified": True, "phone_verified": True,
                "kyc_tier": kyc_tier, "kyc_status": kyc_status,
                "loyalty_level": loyalty, "loyalty_points": kyc_tier * 250,
                "biometric_enabled": False, "biometric_token": None,
                "avatar_url": f"https://i.pravatar.cc/150?u={uid}",
                "language": "fr" if code not in ("US", "GH", "NG") else "en",
                "theme": "light",
                "notif_prefs": {"push": True, "email": True, "sms": False},
                "role": "user",
                "country": code, "country_name": cname, "city": city,
                "default_currency": "EUR",
                "created_at": rand_ts(180),
            }},
            upsert=True,
        )
        created_ids.append(uid)

        # wallet
        await db.wallets.update_one(
            {"user_id": uid},
            {"$set": {"id": gen_id(), "user_id": uid, "balance": wallet_bal, "currency": "EUR", "created_at": rand_ts(180)}},
            upsert=True,
        )

        # KYC doc
        if kyc_tier >= 1:
            await db.kyc.update_one(
                {"user_id": uid},
                {"$set": {
                    "user_id": uid, "full_name": full_name,
                    "date_of_birth": f"19{random.randint(70, 99)}-{random.randint(1,12):02d}-{random.randint(1,28):02d}",
                    "nationality": code, "address": f"{random.randint(1,200)} rue {random.choice(['des Écoles','du Marché','de la République'])}",
                    "city": city, "country": code,
                    "id_type": random.choice(["passport", "id_card", "driving_license"]),
                    "id_number": f"ID{random.randint(1000000, 9999999)}",
                    "tier": kyc_tier, "status": "verified",
                    "submitted_at": rand_ts(90),
                }},
                upsert=True,
            )

        # 2-4 beneficiaries per user
        for _ in range(random.randint(2, 4)):
            bcountry = random.choice([c for c in COUNTRIES if c[0] not in ("FR", "BE", "CH", "CA", "US")])
            bcode, _, bcurr, _, bdial, bcities, _ = bcountry
            mode = random.choice(["cash", "bank", "momo"])
            await db.beneficiaries.insert_one({
                "id": gen_id(), "user_id": uid,
                "full_name": rand_name(),
                "first_name": random.choice(FIRST_NAMES), "last_name": random.choice(LAST_NAMES),
                "phone": rand_phone(bdial), "email": None,
                "country": bcode, "city": random.choice(bcities),
                "address": None, "po_box": None,
                "relation": random.choice(["Famille", "Ami", "Conjoint", "Enfant", "Parent"]),
                "default_delivery_mode": mode,
                "bank_name": "Banque Atlantique" if mode == "bank" else None,
                "iban": f"CI{random.randint(10**14, 10**15-1)}" if mode == "bank" else None,
                "bic_swift": "BATRCIXX" if mode == "bank" else None,
                "momo_operator": random.choice(["wave", "orange_money", "mtn_momo"]) if mode == "momo" else None,
                "momo_phone": rand_phone(bdial) if mode == "momo" else None,
                "favorite": random.random() < 0.2,
                "created_at": rand_ts(90),
            })

        # wallet_tx history (5-10 per user)
        for _ in range(random.randint(5, 10)):
            tx_type = random.choice(["recharge", "transfer_escrow", "p2p_in", "p2p_out"])
            amount = round(random.uniform(20, 500), 2)
            if tx_type in ("transfer_escrow", "p2p_out"):
                amount = -amount
            await db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": uid, "type": tx_type,
                "amount": amount, "currency": "EUR",
                "counterparty": rand_name() if tx_type in ("p2p_in", "p2p_out") else ("Agent Paris" if tx_type == "recharge" else "Bénéficiaire"),
                "note": {"recharge": "Recharge caisse", "transfer_escrow": "Transfert international", "p2p_in": "Reçu", "p2p_out": "Envoyé"}[tx_type],
                "created_at": rand_ts(60),
            })

    log.info(f"[users] Seeded {len(created_ids)} mass users")


async def seed_paybid_agents():
    """Create 15 Paybid agents across African cities with cashboxes (sub-agents)."""
    if await db.users.count_documents({"role": "agent", "email": {"$regex": "^agent\\d+@paybid.demo"}}) >= 10:
        log.info("[agents] Mass agents already present, skipping")
        return

    agent_cities = [
        ("SN", "Dakar", 14.6928, -17.4467, "XOF"),
        ("SN", "Thiès", 14.7910, -16.9256, "XOF"),
        ("CI", "Abidjan", 5.3600, -4.0083, "XOF"),
        ("CI", "Bouaké", 7.6947, -5.0300, "XOF"),
        ("ML", "Bamako", 12.6392, -8.0029, "XOF"),
        ("BF", "Ouagadougou", 12.3714, -1.5197, "XOF"),
        ("BF", "Bobo-Dioulasso", 11.1771, -4.2979, "XOF"),
        ("CM", "Douala", 4.0511, 9.7679, "XAF"),
        ("CM", "Yaoundé", 3.8480, 11.5021, "XAF"),
        ("MA", "Casablanca", 33.5731, -7.5898, "MAD"),
        ("MA", "Rabat", 34.0209, -6.8416, "MAD"),
        ("NG", "Lagos", 6.5244, 3.3792, "NGN"),
        ("GH", "Accra", 5.6037, -0.1870, "GHS"),
        ("BJ", "Cotonou", 6.3703, 2.3912, "XOF"),
        ("TG", "Lomé", 6.1319, 1.2228, "XOF"),
    ]

    for i, (code, city, lat, lng, curr) in enumerate(agent_cities):
        email = f"agent{i+1}@paybid.demo"
        agent_user_id = gen_id()
        agent_profile_id = gen_id()
        profile_id = f"PB2{str(100000 + i).zfill(6)}"
        full_name = rand_name()
        # Agent level based on transfers count
        transfers_count = random.randint(50, 800)
        if transfers_count > 500:
            level = "Platine"
        elif transfers_count > 250:
            level = "Or"
        elif transfers_count > 100:
            level = "Argent"
        else:
            level = "Bronze"

        agent_type = "super_agent" if i < 3 else "own"  # first 3 are super-agents

        await db.users.update_one(
            {"email": email},
            {"$set": {
                "id": agent_user_id, "profile_id": profile_id, "email": email,
                "phone": rand_phone("+221" if code == "SN" else "+225" if code == "CI" else "+237" if code == "CM" else "+212" if code == "MA" else "+233"),
                "full_name": full_name,
                "password_hash": hash_password("Agent@2026!"),
                "pin_hash": hash_password("123456"),
                "pin_attempts": 0, "pin_locked_until": None,
                "email_verified": True, "phone_verified": True,
                "kyc_tier": 3, "kyc_status": "verified",
                "loyalty_level": "Gold", "loyalty_points": transfers_count * 5,
                "biometric_enabled": False, "biometric_token": None,
                "avatar_url": f"https://i.pravatar.cc/150?u={agent_user_id}",
                "language": "fr", "theme": "light",
                "notif_prefs": {"push": True, "email": True, "sms": True},
                "role": "agent", "agent_id": agent_profile_id,
                "agent_type": agent_type,
                "agent_level": level,  # NEW — bronze/argent/or/platine
                "country": code, "city": city,
                "created_at": rand_ts(365),
            }},
            upsert=True,
        )

        agency_name = f"{full_name.split()[-1]} Cash Express"
        await db.agents.update_one(
            {"profile_id": profile_id},
            {"$set": {
                "id": agent_profile_id, "user_id": agent_user_id, "profile_id": profile_id,
                "full_name": full_name, "city": city, "country": code, "country_code": code,
                "address": f"Avenue {random.choice(['Kennedy','Bourguiba','Charles de Gaulle','Léopold Senghor'])}, {city}",
                "lat": round(lat + random.uniform(-0.02, 0.02), 6),
                "lng": round(lng + random.uniform(-0.02, 0.02), 6),
                "rating": round(random.uniform(4.2, 5.0), 2),
                "transfers_count": transfers_count,
                "avatar_url": f"https://i.pravatar.cc/150?u={agent_user_id}",
                "floo_balance": round(random.uniform(2000, 8000), 2),
                "wallet_balance": round(random.uniform(2000, 8000), 2),
                "cash_balance": round(random.uniform(1000, 5000) * (655.957 if curr == "XOF" else 10 if curr == "MAD" else 1650 if curr == "NGN" else 16.5 if curr == "GHS" else 1), 0),
                "cash_currency": curr,
                "cash_capacity": 10000.0,
                "negative_claims": random.randint(0, 2),
                "gamification_points": transfers_count * 3,
                "days_active": random.randint(120, 800),
                "available": random.random() > 0.15,
                "suspended": False,
                "has_overdue_transfer": False,
                "delivery_modes": ["cash", "bank", "momo"],
                "kyc_tier": 3, "kyc_status": "verified",
                "phone": rand_phone("+221"),
                "agency_name": agency_name,
                "agency_address": f"Avenue Kennedy, {city}",
                "agent_type": agent_type,
                "agent_level": level,
                "created_at": rand_ts(365),
            }},
            upsert=True,
        )

        # Wallet for agent earnings
        await db.wallets.update_one(
            {"user_id": agent_user_id},
            {"$set": {"id": gen_id(), "user_id": agent_user_id, "balance": round(random.uniform(500, 4000), 2), "currency": "EUR", "created_at": rand_ts(365)}},
            upsert=True,
        )

        # Float account for the agent
        await db.float_accounts.update_one(
            {"agent_id": agent_profile_id},
            {"$set": {
                "id": gen_id(), "agent_id": agent_profile_id, "user_id": agent_user_id,
                "balance": round(random.uniform(1000, 5000) * (655.957 if curr == "XOF" else 1), 0),
                "currency": curr,
                "agency_name": agency_name,
                "created_at": rand_ts(365),
            }},
            upsert=True,
        )

        # Super-agents get 2-3 sub-agents (cashboxes)
        if agent_type == "super_agent":
            for j in range(random.randint(2, 3)):
                sub_id = gen_id()
                sub_user_id = gen_id()
                sub_profile_id = f"PB2{str(500000 + i * 10 + j).zfill(6)}"
                sub_name = rand_name()
                sub_email = f"cashbox{i+1}_{j+1}@paybid.demo"

                await db.users.update_one(
                    {"email": sub_email},
                    {"$set": {
                        "id": sub_user_id, "profile_id": sub_profile_id, "email": sub_email,
                        "phone": rand_phone("+221"), "full_name": sub_name,
                        "password_hash": hash_password("Cashbox@2026!"),
                        "pin_hash": hash_password("123456"),
                        "email_verified": True, "phone_verified": True,
                        "kyc_tier": 2, "kyc_status": "verified",
                        "role": "agent", "agent_type": "own",
                        "parent_agent_id": agent_profile_id,
                        "country": code, "city": city,
                        "language": "fr",
                        "created_at": rand_ts(180),
                    }},
                    upsert=True,
                )
                await db.agents.update_one(
                    {"profile_id": sub_profile_id},
                    {"$set": {
                        "id": sub_id, "user_id": sub_user_id, "profile_id": sub_profile_id,
                        "full_name": sub_name, "city": city, "country": code, "country_code": code,
                        "lat": round(lat + random.uniform(-0.05, 0.05), 6),
                        "lng": round(lng + random.uniform(-0.05, 0.05), 6),
                        "rating": round(random.uniform(4.0, 4.9), 2),
                        "transfers_count": random.randint(20, 150),
                        "avatar_url": f"https://i.pravatar.cc/150?u={sub_user_id}",
                        "wallet_balance": round(random.uniform(500, 3000), 2),
                        "cash_balance": round(random.uniform(200, 1500) * (655.957 if curr == "XOF" else 1), 0),
                        "cash_currency": curr,
                        "cash_capacity": 5000.0,
                        "available": True, "suspended": False,
                        "delivery_modes": ["cash"], "kyc_tier": 2, "kyc_status": "verified",
                        "parent_agent_id": agent_profile_id,
                        "agent_type": "own",
                        "agent_level": "Argent",
                        "agency_name": f"Caisse #{j+1} - {agency_name}",
                        "label": f"Caisse #{j+1}",
                        "created_at": rand_ts(180),
                    }},
                    upsert=True,
                )

    log.info(f"[agents] Seeded {len(agent_cities)} Paybid agents + sub-agents")


async def seed_transfers(count: int = 300):
    """Create mass transfers with mixed statuses and 3-party chat messages."""
    if await db.transfers.count_documents({"seeded_mass": True}) >= count:
        log.info(f"[transfers] {count}+ mass transfers already present, skipping")
        return

    # Fetch a pool of client users and agents
    client_pool = [u async for u in db.users.find({"role": "user", "kyc_tier": {"$gte": 1}}, {"id": 1, "full_name": 1, "email": 1}).limit(60)]
    agent_pool = [a async for a in db.agents.find({"available": True, "kyc_tier": {"$gte": 2}}, {"id": 1, "full_name": 1, "profile_id": 1, "city": 1, "country_code": 1, "rating": 1, "avatar_url": 1, "user_id": 1}).limit(30)]

    if not client_pool or not agent_pool:
        log.warning("[transfers] Not enough users/agents in pool — run seed_users + seed_paybid_agents first")
        return

    STATUS_WEIGHTS = [
        ("COMPLETED", 45), ("READY_FOR_PICKUP", 12), ("PROCESSING", 8),
        ("AGENT_ASSIGNED", 8), ("BIDDING", 6), ("PENDING_PAYMENT", 4),
        ("EXPIRED", 5), ("ABSORBED", 4), ("CANCELLED_USER", 3), ("FAILED", 2),
        ("VIP_DELIVERY", 3),
    ]
    statuses = [s for s, w in STATUS_WEIGHTS for _ in range(w)]

    created = 0
    for _ in range(count):
        client = random.choice(client_pool)
        agent = random.choice(agent_pool)
        status = random.choice(statuses)
        dest = random.choice([c for c in COUNTRIES if c[0] not in ("FR", "BE", "CH")])
        dcode, _, dcurr, fx, _, dcities, _ = dest
        send_amount = round(random.uniform(50, 800), 2)
        fee_pct = round(random.uniform(1.0, 4.5), 2)
        fee_amount = round(send_amount * fee_pct / 100, 2)
        total = send_amount + fee_amount
        receive_amount = round(send_amount * fx, 2)
        delivery_mode = random.choice(["cash", "bank", "momo"])
        transfer_id = gen_id()
        created_at = rand_ts(120)
        completed_at = iso(now_utc() - timedelta(days=random.randint(0, 60))) if status in ("COMPLETED", "ABSORBED") else None

        transfer_doc = {
            "id": transfer_id, "user_id": client["id"],
            "seeded_mass": True,  # marker for idempotency
            "destination_country": dcode, "destination_currency": dcurr,
            "send_amount": send_amount, "receive_amount": receive_amount,
            "fx_rate": fx, "fee_percent": fee_pct, "fee_amount": fee_amount,
            "vip_fee_amount": 0, "total_amount": total,
            "beneficiary": {
                "full_name": rand_name(),
                "phone": rand_phone("+221" if dcode == "SN" else "+225"),
                "city": random.choice(dcities), "country": dcode,
                "relation": random.choice(["Famille", "Ami"]),
            },
            "delivery_details": {},
            "delivery_mode": delivery_mode,
            "purpose": random.choice(["Aide famille", "Frais scolarité", "Santé", "Investissement", "Autre"]),
            "source_of_funds": random.choice(["Salaire", "Épargne", "Freelance", "Commerce"]),
            "vip_delivery": status == "VIP_DELIVERY",
            "vip_express": False,
            "status": status,
            "withdrawal_code": str(random.randint(1000000000, 9999999999)) if status in ("READY_FOR_PICKUP", "COMPLETED") else None,
            "created_at": created_at,
            "completed_at": completed_at,
        }

        if status not in ("PENDING_PAYMENT", "BIDDING", "CANCELLED_USER", "EXPIRED"):
            transfer_doc["agent_id"] = agent["id"]
            transfer_doc["agent_snapshot"] = {
                "id": agent["id"], "full_name": agent["full_name"],
                "profile_id": agent.get("profile_id"), "city": agent.get("city"),
                "rating": agent.get("rating"), "avatar_url": agent.get("avatar_url"),
            }
            transfer_doc["agent_assigned_at"] = iso(now_utc() - timedelta(days=random.randint(0, 90)))
            # selected_bid
            commission_pct = fee_pct * 0.6
            commission_amount = round(fee_amount * 0.6, 2)
            transfer_doc["selected_bid"] = {
                "id": gen_id(), "transfer_id": transfer_id, "agent_id": agent["id"],
                "agent_name": agent["full_name"],
                "bid_fee_percent": commission_pct,
                "eta_minutes": random.choice([30, 60, 90, 120]),
                "commission": {
                    "client_fee_pct": fee_pct, "client_fee_amount": fee_amount,
                    "company_share": round(fee_amount * 0.4, 2),
                    "agent_net": commission_amount,
                },
            }

        await db.transfers.insert_one(transfer_doc)

        # If agent won, credit them via wallet_tx (agent_earnings)
        if status == "COMPLETED" and transfer_doc.get("agent_id"):
            await db.wallet_tx.insert_one({
                "id": gen_id(), "user_id": agent.get("user_id"), "type": "agent_earnings",
                "transfer_id": transfer_id,
                "amount": transfer_doc["selected_bid"]["commission"]["agent_net"],
                "currency": "EUR",
                "counterparty": client.get("full_name", "Client"),
                "note": "Commission transfert",
                "method": "transfer", "status": "completed",
                "created_at": completed_at or created_at,
            })

        # Add 3-party chat room + messages for active transfers
        if status in ("AGENT_ASSIGNED", "PROCESSING", "READY_FOR_PICKUP", "VIP_DELIVERY", "COMPLETED"):
            await db.chat_rooms.update_one(
                {"transfer_id": transfer_id},
                {"$set": {
                    "id": gen_id(), "transfer_id": transfer_id,
                    "participants": ["sender", "agent", "beneficiary"],
                    "open": status not in ("COMPLETED",),
                    "created_at": transfer_doc.get("agent_assigned_at") or created_at,
                }},
                upsert=True,
            )
            msg_templates = [
                ("sender", client.get("full_name", "Client"), "Bonjour, avez-vous bien reçu le transfert ?"),
                ("agent", agent["full_name"], "Bonjour, oui bien reçu. Le bénéficiaire peut passer récupérer les fonds."),
                ("beneficiary", transfer_doc["beneficiary"]["full_name"], "Je suis en route vers l'agence, merci."),
                ("agent", agent["full_name"], "Parfait, à tout de suite."),
            ]
            base = created_at
            for k, (role, name, content) in enumerate(msg_templates[:random.randint(2, 4)]):
                await db.chat_messages.insert_one({
                    "id": gen_id(), "transfer_id": transfer_id,
                    "role": role, "author_name": name, "content": content,
                    "created_at": iso(now_utc() - timedelta(days=random.randint(0, 30), hours=random.randint(0, 23), minutes=k * 5)),
                })

        # 5% of completed → dispute
        if status == "COMPLETED" and random.random() < 0.05:
            await db.disputes.insert_one({
                "id": gen_id(), "user_id": client["id"], "transfer_id": transfer_id,
                "reason": random.choice(["not_received", "wrong_amount", "delayed"]),
                "description": "Le bénéficiaire n'a pas reçu la totalité du montant.",
                "status": random.choice(["open", "investigating", "resolved"]),
                "created_at": iso(now_utc() - timedelta(days=random.randint(1, 30))),
            })

        created += 1

    log.info(f"[transfers] Seeded {created} mass transfers")


# =====================================================================
# MAIN
# =====================================================================

async def reset_mass_data():
    """Remove only seeded_mass docs (keeps admin/demo)."""
    r1 = await db.users.delete_many({"email": {"$regex": r"^(user\d+@sendbid\.demo|agent\d+@paybid\.demo|cashbox\d+_\d+@paybid\.demo)$"}})
    r2 = await db.transfers.delete_many({"seeded_mass": True})
    r3 = await db.beneficiaries.delete_many({"user_id": {"$in": []}})  # noop safeguard
    log.info(f"[reset] users={r1.deleted_count} transfers={r2.deleted_count}")


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="Wipe seeded mass docs first")
    parser.add_argument("--users", type=int, default=80)
    parser.add_argument("--transfers", type=int, default=300)
    args = parser.parse_args()

    if args.reset:
        await reset_mass_data()

    log.info(f"Starting mass seed: {args.users} users, {args.transfers} transfers")
    await seed_users(args.users)
    await seed_paybid_agents()
    await seed_transfers(args.transfers)

    # Final stats
    total_users = await db.users.count_documents({})
    total_agents = await db.agents.count_documents({})
    total_transfers = await db.transfers.count_documents({})
    total_bens = await db.beneficiaries.count_documents({})
    total_wtx = await db.wallet_tx.count_documents({})
    total_disputes = await db.disputes.count_documents({})
    total_chat_msgs = await db.chat_messages.count_documents({})
    log.info(
        f"DONE — users={total_users}, agents={total_agents}, transfers={total_transfers}, "
        f"beneficiaries={total_bens}, wallet_tx={total_wtx}, disputes={total_disputes}, "
        f"chat_messages={total_chat_msgs}"
    )


if __name__ == "__main__":
    asyncio.run(main())
