"""CLI tool to grant, revoke, and list admin roles (`user_roles`).

Usage:
    ADMIN_CLI_TOKEN=<token> python scripts/grant_admin.py --token <token> grant <email> <role>
    ADMIN_CLI_TOKEN=<token> python scripts/grant_admin.py --token <token> revoke <email> <role>
    ADMIN_CLI_TOKEN=<token> python scripts/grant_admin.py --token <token> list <email>

Exit codes:
    0: Success
    2: Missing/invalid ADMIN_CLI_TOKEN or invalid role / CLI arguments
    3: Target user email not found
"""

import argparse
import hmac
import os
import sys
from pathlib import Path
from typing import List, Optional

# Ensure `backend/` is on sys.path when executed as `python scripts/grant_admin.py`
_BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from app.core.database import SessionLocal
from app.core.roles import ROLES
from app.models.admin_role import UserRole
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role, revoke_role


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="grant_admin",
        description="Bootstrap and manage admin roles via CLI.",
    )
    parser.add_argument("--token", required=True, help="CLI authorization token (must match ADMIN_CLI_TOKEN)")
    sub = parser.add_subparsers(dest="command", required=True)

    p_grant = sub.add_parser("grant", help="Grant a role to a user")
    p_grant.add_argument("email", help="User email")
    p_grant.add_argument("role", help="Role name")

    p_revoke = sub.add_parser("revoke", help="Revoke a role from a user")
    p_revoke.add_argument("email", help="User email")
    p_revoke.add_argument("role", help="Role name")

    p_list = sub.add_parser("list", help="List active roles for a user")
    p_list.add_argument("email", help="User email")

    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = _build_parser()
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 2

    env_token = os.environ.get("ADMIN_CLI_TOKEN", "")
    if not env_token or not hmac.compare_digest(env_token, args.token):
        print("Error: CLI token missing or invalid.", file=sys.stderr)
        return 2

    if args.command in ("grant", "revoke") and args.role not in ROLES:
        print("Error: Role is not in allowed ROLES.", file=sys.stderr)
        return 2

    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, args.email)
        if not user:
            print("Error: User not found.", file=sys.stderr)
            return 3

        if args.command == "grant":
            grant_role(db, None, user.id, args.role)
            print(f"OK: granted {args.role}")
            return 0

        if args.command == "revoke":
            revoked = revoke_role(db, None, user.id, args.role)
            if revoked is None:
                print(f"OK: role {args.role} was not active")
            else:
                print(f"OK: revoked {args.role}")
            return 0

        if args.command == "list":
            rows = (
                db.query(UserRole)
                .filter(UserRole.user_id == user.id, UserRole.revoked_at.is_(None))
                .order_by(UserRole.role.asc())
                .all()
            )
            if not rows:
                print("(no active roles)")
            else:
                for row in rows:
                    ts = row.granted_at.isoformat() if row.granted_at else ""
                    print(f"{row.role}\t{ts}")
            return 0
    finally:
        db.close()

    return 2


if __name__ == "__main__":
    raise SystemExit(main())
