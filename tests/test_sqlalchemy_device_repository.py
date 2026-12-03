from collections.abc import Iterator
from datetime import datetime, timezone
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base, create_session_dependency
from app.db.models import AlertRow, DeviceRow
from app.models import AlertResponse, DeviceCreate
from app.repositories.sqlalchemy_device_repository import SQLAlchemyDeviceRepository
from app.services.device_service import (
    DeviceAlreadyExistsError,
    DeviceNotFoundError,
    DeviceService,
)


@pytest.fixture
def session_factory(
    tmp_path: Path,
) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield factory
    engine.dispose()


def make_device() -> DeviceCreate:
    return DeviceCreate(
        device_id="RTR-101",
        name="Branch Router",
        device_type="router",
        ip_address="192.168.10.1",
        status="online",
    )


def test_create_read_update_summary_and_cross_session_persistence(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        service = DeviceService(SQLAlchemyDeviceRepository(session))
        registered = service.register(make_device())
        assert service.get("RTR-101") == registered
        updated = service.update_status("RTR-101", "offline")
        summary = service.get_device_summary()

        assert updated.status == "offline"
        assert summary.total_devices == 1
        assert summary.online_count == 0
        assert summary.offline_count == 1
        assert summary.device_types == ["router"]
        assert len(service.list_alerts()) == 1

    with session_factory() as session:
        service = DeviceService(SQLAlchemyDeviceRepository(session))
        assert service.get("RTR-101").status == "offline"
        assert len(service.list_alerts()) == 1


def test_duplicate_and_missing_device_errors(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        service = DeviceService(SQLAlchemyDeviceRepository(session))
        service.register(make_device())
        with pytest.raises(DeviceAlreadyExistsError):
            service.register(make_device())
        with pytest.raises(DeviceNotFoundError):
            service.get("UNKNOWN")


def test_repeated_offline_status_creates_only_one_alert(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        service = DeviceService(SQLAlchemyDeviceRepository(session))
        service.register(make_device())
        service.update_status("RTR-101", "offline")
        service.update_status("RTR-101", "offline")
        assert len(service.list_alerts()) == 1


def test_failed_unit_of_work_rolls_back_status_and_alert(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        SQLAlchemyDeviceRepository(session).add_device(make_device())

    dependency = create_session_dependency(session_factory)()
    session = next(dependency)
    repository = SQLAlchemyDeviceRepository(session)
    repository.update_status("RTR-101", "offline")
    repository.save_alert(
        AlertResponse(
            device_id="RTR-101",
            message="Device RTR-101 changed from online to offline.",
            timestamp=datetime.now(timezone.utc),
        )
    )

    with pytest.raises(RuntimeError, match="injected failure"):
        dependency.throw(RuntimeError("injected failure"))

    with session_factory() as verification_session:
        device = verification_session.get(DeviceRow, "RTR-101")
        alerts = verification_session.scalars(select(AlertRow)).all()
        assert device is not None and device.status == "online"
        assert alerts == []
