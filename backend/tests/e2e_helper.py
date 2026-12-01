"""Temporary confirmed Supabase admin user provisioning & cleanup for live E2E."""

import argparse
import json
import sys
from pathlib import Path
from uuid import uuid4

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.db.supabase_client import get_supabase_client


def setup_e2e_admin() -> None:
    client = get_supabase_client()
    suffix = uuid4().hex[:10]
    email = f"e2e-admin-{suffix}@example.com"
    password = f"E2ePass!{suffix}"
    res = client.auth.admin.create_user(
        {"email": email, "password": password, "email_confirm": True}
    )
    user = getattr(res, "user", None)
    if not user:
        raise RuntimeError("Failed creating temporary E2E Supabase user.")
    print(json.dumps({"user_id": str(user.id), "email": email, "password": password}))


def cleanup_e2e_admin(user_id: str) -> None:
    settings = get_settings()
    client = get_supabase_client()
    events_resp = client.table("events").select("id").eq("owner_id", user_id).execute()
    events = list(getattr(events_resp, "data", None) or [])
    for ev in events:
        event_id = str(ev["id"])
        photos_resp = (
            client.table("photos").select("storage_path").eq("event_id", event_id).execute()
        )
        paths = [str(p["storage_path"]) for p in (getattr(photos_resp, "data", None) or [])]
        if paths:
            try:
                client.storage.from_(settings.supabase_storage_bucket).remove(paths)
            except Exception as exc:
                print(f"Warning removing storage paths: {exc}", file=sys.stderr)
        client.table("events").delete().eq("id", event_id).execute()

    client.auth.admin.delete_user(user_id)
    print(json.dumps({"cleaned_user_id": user_id, "deleted_events": len(events)}))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--cleanup", metavar="USER_ID", help="Clean up E2E events and user")
    args = parser.parse_args()
    if args.cleanup:
        cleanup_e2e_admin(args.cleanup)
    else:
        setup_e2e_admin()


if __name__ == "__main__":
    main()
