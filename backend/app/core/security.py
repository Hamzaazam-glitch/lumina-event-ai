"""PIN hashing, guest session tokens, and brute-force rate limiting."""

import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict, Tuple

PIN_REGEX = re.compile(r"^[A-Z0-9]{6}$")


class SecurityValidationError(ValueError):
    """Raised when access code format or token validation fails."""


class RateLimitExceededError(Exception):
    """Raised when too many failed access code attempts occur for an event."""

    def __init__(self, retry_after_seconds: int) -> None:
        self.retry_after_seconds = retry_after_seconds
        super().__init__(
            f"Too many failed access code attempts. Retry in {retry_after_seconds}s."
        )


def validate_pin_format(pin: str) -> str:
    """Normalize and validate that an access code is 6 uppercase alphanumeric chars."""
    normalized = pin.strip().upper()
    if not PIN_REGEX.fullmatch(normalized):
        raise SecurityValidationError(
            "Access code must be exactly 6 uppercase letters or digits (A-Z, 0-9)."
        )
    return normalized


def hash_pin(pin: str) -> str:
    """Hash a 6-character access code using scrypt with a random 16-byte salt."""
    normalized = validate_pin_format(pin)
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        normalized.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
    hash_b64 = base64.urlsafe_b64encode(derived).decode("ascii")
    return f"scrypt$16384$8$1${salt_b64}${hash_b64}"


def verify_pin(pin: str, stored_hash: str) -> bool:
    """Verify a 6-character access code against its stored scrypt hash in constant time."""
    normalized = pin.strip().upper()
    if not PIN_REGEX.fullmatch(normalized):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    try:
        n = int(parts[1])
        r = int(parts[2])
        p = int(parts[3])
        salt = base64.urlsafe_b64decode(parts[4].encode("ascii"))
        expected = base64.urlsafe_b64decode(parts[5].encode("ascii"))
    except (ValueError, TypeError):
        return False

    derived = hashlib.scrypt(
        normalized.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def create_guest_token(event_id: str, secret: str, ttl_seconds: int = 3600) -> str:
    """Create a short-lived HS256 JWT scoped strictly to a single event_id."""
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": "guest",
        "event_id": event_id,
        "iat": now,
        "exp": now + ttl_seconds,
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def verify_guest_token(token: str, expected_event_id: str, secret: str) -> dict:
    """Verify HS256 guest JWT signature, expiration, and event_id binding."""
    parts = token.split(".")
    if len(parts) != 3:
        raise SecurityValidationError("Malformed guest token.")
    header_b64, payload_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    try:
        provided_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise SecurityValidationError("Invalid guest token encoding.") from exc

    if not hmac.compare_digest(provided_sig, expected_sig):
        raise SecurityValidationError("Invalid guest token signature.")

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception as exc:
        raise SecurityValidationError("Invalid guest token payload.") from exc

    if payload.get("sub") != "guest":
        raise SecurityValidationError("Invalid guest token subject.")
    if payload.get("event_id") != expected_event_id:
        raise SecurityValidationError("Guest token is not valid for this event.")
    if int(payload.get("exp", 0)) <= int(time.time()):
        raise SecurityValidationError("Guest session expired. Please re-enter PIN.")
    return payload


class PinRateLimiter:
    """Thread-safe sliding-window brute-force protector for 4-digit PIN checks."""

    def __init__(self, max_attempts: int = 5, window_seconds: int = 300) -> None:
        self._max_attempts = max_attempts
        self._window_seconds = window_seconds
        self._failures: Dict[Tuple[str, str], Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check_allowed(self, client_ip: str, event_id: str) -> None:
        """Raise RateLimitExceededError if failures in window reached limit."""
        now = time.monotonic()
        key = (client_ip, event_id)
        with self._lock:
            q = self._failures[key]
            while q and now - q[0] >= self._window_seconds:
                q.popleft()
            if len(q) >= self._max_attempts:
                retry_after = max(1, int(self._window_seconds - (now - q[0])))
                raise RateLimitExceededError(retry_after)

    def record_failure(self, client_ip: str, event_id: str) -> None:
        """Record a failed PIN attempt."""
        now = time.monotonic()
        key = (client_ip, event_id)
        with self._lock:
            q = self._failures[key]
            while q and now - q[0] >= self._window_seconds:
                q.popleft()
            q.append(now)

    def reset(self, client_ip: str, event_id: str) -> None:
        """Clear failure history after a successful PIN verification."""
        with self._lock:
            self._failures.pop((client_ip, event_id), None)
