import pytest
import asyncio

from app.models import DeviceCreate, DeviceStatus
from app.repositories.device_repository import InMemoryDeviceRepository
from app.services.probe import simulate_device_probe
from app.services.device_service import (
    DeviceAlreadyExistsError,
    DeviceNotFoundError,
    DeviceService,
)


@pytest.fixture
def service() -> DeviceService:
    repository = InMemoryDeviceRepository()
    return DeviceService(repository)


def make_device(
    device_id: str = "RTR-101", status: DeviceStatus = "online"
) -> DeviceCreate:
    return DeviceCreate(
        device_id=device_id,
        name="Branch Router",
        device_type="router",
        ip_address="192.168.10.1",
        status=status,
    )


def test_register_device(service: DeviceService) -> None:
    registered = service.register(make_device())

    assert registered.device_id == "RTR-101"
    assert registered.status == "online"
    assert service.list() == [registered]


def test_duplicate_registration_raises_error(service: DeviceService) -> None:
    service.register(make_device())

    with pytest.raises(DeviceAlreadyExistsError):
        service.register(make_device())


def test_missing_device_raises_error(service: DeviceService) -> None:
    with pytest.raises(DeviceNotFoundError):
        service.get("UNKNOWN")


def test_initial_offline_registration_does_not_create_alert(
    service: DeviceService,
) -> None:
    service.register(make_device(status="offline"))

    assert service.list_alerts() == []


def test_online_to_offline_creates_one_alert(service: DeviceService) -> None:
    service.register(make_device())

    updated = service.update_status("RTR-101", "offline")
    alerts = service.list_alerts()

    assert updated.status == "offline"
    assert len(alerts) == 1
    assert alerts[0].device_id == "RTR-101"
    assert "offline" in alerts[0].message
    assert alerts[0].timestamp.tzinfo is not None


def test_repeated_offline_update_does_not_create_another_alert(
    service: DeviceService,
) -> None:
    service.register(make_device())

    service.update_status("RTR-101", "offline")
    service.update_status("RTR-101", "offline")

    assert len(service.list_alerts()) == 1


def test_empty_device_summary(service: DeviceService) -> None:
    assert service.get_device_summary().model_dump() == {
        "total_devices": 0,
        "online_count": 0,
        "offline_count": 0,
        "device_types": [],
    }


def test_populated_summary_has_unique_sorted_device_types(
    service: DeviceService,
) -> None:
    service.register(make_device("RTR-101", "online"))
    service.register(
        DeviceCreate(
            device_id="SW-102",
            name="Floor Switch",
            device_type="switch",
            ip_address="192.168.10.2",
            status="online",
        )
    )
    service.register(
        DeviceCreate(
            device_id="RTR-103",
            name="Backup Router",
            device_type="router",
            ip_address="192.168.10.3",
            status="offline",
        )
    )

    summary = service.get_device_summary()

    assert summary.total_devices == 3
    assert summary.online_count == 2
    assert summary.offline_count == 1
    assert summary.device_types == ["router", "switch"]


def test_simulate_device_probe() -> None:
    result = asyncio.run(simulate_device_probe("RTR-101"))

    assert result["device_id"] == "RTR-101"
    assert result["reachable"] is True
    assert result["simulated"] is True
