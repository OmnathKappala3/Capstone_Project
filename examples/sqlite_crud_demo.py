from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.db.database import Base
from app.db.models import DeviceRow


def main() -> None:
    with TemporaryDirectory(prefix="netpulse-crud-") as directory:
        database_path = Path(directory) / "demo.db"
        engine = create_engine(f"sqlite:///{database_path}")
        Base.metadata.create_all(bind=engine)
        session_factory = sessionmaker(bind=engine)

        with Session(session_factory.bind) as session:
            session.add(
                DeviceRow(
                    device_id="DEMO-101",
                    name="Demo Router",
                    device_type="router",
                    ip_address="192.0.2.1",
                    status="online",
                )
            )
            session.commit()
        print("Create: added DEMO-101 to the temporary database.")

        with Session(session_factory.bind) as session:
            device = session.get(DeviceRow, "DEMO-101")
            print(f"Read: found {device.name} ({device.device_id}).")
            device.status = "offline"
            session.commit()
        print("Update: set DEMO-101 status to offline.")

        with Session(session_factory.bind) as session:
            device = session.get(DeviceRow, "DEMO-101")
            session.delete(device)
            session.commit()
        print("Delete: removed DEMO-101 from the temporary database.")

        engine.dispose()


if __name__ == "__main__":
    main()
