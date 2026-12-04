from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.config import JWT_ALGORITHM, JWT_SECRET_KEY
from app.db.database import Base, create_session_dependency, get_session
from app.db.models import DeviceRow, UserRow
from app.main import app
from app.security import create_access_token, hash_password, verify_password


@pytest.fixture
def auth_context(
    tmp_path: Path,
) -> Iterator[tuple[TestClient, sessionmaker[Session]]]:
    app.dependency_overrides.clear()
    test_engine = create_engine(
        f"sqlite:///{tmp_path / 'auth-test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=test_engine)
    factory = sessionmaker(
        bind=test_engine,
        autoflush=False,
        expire_on_commit=False,
    )
    app.dependency_overrides[get_session] = create_session_dependency(factory)
    try:
        yield TestClient(app), factory
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


def create_user(
    factory: sessionmaker[Session],
    username: str,
    password: str,
    role: str,
    *,
    active: bool = True,
) -> int:
    with factory.begin() as session:
        user = UserRow(
            username=username,
            hashed_password=hash_password(password),
            role=role,
            is_active=active,
        )
        session.add(user)
        session.flush()
        return user.id


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def login(client: TestClient, username: str, password: str) -> str:
    response = client.post(
        "/auth/login",
        json={"username": username, "password": password},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


@pytest.mark.parametrize(
    "path",
    [
        "/devices",
        "/devices/summary",
        "/devices/unknown",
        "/devices/unknown/probe",
        "/alerts",
        "/analytics/devices",
    ],
)
def test_data_routes_reject_missing_bearer_token(
    auth_context: tuple[TestClient, sessionmaker[Session]],
    path: str,
) -> None:
    client, _ = auth_context

    response = client.get(path)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_health_and_local_docs_remain_public(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = auth_context

    assert client.get("/health").status_code == 200
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200


def test_login_is_generic_and_profile_never_exposes_hash(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, factory = auth_context
    create_user(factory, "admin", "test-admin-passphrase", "admin")

    valid = client.post(
        "/auth/login",
        json={"username": " admin ", "password": "test-admin-passphrase"},
    )
    invalid_password = client.post(
        "/auth/login",
        json={"username": "admin", "password": "wrong-passphrase"},
    )
    unknown_user = client.post(
        "/auth/login",
        json={"username": "unknown", "password": "wrong-passphrase"},
    )

    assert valid.status_code == 200
    assert valid.json()["token_type"] == "bearer"
    assert valid.json()["expires_in"] == 1800
    assert invalid_password.status_code == unknown_user.status_code == 401
    assert invalid_password.json() == unknown_user.json()
    assert invalid_password.headers["WWW-Authenticate"] == "Bearer"

    profile = client.get("/auth/me", headers=bearer(valid.json()["access_token"]))
    assert profile.status_code == 200
    assert profile.json()["username"] == "admin"
    assert profile.json()["role"] == "admin"
    assert "hashed_password" not in profile.json()
    assert "password" not in profile.json()
    profile_timestamp = profile.json()["created_at"].replace("Z", "+00:00")
    assert datetime.fromisoformat(profile_timestamp).utcoffset() == timedelta(0)

    with factory() as session:
        stored_hash = session.scalar(
            select(UserRow.hashed_password).where(UserRow.username == "admin")
        )
    assert stored_hash != "test-admin-passphrase"
    assert stored_hash.startswith("$argon2")


def test_invalid_expired_tampered_and_incomplete_tokens_are_401(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, factory = auth_context
    user_id = create_user(factory, "viewer", "test-viewer-passphrase", "viewer")
    now = datetime.now(timezone.utc)
    expired = jwt.encode(
        {
            "sub": str(user_id),
            "iat": now - timedelta(minutes=2),
            "exp": now - timedelta(minutes=1),
        },
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )
    missing_iat = jwt.encode(
        {"sub": str(user_id), "exp": now + timedelta(minutes=5)},
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )
    valid = create_access_token(str(user_id))
    tampered = f"{valid[:-1]}{'A' if valid[-1] != 'A' else 'B'}"

    for token in ("not-a-jwt", expired, tampered, missing_iat):
        response = client.get("/auth/me", headers=bearer(token))
        assert response.status_code == 401
        assert response.headers["WWW-Authenticate"] == "Bearer"


def test_inactive_and_deleted_accounts_invalidate_existing_tokens(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, factory = auth_context
    inactive_id = create_user(
        factory,
        "inactive",
        "test-inactive-passphrase",
        "viewer",
        active=False,
    )
    deleted_id = create_user(
        factory,
        "deleted",
        "test-deleted-passphrase",
        "viewer",
    )

    inactive_login = client.post(
        "/auth/login",
        json={"username": "inactive", "password": "test-inactive-passphrase"},
    )
    assert inactive_login.status_code == 401
    inactive_token = create_access_token(str(inactive_id))
    deleted_token = create_access_token(str(deleted_id))

    with factory.begin() as session:
        session.get(UserRow, inactive_id).is_active = False
        session.delete(session.get(UserRow, deleted_id))

    assert client.get("/auth/me", headers=bearer(inactive_token)).status_code == 401
    assert client.get("/auth/me", headers=bearer(deleted_token)).status_code == 401


def test_role_matrix_allows_viewer_reads_and_admin_writes(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, factory = auth_context
    create_user(factory, "admin", "test-admin-passphrase", "admin")
    create_user(factory, "viewer", "test-viewer-passphrase", "viewer")
    admin_headers = bearer(login(client, "admin", "test-admin-passphrase"))
    viewer_headers = bearer(login(client, "viewer", "test-viewer-passphrase"))
    device_payload = {
        "device_id": "RTR-SECURE",
        "name": "Secure Test Router",
        "device_type": "router",
        "ip_address": "192.0.2.15",
        "status": "online",
    }

    assert client.get("/devices", headers=viewer_headers).status_code == 200
    assert client.get("/alerts", headers=viewer_headers).status_code == 200
    assert client.get("/analytics/devices", headers=viewer_headers).status_code == 200
    assert client.post(
        "/devices", json=device_payload, headers=viewer_headers
    ).status_code == 403
    assert client.post(
        "/devices", json=device_payload, headers=admin_headers
    ).status_code == 201
    assert client.patch(
        "/devices/RTR-SECURE/status",
        json={"status": "offline"},
        headers=admin_headers,
    ).status_code == 200
    assert client.patch(
        "/devices/RTR-SECURE/status",
        json={"status": "online"},
        headers=viewer_headers,
    ).status_code == 403

    with factory() as session:
        device = session.get(DeviceRow, "RTR-SECURE")
    assert device is not None
    assert device.status == "offline"


def test_roles_are_rechecked_from_database_for_each_request(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, factory = auth_context
    user_id = create_user(factory, "role-change", "test-role-passphrase", "admin")
    token = create_access_token(str(user_id))
    device_payload = {
        "device_id": "RTR-ROLE",
        "name": "Role Change Router",
        "device_type": "router",
        "ip_address": "192.0.2.16",
    }

    with factory.begin() as session:
        session.get(UserRow, user_id).role = "viewer"

    response = client.post("/devices", json=device_payload, headers=bearer(token))
    assert response.status_code == 403


def test_validation_security_headers_and_cors(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, factory = auth_context
    create_user(factory, "admin", "test-admin-passphrase", "admin")
    headers = bearer(login(client, "admin", "test-admin-passphrase"))

    invalid = client.post(
        "/devices",
        json={
            "device_id": "   ",
            "name": "   ",
            "device_type": "router",
            "ip_address": "192.0.2.20",
        },
        headers=headers,
    )
    assert invalid.status_code == 422
    oversized = client.post(
        "/devices",
        json={
            "device_id": "D" * 65,
            "name": "Valid name",
            "device_type": "router",
            "ip_address": "192.0.2.20",
        },
        headers=headers,
    )
    assert oversized.status_code == 422

    health = client.get("/health")
    assert health.headers["X-Content-Type-Options"] == "nosniff"
    assert health.headers["X-Frame-Options"] == "DENY"
    assert (
        health.headers["Referrer-Policy"]
        == "strict-origin-when-cross-origin"
    )
    unauthorized = client.get("/devices")
    assert unauthorized.headers["X-Content-Type-Options"] == "nosniff"
    assert unauthorized.headers["X-Frame-Options"] == "DENY"

    allowed = client.options(
        "/devices",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["Access-Control-Allow-Origin"] == "http://localhost:5173"
    assert "authorization" in allowed.headers["Access-Control-Allow-Headers"].lower()

    blocked = client.options(
        "/devices",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "Access-Control-Allow-Origin" not in blocked.headers


def test_malformed_password_hash_fails_closed() -> None:
    assert verify_password("any-password", "not-an-argon-hash") is False


def test_username_and_role_database_constraints(
    auth_context: tuple[TestClient, sessionmaker[Session]],
) -> None:
    _, factory = auth_context
    with factory.begin() as session:
        session.add(
            UserRow(
                username="unique-user",
                hashed_password=hash_password("test-unique-passphrase"),
                role="admin",
            )
        )

    with pytest.raises(IntegrityError):
        with factory.begin() as session:
            session.add(
                UserRow(
                    username="unique-user",
                    hashed_password=hash_password("test-other-passphrase"),
                    role="viewer",
                )
            )

    with pytest.raises(IntegrityError):
        with factory.begin() as session:
            session.add(
                UserRow(
                    username="invalid-role",
                    hashed_password=hash_password("test-other-passphrase"),
                    role="operator",
                )
            )
