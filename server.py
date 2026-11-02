

async def _marketing_push_loop():
    """Push marketing intelligent — statut du profil réseau SENDBID.

    Cible : KYC incomplet (débloquer les limites), compte inactif 7j+
    (réactivation), points fidélité disponibles. Max 1 push par 7 jours
    par utilisateur (champ `last_marketing_push_at`) — jamais de spam.
    """
    import asyncio as _a
    from datetime import timedelta
    while True:
        try:
            await _a.sleep(3600 * 6)  # toutes les 6h — fenêtre de scrutation
            from services import push as _push
            now = now_utc()
            week_ago = now - timedelta(days=7)
            inactive_ago = now - timedelta(days=7)
            users = await db.users.find({
                "role": {"$in": ["client", "user"]},
                "$or": [
                    {"last_marketing_push_at": {"$exists": False}},
                    {"last_marketing_push_at": {"$lt": _iso(week_ago)}},
                ],
            }, {"id": 1, "full_name": 1, "kyc_tier": 1, "kyc_status": 1,
                "last_login_at": 1, "loyalty_points": 1}).limit(300).to_list(300)
            for u in users:
                try:
                    tier = int(u.get("kyc_tier") or 0)
                    points = int(u.get("loyalty_points") or 0)
                    title, body = None, None
                    if tier < 2 and u.get("kyc_status") != "verified":
                        title, body = "Débloquez vos limites", f"{u.get('full_name') or 'Bonjour'}, complétez votre vérification d'identité pour envoyer jusqu'à 10 000 € par transfert."
                    elif points >= 100:
                        title, body = "Vos récompenses vous attendent", f"{u.get('full_name') or 'Bonjour'}, vous avez {points} points fidélité à utiliser sur vos prochains transferts."
                    elif (u.get("last_login_at") or "") < _iso(inactive_ago):
                        title, body = "Vos proches vous attendent", f"{u.get('full_name') or 'Bonjour'}, envoyez de l'argent en quelques secondes vers 250 pays."
                    if title:
                        await _push.send_to_user(db, u["id"], title=title, body=body, data={"type": "marketing"})
                        await db.users.update_one({"id": u["id"]}, {"$set": {"last_marketing_push_at": _iso(now)}})
                except Exception:
                    continue
        except Exception:
            logger.exception("[marketing] boucle push — erreur")
            await _a.sleep(3600)
