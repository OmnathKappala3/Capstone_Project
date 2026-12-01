from fastapi import FastAPI

from app.repositories.device_repository import InMemoryDeviceRepository
from app.routes.devices import router
from app.services.device_service import DeviceService

app = FastAPI(title="NetPulse API", description="In-memory network device monitoring API")
repository = InMemoryDeviceRepository()
app.state.device_service = DeviceService(repository)
app.include_router(router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
