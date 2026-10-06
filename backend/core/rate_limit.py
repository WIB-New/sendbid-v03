"""Rate limiting en mémoire (par process, fenêtre glissante).

Usage :
    @router.post("/register", dependencies=[Depends(rate_limit("register", 10, 60))])

Limite par IP client. Pour du multi-worker en prod, remplacer par un backend
Redis partagé — l'interface `rate_limit()` reste identique.
"""
import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import HTTPException, Request

_buckets: dict[str, deque] = defaultdict(deque)
_lock = Lock()


def rate_limit(scope: str, max_requests: int, window_seconds: int):
    """Fabrique une dépendance FastAPI limitant `scope` à max_requests/fenêtre par IP."""

    async def _dep(request: Request):
        ip = request.client.host if request.client else "unknown"
        key = f"{scope}:{ip}"
        now = time.monotonic()
        with _lock:
            q = _buckets[key]
            while q and q[0] <= now - window_seconds:
                q.popleft()
            if len(q) >= max_requests:
                raise HTTPException(
                    status_code=429,
                    detail="Trop de requêtes. Réessayez dans quelques instants.",
                )
            q.append(now)

    return _dep
