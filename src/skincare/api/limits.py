"""The API's ceilings: text lengths, body size, request rate. The daily quotas, which bound
the model, are the database's (`consume_quota`)."""

import logging
import threading
import time
from collections import deque

from skincare.api.errors import CodedError

logger = logging.getLogger(__name__)

# Free text ends up in every prompt: the cap is on the bill as much as on abuse.
MAX_TEXT = 2000
MAX_NOTE = 500  # the free text added to the concern chips
MAX_NAME = 120
MAX_ITEMS = 40  # per moment, the same ceiling as the products researched per analysis
# What fills the database without spending the model, with MAX_PRODUCTS.
MAX_VERSIONS_PER_DAY = 10  # trials included, deleted ones too
# A full week at the field limits stays under 100 KB; anything bigger is not from the app,
# and is refused before it is read whole into the 512 MB machine.
MAX_BODY = 256 * 1024
# The suggestion engine sends the whole conversation, sheets read included, which the
# route ignores (it reads the stored thread): a long thread must not turn it into a 413.
# ponytail: a fixed larger cap; a streaming parser that skips `messages` if threads grow past it.
MAX_SUGGESTIONS_BODY = 4 * 1024 * 1024
# Requests per minute: far above a person tapping through the app, far below a script.
# The daily quotas bound the model; this bounds the writes and the Supabase calls.
PER_ACCOUNT = 30
PER_IP = 120
WINDOW = 60.0


class BodyLimit:
    """Counts the body as it arrives: a chunked request has no Content-Length to trust."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        received = 0
        limit = MAX_SUGGESTIONS_BODY if scope.get("path") == "/copilotkit/suggestions" else MAX_BODY

        async def bounded():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                logger.warning("Corps refusé : plus de %d octets sur %s.", limit, scope["path"])
                raise CodedError(413, "body_too_large")
            return message

        await self.app(scope, bounded if scope["type"] == "http" else receive, send)


_hits: dict[str, deque[float]] = {}
_hits_lock = threading.Lock()


def allow(key: str, limit: int) -> bool:
    """Sliding window over the last minute; True books the request."""
    # ponytail: in process memory, right for the single Fly machine; a shared store
    # (a Postgres table) once there are several.
    now = time.monotonic()
    with _hits_lock:
        if len(_hits) > 10_000:  # forget the idle keys, or the dict grows with every IP
            for idle in [k for k, h in _hits.items() if h[-1] <= now - WINDOW]:
                del _hits[idle]
        hits = _hits.setdefault(key, deque())
        while hits and hits[0] <= now - WINDOW:
            hits.popleft()
        if len(hits) >= limit:
            return False
        hits.append(now)
        return True


def throttle(key: str, limit: int) -> None:
    if not allow(key, limit):
        logger.warning("Débit dépassé : %s.", key)
        raise CodedError(429, "rate_limited")
