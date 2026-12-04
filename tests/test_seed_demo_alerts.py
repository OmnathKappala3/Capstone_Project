from collections.abc import Iterator
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base
from app.db.models import AlertRow, DeviceRow
from scripts.seed_demo_alerts import (
    DEMO_ALERT_PREFIX,
    cleanup_demo_alerts,
    seed_demo_alerts,
)


@pytest.fixture
def session_factory(tmp_path: Path) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(f"sqlite:///{tmp_path / 'demo-alerts-test.db'}")
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield factory
    engine.dispose()


def add_devices(session_factory: sessionmaker[Session], count: int) -> None:
    with session_factory.begin() as session:
        session.add_all(
            [
                DeviceRow(
                    device_id=f"DEV-{index}",
                    name=f"Device {index}",
                    device_type="router",
                    ip_address=f"192.0.2.{index + 1}",
                    status="online",
                )
                for index in range(count)
            ]
        )


def test_seed_is_idempotent_and_does_not_change_devices(
    session_factory: sessionmaker[Session],
) -> None:
    add_devices(session_factory, 3)

    with session_factory.begin() as session:
        original_devices = [
            (row.device_id, row.name, row.device_type, row.ip_address, row.status)
            for row in session.scalars(
                select(DeviceRow).order_by(DeviceRow.device_id)
            ).all()
        ]
        assert seed_demo_alerts(session) == (4, 0)

    with session_factory.begin() as session:
        assert seed_demo_alerts(session) == (0, 4)
        alerts = session.scalars(select(AlertRow)).all()
        devices = session.scalars(
            select(DeviceRow).order_by(DeviceRow.device_id)
        ).all()

    assert len(alerts) == 4
    assert sum(alert.device_id == "DEV-0" for alert in alerts) == 2
    assert all(alert.message.startswith(DEMO_ALERT_PREFIX) for alert in alerts)
    assert [
        (row.device_id, row.name, row.device_type, row.ip_address, row.status)
        for row in devices
    ] == original_devices


def test_seed_without_devices_is_a_no_op(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        assert seed_demo_alerts(session) == (0, 0)
        assert session.scalars(select(AlertRow)).all() == []


def test_seed_with_one_device_still_creates_a_repeated_alert_case(
    session_factory: sessionmaker[Session],
) -> None:
    add_devices(session_factory, 1)

    with session_factory.begin() as session:
        assert seed_demo_alerts(session) == (2, 0)
        seeded_alerts = session.scalars(select(AlertRow)).all()

    assert len(seeded_alerts) == 2
    assert {alert.device_id for alert in seeded_alerts} == {"DEV-0"}


def test_cleanup_removes_only_marked_demo_alerts(
    session_factory: sessionmaker[Session],
) -> None:
    add_devices(session_factory, 1)
    with session_factory.begin() as session:
        session.add_all(
            [
                AlertRow(
                    device_id="DEV-0",
                    message=f"{DEMO_ALERT_PREFIX} key=owned",
                    timestamp=datetime.now(),
                ),
                AlertRow(
                    device_id="DEV-0",
                    message="Existing production alert",
                    timestamp=datetime.now(),
                ),
                AlertRow(
                    device_id="DEV-0",
                    message="[DEMO][OTHER-HANDSON] keep",
                    timestamp=datetime.now(),
                ),
            ]
        )

    with session_factory.begin() as session:
        assert cleanup_demo_alerts(session) == 1
        remaining_messages = session.scalars(
            select(AlertRow.message).order_by(AlertRow.id)
        ).all()

    assert remaining_messages == [
        "Existing production alert",
        "[DEMO][OTHER-HANDSON] keep",
    ]
