"""Tests for strict Admin allowlist, app_metadata role enforcement, and guarded signup."""

from types import SimpleNamespace
from typing import Any

from fastapi.testclient import TestClient

from app.api.deps import get_db_client, is_authorized_admin
from app.core.config import Settings
from app.core.rate_limit import limiter
from app.db.supabase_client import AdminUser
from app.main import create_app


class _FakeAuth:
    def __init__(self, user_obj: Any) -> None:
        self._user_obj = user_obj

    def get_user(self, _jwt_token: str) -> SimpleNamespace:
        return SimpleNamespace(user=self._user_obj)


class _FakeAuthClient:
    def __init__(self, user_obj: Any) -> None:
        self.auth = _FakeAuth(user_obj)


def _base_settings(**overrides: Any) -> Settings:
    params: dict[str, Any] = {
        "supabase_url": "https://example.supabase.co",
        "supabase_anon_key": "anon-key",
        "supabase_service_role_key": "service-role-key",
        "guest_pin_secret": "integration-test-secret-0123456789abcdef",
        "disable_background_worker": True,
        "skip_cv_preload": True,
    }
    params.update(overrides)
    return Settings(**params)


def test_admin_fails_closed_when_allowlist_and_role_missing() -> None:
    settings = _base_settings()
    random_user = AdminUser(
        id="11111111-1111-1111-1111-111111111111",
        email="random@example.com",
        app_metadata={},
    )
    assert is_authorized_admin(random_user, settings) is False


def test_admin_allows_allowlisted_email_case_insensitive_or_app_metadata_role() -> None:
    settings = _base_settings(
        admin_emails="Owner@Lumina.AI, studio@lumina.ai ",
        allowed_admin_emails="Backup@Lumina.AI",
    )
    assert settings.admin_email_allowlist == {
        "owner@lumina.ai",
        "studio@lumina.ai",
        "backup@lumina.ai",
    }

    allowlisted = AdminUser(id="u1", email="OWNER@lumina.ai", app_metadata={})
    role_admin = AdminUser(id="u2", email="other@example.com", app_metadata={"role": "admin"})
    roles_admin = AdminUser(
        id="u3", email="other@example.com", app_metadata={"roles": ["editor", "admin"]}
    )
    intruder = AdminUser(id="u4", email="intruder@gmail.com", app_metadata={"role": "viewer"})

    assert is_authorized_admin(allowlisted, settings) is True
    assert is_authorized_admin(role_admin, settings) is True
    assert is_authorized_admin(roles_admin, settings) is True
    assert is_authorized_admin(intruder, settings) is False


def test_admin_endpoints_reject_unauthorized_user_with_403() -> None:
    settings = _base_settings(admin_emails="approved@lumina.ai")
    app = create_app(settings_override=settings)
    limiter.reset()

    unauthorized_supa_user = SimpleNamespace(
        id="22222222-2222-2222-2222-222222222222",
        email="attacker@gmail.com",
        app_metadata={"role": "guest"},
        user_metadata={"role": "admin"},  # Untrusted client metadata must be ignored
    )
    app.dependency_overrides[get_db_client] = lambda: _FakeAuthClient(unauthorized_supa_user)

    with TestClient(app) as client:
        headers = {"Authorization": "Bearer valid-jwt-for-non-admin"}
        assert client.get("/api/v1/admin/session", headers=headers).status_code == 403
        assert client.get("/api/v1/events", headers=headers).status_code == 403
        assert (
            client.post(
                "/api/v1/events",
                headers=headers,
                json={"title": "Hack Event", "pin": "A7X9K2"},
            ).status_code
            == 403
        )


def test_admin_session_accepts_approved_admin_user() -> None:
    settings = _base_settings(admin_emails="approved@lumina.ai")
    app = create_app(settings_override=settings)
    limiter.reset()

    approved_supa_user = SimpleNamespace(
        id="33333333-3333-3333-3333-333333333333",
        email="Approved@Lumina.AI",
        app_metadata={},
    )
    app.dependency_overrides[get_db_client] = lambda: _FakeAuthClient(approved_supa_user)

    with TestClient(app) as client:
        res = client.get(
            "/api/v1/admin/session",
            headers={"Authorization": "Bearer valid-admin-jwt"},
        )
        assert res.status_code == 200
        assert res.json() == {
            "id": "33333333-3333-3333-3333-333333333333",
            "email": "Approved@Lumina.AI",
            "authorized": True,
        }


def test_check_signup_blocks_unapproved_emails_and_allows_allowlisted() -> None:
    settings = _base_settings(admin_emails="founder@lumina.ai")
    app = create_app(settings_override=settings)
    limiter.reset()

    with TestClient(app) as client:
        blocked = client.post(
            "/api/v1/admin/check-signup",
            json={"email": "random@gmail.com"},
        )
        assert blocked.status_code == 403
        assert "restricted" in blocked.json()["detail"].lower()

        allowed = client.post(
            "/api/v1/admin/check-signup",
            json={"email": "FOUNDER@Lumina.AI"},
        )
        assert allowed.status_code == 200
        assert allowed.json()["allowed"] is True
