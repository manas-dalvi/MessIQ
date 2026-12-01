# MessIQ Deployment Security Notes

## 1. Network Isolation & Reverse Proxy Placement
- **Do not expose FastAPI (`uvicorn`) directly to the public internet in production.**
- Bind FastAPI to `127.0.0.1` or an internal private network behind a reverse proxy (e.g., Nginx, Caddy, or cloud load balancer) and the Next.js Backend-for-Frontend (BFF).
- Direct internet access to FastAPI bypasses Next.js BFF origin/CSRF checks on `/api/public/feedback` and `/api/backend/*`.

## 2. Trusted Proxy Headers
- `backend/app/core/rate_limit.py` ignores `X-Forwarded-For` unless the immediate TCP peer IP is explicitly configured in `TRUSTED_PROXY_IPS` (comma-separated IPs or CIDRs).
- Never set `TRUSTED_PROXY_IPS` to `*` or `0.0.0.0/0`. Only list the exact reverse-proxy / BFF IP addresses that strip and re-set forwarding headers.

## 3. Rate Limiting Limitations
- Public endpoints (`GET /api/v1/feedback/eligible-sessions` and `POST /api/v1/feedback`) use an in-memory per-process sliding-window rate limiter.
- **Limitations:** Counters are not shared across multiple Uvicorn/Gunicorn workers and reset on process restart. Multi-worker production deployments must enforce shared rate limits at the reverse proxy or with Redis.

## 4. BFF CSRF Validation vs. Identity Authentication
- `validateCsrfOrigin` on `POST /api/public/feedback` only verifies that browser mutations originate from the same application origin.
- **CSRF validation is not identity authentication.** It does not prove that the caller owns the submitted `student_code`, nor does it restrict non-browser HTTP clients if the backend is directly reachable.

## 5. Scope of Student-Code Identification
- Entering a `student_code` on `/feedback` is a lightweight convenience and attendance-eligibility check, **not** strong identity authentication.
- **Controlled academic demonstration (synthetic data):** Acceptable when documented as a known limitation with no PII exposed.
- **Real hostel deployment:** **Not suitable as-is.** Real-world deployment requires verified student identity (such as university SSO, signed per-student OTP/magic link, or equivalent authenticated session) before viewing eligible sessions or submitting feedback.
