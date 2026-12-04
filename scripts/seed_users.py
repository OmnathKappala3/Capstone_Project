from __future__ import annotations

import os
from pathlib import Path
import sys

from dotenv import load_dotenv
from sqlalchemy import select
from sqlalchemy.orm import Session

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import Base, SessionLocal, engine
from app.db.models import UserRow
from app.security import hash_password

MINIMUM_PASSWORD_LENGTH = 12


def validate_demo_passwords(
    admin_password: str | None,
    viewer_password: str | None,
) -> tuple[str, str]:
    values = {
        "DEMO_ADMIN_PASSWORD": admin_password,
        "DEMO_VIEWER_PASSWORD": viewer_password,
    }
    for name, password in values.items():
        if (
            password is None
            or not password.strip()
            or password.lower().startswith("replace-")
            or len(password) < MINIMUM_PASSWORD_LENGTH
            or len(password) > 128
        ):
            raise ValueError(
                f"{name} must be replaced locally and contain between "
                f"{MINIMUM_PASSWORD_LENGTH} and 128 characters"
            )
    if admin_password is None or viewer_password is None:
        raise ValueError("Both demo passwords must be set locally")
    if admin_password == viewer_password:
        raise ValueError("Demo admin and viewer passwords must be different")
    return admin_password, viewer_password


def seed_users(
    session: Session,
    admin_password: str,
    viewer_password: str,
) -> tuple[int, int]:
    users = (
        ("admin", admin_password, "admin"),
        ("viewer", viewer_password, "viewer"),
    )
    inserted = 0
    skipped = 0
    for username, password, role in users:
        existing = session.scalar(
            select(UserRow).where(UserRow.username == username)
        )
        if existing is not None:
            skipped += 1
            continue
        session.add(
            UserRow(
                username=username,
                hashed_password=hash_password(password),
                role=role,
                is_active=True,
            )
        )
        inserted += 1
    session.flush()
    return inserted, skipped


def main() -> None:
    load_dotenv()
    try:
        admin_password, viewer_password = validate_demo_passwords(
            os.getenv("DEMO_ADMIN_PASSWORD"),
            os.getenv("DEMO_VIEWER_PASSWORD"),
        )
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    Base.metadata.create_all(bind=engine)
    with SessionLocal.begin() as session:
        inserted, skipped = seed_users(session, admin_password, viewer_password)
    print(f"User seed complete: inserted={inserted}, skipped={skipped}")


if __name__ == "__main__":
    main()
