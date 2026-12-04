from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.auth import get_current_user
from app.db.database import Base, create_session_dependency
from app.db.models import AlertRow, DeviceRow
from app.main import app
from app.routes import analytics as analytics_routes


@pytest.fixture
def session_factory(tmp_path: Path) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'analytics-test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield factory
    engine.dispose()


@pytest.fixture
def client(
    session_factory: sessionmaker[Session],
    admin_user_dependency: object,
) -> Iterator[TestClient]:
    app.dependency_overrides[analytics_routes.get_session] = (
        create_session_dependency(session_factory)
    )
    app.dependency_overrides[get_current_user] = admin_user_dependency
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def add_devices_and_alerts(
    session_factory: sessionmaker[Session],
    devices: list[DeviceRow],
    alerts: list[AlertRow],
) -> None:
    with session_factory.begin() as session:
        session.add_all([*devices, *alerts])


def make_device(
    device_id: str, device_type: str, status: str, name: str | None = None
) -> DeviceRow:
    return DeviceRow(
        device_id=device_id,
        name=name or device_id,
        device_type=device_type,
        ip_address="192.0.2.1",
        status=status,
    )


def make_alert(
    device_id: str,
    message: str,
    timestamp: datetime,
) -> AlertRow:
    return AlertRow(device_id=device_id, message=message, timestamp=timestamp)


def test_analytics_aggregates_devices_and_alerts(
    client: TestClient,
    session_factory: sessionmaker[Session],
) -> None:
    timestamp = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)
    add_devices_and_alerts(
        session_factory,
        [
            make_device("RTR-1", "router", "online", "Core router"),
            make_device("RTR-2", "router", "offline", "Branch router"),
            make_device("SW-1", "switch", "online"),
            make_device("SRV-1", "server", "offline"),
        ],
        [
            make_alert("RTR-1", "First event", timestamp),
            make_alert("RTR-1", "Second event", timestamp),
            make_alert("RTR-2", "Branch event", timestamp),
        ],
    )

    response = client.get("/analytics/devices")

    assert response.status_code == 200
    result = response.json()
    assert (result["total_devices"], result["online_count"], result["offline_count"]) == (
        4,
        2,
        2,
    )
    assert result["device_type_breakdown"] == [
        {
            "device_type": "router",
            "total_count": 2,
            "online_count": 1,
            "offline_count": 1,
        },
        {
            "device_type": "server",
            "total_count": 1,
            "online_count": 0,
            "offline_count": 1,
        },
        {
            "device_type": "switch",
            "total_count": 1,
            "online_count": 1,
            "offline_count": 0,
        },
    ]
    assert result["total_alerts"] == 3
    assert {
        row["device_id"]: row["alert_count"]
        for row in result["alert_counts_by_device"]
    } == {"RTR-1": 2, "RTR-2": 1, "SW-1": 0, "SRV-1": 0}
    assert result["repeated_alert_device_count"] == 1
    assert result["repeated_alert_devices"] == [
        {
            "device_id": "RTR-1",
            "device_name": "Core router",
            "alert_count": 2,
        }
    ]


def test_latest_alerts_use_latest_timestamp_and_id_as_tiebreaker(
    client: TestClient,
    session_factory: sessionmaker[Session],
) -> None:
    earlier = datetime(2026, 12, 4, 10, tzinfo=timezone.utc)
    latest = datetime(2026, 12, 4, 11, tzinfo=timezone.utc)
    add_devices_and_alerts(
        session_factory,
        [
            make_device("RTR-1", "router", "online"),
            make_device("SW-1", "switch", "offline"),
        ],
        [
            make_alert("RTR-1", "Older", earlier),
            make_alert("RTR-1", "Latest, first insert", latest),
            make_alert("RTR-1", "Latest, tie winner", latest),
            make_alert("SW-1", "Other device", earlier),
        ],
    )

    result = client.get("/analytics/devices").json()

    assert [alert["message"] for alert in result["latest_alerts"]] == [
        "Latest, tie winner",
        "Other device",
    ]
    serialized_timestamp = result["latest_alerts"][0]["timestamp"].replace(
        "Z", "+00:00"
    )
    assert datetime.fromisoformat(serialized_timestamp) == latest


def test_latest_alert_list_is_capped_at_five_devices(
    client: TestClient,
    session_factory: sessionmaker[Session],
) -> None:
    timestamp = datetime(2026, 12, 4, tzinfo=timezone.utc)
    devices = [
        make_device(f"DEV-{index}", "server", "online")
        for index in range(6)
    ]
    alerts = [
        make_alert(
            device.device_id,
            f"Alert {index}",
            timestamp.replace(minute=index),
        )
        for index, device in enumerate(devices)
    ]
    add_devices_and_alerts(session_factory, devices, alerts)

    result = client.get("/analytics/devices").json()

    assert [alert["device_id"] for alert in result["latest_alerts"]] == [
        "DEV-5",
        "DEV-4",
        "DEV-3",
        "DEV-2",
        "DEV-1",
    ]


def test_empty_database_returns_zeroes_and_empty_collections(
    client: TestClient,
) -> None:
    response = client.get("/analytics/devices")

    assert response.status_code == 200
    assert response.json() == {
        "total_devices": 0,
        "online_count": 0,
        "offline_count": 0,
        "device_type_breakdown": [],
        "total_alerts": 0,
        "alert_counts_by_device": [],
        "repeated_alert_devices": [],
        "repeated_alert_device_count": 0,
        "latest_alerts": [],
    }


def test_orphan_alerts_are_counted_but_not_attached_to_devices(
    client: TestClient,
    session_factory: sessionmaker[Session],
) -> None:
    add_devices_and_alerts(
        session_factory,
        [],
        [
            make_alert(
                "DELETED-DEVICE",
                "Orphaned record",
                datetime(2026, 12, 4, tzinfo=timezone.utc),
            )
        ],
    )

    result = client.get("/analytics/devices").json()

    assert result["total_alerts"] == 1
    assert result["alert_counts_by_device"] == []
    assert result["repeated_alert_devices"] == []
    assert result["latest_alerts"] == []


def test_endpoint_is_read_only_and_returns_request_id(client: TestClient) -> None:
    response = client.get(
        "/analytics/devices",
        headers={"X-Request-ID": "analytics-test-1"},
    )

    assert response.status_code == 200
    assert response.headers["X-Request-ID"] == "analytics-test-1"
    assert client.post("/analytics/devices").status_code == 405
