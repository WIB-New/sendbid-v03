"""SENDBID Agent package — split from agent.py."""
from fastapi import APIRouter

router = APIRouter(prefix="/agent", tags=["agent"])

from . import core         # noqa: E402, F401
from . import auctions     # noqa: E402, F401
from . import transfers    # noqa: E402, F401
from . import earnings     # noqa: E402, F401
from . import agency       # noqa: E402, F401
from . import guichets     # noqa: E402, F401
from . import wallet_qr    # noqa: E402, F401
from . import kyc          # noqa: E402, F401

from .models import AgentSignupIn, BidIn, CompleteIn  # noqa: E402, F401

# L1 refonte : tout l'univers /agent/* exige un jeton PAYBID, sauf les routes
# publiques d'onboarding (signup + liste publique des super-agents).
from fastapi import Depends  # noqa: E402
from core.permissions import require_universe  # noqa: E402

_PUBLIC = {("/agent/signup", "POST"), ("/agent/super-agents/public", "GET")}
for _r in router.routes:
    if not hasattr(_r, "dependencies") or not hasattr(_r, "methods"):
        continue
    _methods = _r.methods or {""}
    if any((_r.path, _m) in _PUBLIC for _m in _methods):
        continue
    _r.dependencies.append(Depends(require_universe("paybid", "interne")))

__all__ = ["router", "AgentSignupIn", "BidIn", "CompleteIn"]
