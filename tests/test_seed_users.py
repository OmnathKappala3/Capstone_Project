from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base
from app.db.models import UserRow
from app.security import verify_password
from scripts.seed_users import seed_users, validate_demo_passwords


@pytest.fixture
def session_factory(
    tmp_path: Path,
) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(f"sqlite:///{tmp_path / 'seed-users-test.db'}")
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield factory
    engine.dispose()


def test_user_seed_is_idempotent_and_does_not_replace_passwords(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        assert seed_users(
            session,
            "private-admin-passphrase",
            "private-viewer-passphrase",
        ) == (2, 0)

    with session_factory.begin() as session:
        assert seed_users(
            session,
            "replacement-admin-passphrase",
            "replacement-viewer-passphrase",
        ) == (0, 2)
        users = session.scalars(select(UserRow).order_by(UserRow.username)).all()
        safe_profiles = [
            {
                "username": user.username,
                "role": user.role,
                "is_active": user.is_active,
            }
            for user in users
        ]
        assert len(users) == 2
        assert verify_password("private-admin-passphrase", users[0].hashed_password)
        assert verify_password(
            "private-viewer-passphrase", users[1].hashed_password
        )

    assert safe_profiles == [
        {"username": "admin", "role": "admin", "is_active": True},
        {"username": "viewer", "role": "viewer", "is_active": True},
    ]
    assert "hashed_password" not in safe_profiles[0]


@pytest.mark.parametrize(
    ("admin_password", "viewer_password"),
    [
        (None, "private-viewer-passphrase"),
        ("short", "private-viewer-passphrase"),
        ("private-same-passphrase", "private-same-passphrase"),
        ("replace-with-a-private-password", "private-viewer-passphrase"),
        ("A" * 129, "private-viewer-passphrase"),
    ],
)
def test_demo_seed_rejects_missing_weak_or_reused_passwords(
    admin_password: str | None,
    viewer_password: str,
) -> None:
    with pytest.raises(ValueError):
        validate_demo_passwords(admin_password, viewer_password)
