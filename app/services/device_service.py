from __future__ import annotations

import structlog

from app.events import create_offline_alert
from app.logging_config import safe_device_id_fields
from app.models import (
    AlertResponse,
    DeviceCreate,
    DeviceResponse,
    DeviceStatus,
    DeviceSummary,
    DeviceType,
)
from app.repositories.contracts import DeviceRepository

logger = structlog.get_logger(__name__)


class DeviceAlreadyExistsError(Exception):
    def __init__(self, device_id: str) -> None:
        self.device_id = device_id
        super().__init__(f"Device '{device_id}' already exists")


class DeviceNotFoundError(Exception):
    def __init__(self, device_id: str) -> None:
        self.device_id = device_id
        super().__init__(f"Device '{device_id}' was not found")


class DeviceService:
    def __init__(self, repository: DeviceRepository) -> None:
        self.repository = repository

    def register(self, device: DeviceCreate) -> DeviceResponse:
        if self.repository.get_device(device.device_id) is not None:
            raise DeviceAlreadyExistsError(device.device_id)
        registered = self.repository.add_device(device)
        logger.info(
            "device_registered",
            **safe_device_id_fields(registered.device_id),
        )
        return registered

    def list(
        self,
        *,
        status: DeviceStatus | None = None,
        device_type: DeviceType | None = None,
        search: str | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[DeviceResponse]:
        normalized_search = search.strip() if search is not None else None
        return self.repository.list_devices(
            status=status,
            device_type=device_type,
            search=normalized_search or None,
            limit=limit,
            offset=offset,
        )

    def get(self, device_id: str) -> DeviceResponse:
        device = self.repository.get_device(device_id)
        if device is None:
            raise DeviceNotFoundError(device_id)
        return device

    def get_device(self, device_id: str) -> DeviceResponse:
        return self.get(device_id)

    def update_status(
        self, device_id: str, status: DeviceStatus
    ) -> DeviceResponse:
        current_device = self.get(device_id)
        updated_device = self.repository.update_status(device_id, status)
        if updated_device is None:
            raise DeviceNotFoundError(device_id)
        if current_device.status != status:
            logger.info(
                "device_status_changed",
                previous_status=current_device.status,
                status=status,
                **safe_device_id_fields(device_id),
            )
        if current_device.status == "online" and status == "offline":
            create_offline_alert(self.repository, device_id)
            logger.info(
                "offline_alert_created",
                **safe_device_id_fields(device_id),
            )
        return updated_device

    def list_alerts(self) -> list[AlertResponse]:
        return self.repository.list_alerts()

    def get_device_summary(self) -> DeviceSummary:
        devices = self.repository.list_devices()
        online_count = sum(device.status == "online" for device in devices)
        offline_count = sum(device.status == "offline" for device in devices)
        device_types = sorted({device.device_type for device in devices})
        return DeviceSummary(
            total_devices=len(devices),
            online_count=online_count,
            offline_count=offline_count,
            device_types=device_types,
        )
