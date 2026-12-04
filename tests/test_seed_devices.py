from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base
from app.db.models import DeviceRow
from scripts.seed_devices import SEED_DEVICES, seed_devices


@pytest.fixture
def session_factory(
    tmp_path: Path,
) -> Iterator[sessionmaker[Session]]:
    engine = create_engine(f"sqlite:///{tmp_path / 'seed-test.db'}")
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    yield factory
    engine.dispose()


def test_seed_is_repeatable_and_preserves_exact_dataset(
    session_factory: sessionmaker[Session],
) -> None:
    with session_factory.begin() as session:
        assert seed_devices(session) == (15, 0)

    with session_factory.begin() as session:
        assert seed_devices(session) == (0, 15)
        rows = session.scalars(select(DeviceRow)).all()

    assert len(rows) == 15
    assert {row.name for row in rows} == {
        device.name for device in SEED_DEVICES
    }
    assert sum(row.status == "online" for row in rows) == 11
    assert sum(row.status == "offline" for row in rows) == 4
    assert len({row.ip_address for row in rows}) == 15


def test_seed_skips_name_ip_and_id_collisions_without_overwriting(
    session_factory: sessionmaker[Session],
) -> None:
    first, second = SEED_DEVICES[:2]
    with session_factory.begin() as session:
        preserved_by_ip = DeviceRow(
            device_id="legacy-uuid-ip",
            name="Unrelated Router",
            device_type="router",
            ip_address=first.ip_address,
            status="offline",
        )
        preserved_by_id = DeviceRow(
            device_id=second.device_id,
            name="Unrelated Server",
            device_type="server",
            ip_address="172.16.99.99",
            status="online",
        )
        session.add_all([preserved_by_ip, preserved_by_id])
        session.flush()

        assert seed_devices(session) == (13, 2)

        assert session.get(DeviceRow, preserved_by_ip.device_id).name == (
            "Unrelated Router"
        )
        assert session.get(DeviceRow, preserved_by_id.device_id).ip_address == (
            "172.16.99.99"
        )

    with session_factory.begin() as session:
        assert seed_devices(session) == (0, 15)
        assert len(session.scalars(select(DeviceRow)).all()) == 15
