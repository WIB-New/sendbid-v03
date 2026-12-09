"""RBAC par univers et par scope — L1 de la refonte (cf. MATRICE_PERMISSIONS.md).

Univers : "sendbid" (clients) | "paybid" (réseau d'agents) | "interne" (console).
Scope   : own < guichet < agence < zone < réseau < global — borne l'accès
          à la sous-branche du réseau.

L'univers est résolu côté serveur à partir du document utilisateur (jamais du
client) et attaché par get_current_user : `user["universe"]`, `user["scope"]`.
"""
from typing import Optional
from fastapi import Depends, HTTPException

UNIVERSE_SENDBID = "sendbid"
UNIVERSE_PAYBID = "paybid"
UNIVERSE_INTERNE = "interne"
UNIVERSES = {UNIVERSE_SENDBID, UNIVERSE_PAYBID, UNIVERSE_INTERNE}

# Rôles internes (Console — H1b). Les nouveaux rôles fonctionnels
# (compliance, finance, support, manager) sont reconnus dès maintenant.
INTERNE_ROLES = {"admin", "super_admin", "compliance", "finance", "support", "manager"}

# Rôles du réseau PayBid. `holding` = vrai « Super agent » de l'Avenant
# (≥1 agences) ; `super_agent` actuel = agence ; `agent_commerce` = commerçant.
PAYBID_ROLES = {
    "agent", "super_agent", "agent_admin", "partner_admin",
    "holding", "agent_commerce", "guichetier",
}

# Famille de rôles autorisés à utiliser l'APP agents PayBid (gate unique).
# Union : rôles canoniques PAYBID_ROLES + alias historiques présents en base
# (mobile_agent, cashier, guichet, responsible, controller…). Sans cette liste
# complète, les comptes de supervision (HQ, holding, agent_admin, super_agent)
# se connectaient puis prenaient 403 sur TOUS les endpoints /agent/* et le
# WebSocket /ws/agent. Le frontend (_layout isAgent) accepte la même liste.
AGENT_APP_ROLES = PAYBID_ROLES | {
    "mobile_agent", "cashier", "guichet", "responsible",
    "controller", "agent_controller",
}

SCOPE_OWN, SCOPE_GUICHET, SCOPE_AGENCE, SCOPE_ZONE, SCOPE_RESEAU, SCOPE_GLOBAL = range(6)
SCOPE_LABELS = {
    SCOPE_OWN: "own", SCOPE_GUICHET: "guichet", SCOPE_AGENCE: "agence",
    SCOPE_ZONE: "zone", SCOPE_RESEAU: "réseau", SCOPE_GLOBAL: "global",
}


def user_universe(user: dict) -> str:
    """Univers serveur : rôle prioritaire, guichetier (parent_agent_id) → paybid."""
    if not user:
        return UNIVERSE_SENDBID
    role = user.get("role") or "client"
    if role in INTERNE_ROLES:
        return UNIVERSE_INTERNE
    if role in PAYBID_ROLES or user.get("parent_agent_id") or user.get("agent_type"):
        return UNIVERSE_PAYBID
    return UNIVERSE_SENDBID


def user_scope(user: dict) -> int:
    """Niveau de périmètre maximal du rôle."""
    if not user:
        return SCOPE_OWN
    role = user.get("role") or "client"
    if role == "super_admin":
        return SCOPE_GLOBAL
    if role in INTERNE_ROLES:
        return SCOPE_RESEAU
    if role == "partner_admin":
        return SCOPE_ZONE
    if role == "holding":
        return SCOPE_ZONE  # holding : ses agences, pas toute la zone — affiné par parent chain
    if role in {"super_agent", "agent_admin"}:
        return SCOPE_AGENCE
    if user.get("parent_agent_id") or role == "guichetier":
        return SCOPE_GUICHET
    return SCOPE_OWN


def require_universe(*allowed: str):
    """Dependency factory — refuse un jeton d'un univers non autorisé.

    Usage : user = Depends(require_universe("paybid"))
    """
    from core.deps import get_current_user  # import tardif — évite le cycle

    async def _dep(user: dict = Depends(get_current_user)) -> dict:
        uni = user.get("universe") or user_universe(user)
        if uni not in allowed:
            raise HTTPException(
                status_code=403,
                detail=f"Accès réservé à l'univers {'/'.join(allowed)}.",
            )
        return user

    return _dep


def require_min_scope(min_scope: int):
    """Dependency factory — exige un scope >= `min_scope` (cf. SCOPE_*)."""
    from core.deps import get_current_user

    async def _dep(user: dict = Depends(get_current_user)) -> dict:
        if user_scope(user) < min_scope:
            raise HTTPException(status_code=403, detail="Périmètre insuffisant.")
        return user

    return _dep


def in_partner_zones(user: dict, country_code: Optional[str]) -> bool:
    """Un partner_admin n'agit que dans ses zones déclarées."""
    zones = user.get("partner_zones") or []
    if not zones:  # pas de zones déclarées → pas de restriction métier
        return True
    return bool(country_code) and country_code.upper() in zones
