from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth import get_current_user
from app.db.database import Base, create_session_dependency
from app.main import app
from app.routes import devices as device_routes


@pytest.fixture
def client(
    tmp_path: Path,
    admin_user_dependency: object,
) -> Iterator[TestClient]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'device-listing.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    app.dependency_overrides[device_routes.get_session] = (
        create_session_dependency(factory)
    )
    app.dependency_overrides[get_current_user] = admin_user_dependency

    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _register_device(
    client: TestClient,
    device_id: str,
    name: str,
    device_type: str,
    status: str,
    ip_address: str,
) -> None:
    response = client.post(
        "/devices",
        json={
            "device_id": device_id,
            "name": name,
            "device_type": device_type,
            "ip_address": ip_address,
            "status": status,
        },
    )
    assert response.status_code == 201


def test_list_filters_and_deterministic_pagination(client: TestClient) -> None:
    _register_device(
        client, "RTR-Z", "Cisco Core Router", "router", "offline", "192.168.10.1"
    )
    _register_device(
        client, "SW-A", "Cisco Access Switch", "switch", "online", "192.168.10.2"
    )
    _register_device(
        client, "RTR-M", "Branch Router", "router", "online", "192.168.10.3"
    )

    all_devices = client.get("/devices")
    assert [device["device_id"] for device in all_devices.json()] == [
        "RTR-M",
        "RTR-Z",
        "SW-A",
    ]

    assert [
        device["device_id"]
        for device in client.get("/devices?status=offline").json()
    ] == ["RTR-Z"]
    assert [
        device["device_id"]
        for device in client.get("/devices?device_type=router").json()
    ] == ["RTR-M", "RTR-Z"]
    assert [
        device["device_id"]
        for device in client.get("/devices?search=cIsCo").json()
    ] == ["RTR-Z", "SW-A"]

    assert [
        device["device_id"]
        for device in client.get("/devices?limit=1&offset=1").json()
    ] == ["RTR-Z"]
    assert [
        device["device_id"]
        for device in client.get("/devices?offset=1").json()
    ] == ["RTR-Z", "SW-A"]
    assert client.get("/devices?limit=5&offset=100").json() == []
    assert client.get("/devices?search=%25").json() == []


def test_offset_without_limit_uses_configured_default_page_size(
    client: TestClient,
) -> None:
    for index in range(22):
        _register_device(
            client,
            f"DEV-{index:02}",
            f"Device {index:02}",
            "server",
            "online",
            f"10.0.0.{index + 1}",
        )

    first_page = client.get("/devices?offset=0").json()
    second_page = client.get("/devices?offset=20").json()

    assert len(first_page) == 20
    assert [device["device_id"] for device in first_page] == [
        f"DEV-{index:02}" for index in range(20)
    ]
    assert [device["device_id"] for device in second_page] == [
        "DEV-20",
        "DEV-21",
    ]


@pytest.mark.parametrize(
    "query",
    [
        "limit=0",
        "limit=101",
        "offset=-1",
        "limit=invalid",
        "status=degraded",
        "device_type=firewall",
        f"search={'x' * 101}",
    ],
)
def test_invalid_list_query_returns_422_with_request_id(
    client: TestClient, query: str
) -> None:
    response = client.get(f"/devices?{query}")

    assert response.status_code == 422
    assert response.headers["X-Request-ID"]
