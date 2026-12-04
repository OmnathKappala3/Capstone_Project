from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
import sys

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db.database import Base, SessionLocal, engine
from app.db.models import DeviceRow
from app.logging_config import configure_logging
from app.models import DeviceCreate, DeviceStatus, DeviceType
from app.repositories.sqlalchemy_device_repository import SQLAlchemyDeviceRepository
from app.services.device_service import DeviceService


@dataclass(frozen=True)
class SeedDevice:
    name: str
    device_type: DeviceType
    ip_address: str
    status: DeviceStatus

    @property
    def device_id(self) -> str:
        slug = re.sub(r"[^A-Za-z0-9]+", "-", self.name).strip("-").upper()
        return f"DEMO-{slug}"

    def to_create_model(self) -> DeviceCreate:
        return DeviceCreate(
            device_id=self.device_id,
            name=self.name,
            device_type=self.device_type,
            ip_address=self.ip_address,
            status=self.status,
        )


SEED_DEVICES = (
    SeedDevice("Cisco-Core-Router-01", "router", "192.168.60.11", "online"),
    SeedDevice("Branch-Router-02", "router", "192.168.60.12", "offline"),
    SeedDevice("Office-Router-03", "router", "192.168.60.13", "online"),
    SeedDevice("Edge-Router-04", "router", "192.168.60.14", "online"),
    SeedDevice("Lab-Router-05", "router", "192.168.60.15", "offline"),
    SeedDevice("Cisco-Edge-Switch-01", "switch", "10.20.60.21", "online"),
    SeedDevice("Floor-Switch-02", "switch", "10.20.60.22", "online"),
    SeedDevice("Branch-Switch-03", "switch", "10.20.60.23", "offline"),
    SeedDevice("Lab-Switch-04", "switch", "10.20.60.24", "online"),
    SeedDevice("Access-Switch-05", "switch", "10.20.60.25", "online"),
    SeedDevice("App-Server-01", "server", "172.16.60.31", "online"),
    SeedDevice("Database-Server-02", "server", "172.16.60.32", "online"),
    SeedDevice("Backup-Server-03", "server", "172.16.60.33", "offline"),
    SeedDevice("File-Server-04", "server", "172.16.60.34", "online"),
    SeedDevice("Monitoring-Server-05", "server", "172.16.60.35", "online"),
)


def seed_devices(session: Session) -> tuple[int, int]:
    names = [device.name for device in SEED_DEVICES]
    ip_addresses = [device.ip_address for device in SEED_DEVICES]
    existing_rows = session.scalars(
        select(DeviceRow).where(
            or_(
                DeviceRow.name.in_(names),
                DeviceRow.ip_address.in_(ip_addresses),
            )
        )
    ).all()
    existing_names = {row.name for row in existing_rows}
    existing_ips = {row.ip_address for row in existing_rows}
    service = DeviceService(SQLAlchemyDeviceRepository(session))
    inserted = 0
    skipped = 0

    for seed_device in SEED_DEVICES:
        if (
            seed_device.name in existing_names
            or seed_device.ip_address in existing_ips
            or session.get(DeviceRow, seed_device.device_id) is not None
        ):
            skipped += 1
            continue

        service.register(seed_device.to_create_model())
        existing_names.add(seed_device.name)
        existing_ips.add(seed_device.ip_address)
        inserted += 1

    return inserted, skipped


def main() -> None:
    configure_logging()
    Base.metadata.create_all(bind=engine)
    with SessionLocal.begin() as session:
        inserted, skipped = seed_devices(session)
    print(f"Seed complete: inserted={inserted}, skipped={skipped}")


if __name__ == "__main__":
    main()
