"""Unit tests for PIN hashing, guest JWTs, and PIN brute-force rate limiting."""

import time

import pytest

from app.core.security import (
    PinRateLimiter,
    RateLimitExceededError,
    SecurityValidationError,
    create_guest_token,
    hash_pin,
    validate_pin_format,
    verify_guest_token,
    verify_pin,
)


def test_pin_hashing_and_verification() -> None:
    hashed = hash_pin("ab48z9")
    assert hashed.startswith("scrypt$")
    assert "AB48Z9" not in hashed
    assert verify_pin("AB48Z9", hashed) is True
    assert verify_pin("ab48z9", hashed) is True
    assert verify_pin("000000", hashed) is False
    assert verify_pin("ab48z0", hashed) is False


@pytest.mark.parametrize("bad_pin", ["", "1234", "12345", "1234567", "AB12$9", " 1234 "])
def test_invalid_pin_format_rejected(bad_pin: str) -> None:
    with pytest.raises(SecurityValidationError):
        validate_pin_format(bad_pin)


def test_guest_token_roundtrip_and_event_isolation() -> None:
    secret = "unit-test-secret-0123456789abcdef"
    event_a = "11111111-1111-1111-1111-111111111111"
    event_b = "22222222-2222-2222-2222-222222222222"

    token = create_guest_token(event_id=event_a, secret=secret, ttl_seconds=60)
    payload = verify_guest_token(token, expected_event_id=event_a, secret=secret)
    assert payload["event_id"] == event_a

    with pytest.raises(SecurityValidationError, match="not valid for this event"):
        verify_guest_token(token, expected_event_id=event_b, secret=secret)

    with pytest.raises(SecurityValidationError, match="signature"):
        verify_guest_token(token + "x", expected_event_id=event_a, secret=secret)


def test_guest_token_expiration() -> None:
    secret = "unit-test-secret-0123456789abcdef"
    event_id = "11111111-1111-1111-1111-111111111111"
    token = create_guest_token(event_id=event_id, secret=secret, ttl_seconds=-1)
    time.sleep(0.01)
    with pytest.raises(SecurityValidationError, match="expired"):
        verify_guest_token(token, expected_event_id=event_id, secret=secret)


def test_pin_rate_limiter_blocks_after_five_failures_and_resets() -> None:
    limiter = PinRateLimiter(max_attempts=5, window_seconds=300)
    ip = "127.0.0.1"
    event_id = "11111111-1111-1111-1111-111111111111"

    for _ in range(5):
        limiter.check_allowed(ip, event_id)
        limiter.record_failure(ip, event_id)

    with pytest.raises(RateLimitExceededError) as exc_info:
        limiter.check_allowed(ip, event_id)
    assert exc_info.value.retry_after_seconds > 0

    limiter.reset(ip, event_id)
    limiter.check_allowed(ip, event_id)
