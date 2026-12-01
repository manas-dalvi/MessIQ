"""Lightweight in-memory sliding-window rate limiter for public feedback endpoints.

Limitations:
- State is stored per Python process in memory and resets on process restart.
- Counters are not shared across multiple Uvicorn/Gunicorn workers. For multi-worker
  production deployments, enforce shared rate limits at the reverse proxy or Redis.
"""

from collections import defaultdict, deque
import ipaddress
from threading import Lock
import time

from fastapi import HTTPException, Request, status

from app.config import settings


def _is_trusted_proxy(peer_ip: str, trusted_entries: list[str]) -> bool:
    if not peer_ip or not trusted_entries:
        return False
    try:
        addr = ipaddress.ip_address(peer_ip)
    except ValueError:
        return False

    for entry in trusted_entries:
        try:
            if "/" in entry:
                if addr in ipaddress.ip_network(entry, strict=False):
                    return True
            elif addr == ipaddress.ip_address(entry):
                return True
        except ValueError:
            continue
    return False


def resolve_client_ip(request: Request) -> str:
    """Resolve client IP without trusting arbitrary X-Forwarded-For headers.

    Only inspects X-Forwarded-For when the immediate TCP peer is listed in
    settings.TRUSTED_PROXY_IPS, taking the right-most untrusted hop.
    """
    peer_ip = request.client.host if request.client and request.client.host else "unknown"
    trusted = settings.trusted_proxy_ips_list
    if not _is_trusted_proxy(peer_ip, trusted):
        return peer_ip

    xff = request.headers.get("x-forwarded-for")
    if not xff:
        return peer_ip

    hops = [part.strip() for part in xff.split(",") if part.strip()]
    for hop in reversed(hops):
        if not _is_trusted_proxy(hop, trusted):
            return hop
    return hops[0] if hops else peer_ip


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client IP."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


feedback_lookup_limiter = SlidingWindowRateLimiter(max_requests=15, window_seconds=60)
feedback_submit_limiter = SlidingWindowRateLimiter(max_requests=20, window_seconds=60)


def enforce_feedback_lookup_rate_limit(request: Request) -> None:
    """FastAPI dependency rate-limiting public eligible-sessions lookups."""
    client_ip = resolve_client_ip(request)
    allowed, retry_after = feedback_lookup_limiter.check(client_ip)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )


def enforce_feedback_submit_rate_limit(request: Request) -> None:
    """FastAPI dependency rate-limiting public feedback submissions."""
    client_ip = resolve_client_ip(request)
    allowed, retry_after = feedback_submit_limiter.check(client_ip)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )


def reset_rate_limiters() -> None:
    """Clear in-memory rate-limit counters (intended for deterministic tests)."""
    feedback_lookup_limiter.reset()
    feedback_submit_limiter.reset()
