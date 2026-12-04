from typing import Annotated

from fastapi import APIRouter, Depends, Query, status as http_status
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
import structlog

from app.auth import get_current_user, require_admin
from app.db.database import get_session
from app.logging_config import safe_device_id_fields
from app.models import (
    AlertResponse,
    DeviceCreate,
    DeviceResponse,
    DeviceSummary,
    DeviceStatus,
    DeviceType,
    ProbeResponse,
    StatusUpdate,
)
from app.repositories.sqlalchemy_device_repository import SQLAlchemyDeviceRepository
from app.services.device_service import DeviceService
from app.services.probe import simulate_device_probe

router = APIRouter(dependencies=[Depends(get_current_user)])
logger = structlog.get_logger(__name__)
DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100


def get_device_service(
    session: Session = Depends(get_session, scope="function"),
) -> DeviceService:
    return DeviceService(SQLAlchemyDeviceRepository(session))


@router.post(
    "/devices",
    response_model=DeviceResponse,
    status_code=http_status.HTTP_201_CREATED,
    responses={409: {"description": "A device with this ID already exists"}},
)
def register_device(
    device: DeviceCreate,
    service: DeviceService = Depends(get_device_service),
    _: object = Depends(require_admin),
) -> DeviceResponse:
    logger.info(
        "device_registration_requested",
        **safe_device_id_fields(device.device_id),
    )
    return service.register(device)


@router.get("/devices", response_model=list[DeviceResponse])
def list_devices(
    status: DeviceStatus | None = None,
    device_type: DeviceType | None = None,
    search: Annotated[str | None, Query(max_length=100)] = None,
    limit: Annotated[
        int | None, Query(ge=1, le=MAX_PAGE_SIZE)
    ] = None,
    offset: Annotated[int | None, Query(ge=0)] = None,
    service: DeviceService = Depends(get_device_service),
) -> list[DeviceResponse]:
    effective_limit = limit
    if effective_limit is None and offset is not None:
        effective_limit = DEFAULT_PAGE_SIZE
    return service.list(
        status=status,
        device_type=device_type,
        search=search,
        limit=effective_limit,
        offset=offset or 0,
    )


@router.get("/devices/summary", response_model=DeviceSummary)
def get_device_summary(
    service: DeviceService = Depends(get_device_service),
) -> DeviceSummary:
    return service.get_device_summary()


@router.get(
    "/devices/{device_id}",
    response_model=DeviceResponse,
    responses={404: {"description": "Device not found"}},
)
def get_device(
    device_id: str,
    service: DeviceService = Depends(get_device_service),
) -> DeviceResponse:
    return service.get(device_id)


@router.patch(
    "/devices/{device_id}/status",
    response_model=DeviceResponse,
    responses={404: {"description": "Device not found"}},
)
def update_device_status(
    device_id: str,
    update: StatusUpdate,
    service: DeviceService = Depends(get_device_service),
    _: object = Depends(require_admin),
) -> DeviceResponse:
    return service.update_status(device_id, update.status)


@router.get(
    "/devices/{device_id}/probe",
    response_model=ProbeResponse,
    responses={404: {"description": "Device not found"}},
)
async def probe_device(
    device_id: str,
    service: DeviceService = Depends(get_device_service),
) -> ProbeResponse:
    await run_in_threadpool(service.get_device, device_id)
    result = await simulate_device_probe(device_id)
    return ProbeResponse(**result)


@router.get("/alerts", response_model=list[AlertResponse])
def list_alerts(
    service: DeviceService = Depends(get_device_service),
) -> list[AlertResponse]:
    return service.list_alerts()
