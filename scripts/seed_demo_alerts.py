from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import AlertRow, DeviceRow

DEMO_ALERT_PREFIX = "[DEMO][HANDS-ON-7][SEED]"


def seed_demo_alerts(session: Session) -> tuple[int, int]:
    devices = session.scalars(
        select(DeviceRow).order_by(DeviceRow.device_id.asc()).limit(3)
    ).all()
    if not devices:
        return 0, 0

    planned_alerts = [
        (devices[0], "repeated-1"),
        (devices[0], "repeated-2"),
    ]
    planned_alerts.extend(
        (device, f"single-{index}")
        for index, device in enumerate(devices[1:], start=1)
    )
    existing_messages = set(
        session.scalars(
            select(AlertRow.message).where(
                AlertRow.message.like(f"{DEMO_ALERT_PREFIX}%")
            )
        ).all()
    )
    created_at = datetime.now(timezone.utc).replace(microsecond=0)
    inserted = 0
    skipped = 0

    for index, (device, event_key) in enumerate(planned_alerts):
        message = (
            f"{DEMO_ALERT_PREFIX} key={event_key} "
            f"device={device.device_id} name={device.name}"
        )
        if message in existing_messages:
            skipped += 1
            continue

        session.add(
            AlertRow(
                device_id=device.device_id,
                message=message,
                timestamp=created_at - timedelta(minutes=len(planned_alerts) - index),
            )
        )
        inserted += 1

    session.flush()
    return inserted, skipped


def cleanup_demo_alerts(session: Session) -> int:
    result = session.execute(
        delete(AlertRow).where(
            AlertRow.message.like(f"{DEMO_ALERT_PREFIX}%")
        )
    )
    return result.rowcount or 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed or remove only the marked Hands-on 7 demo alerts."
    )
    parser.add_argument(
        "--cleanup",
        action="store_true",
        help="remove alerts marked with the Hands-on 7 demo prefix",
    )
    args = parser.parse_args()

    with SessionLocal.begin() as session:
        if args.cleanup:
            removed = cleanup_demo_alerts(session)
            print(f"Demo alert cleanup complete: removed={removed}")
        else:
            inserted, skipped = seed_demo_alerts(session)
            print(
                "Demo alert seed complete: "
                f"inserted={inserted}, already_present={skipped}"
            )


if __name__ == "__main__":
    main()
