import logging
import re
from typing import Any

import structlog
from structlog.stdlib import BoundLogger, LoggerFactory, ProcessorFormatter

_SAFE_DEVICE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}\Z")
_SENSITIVE_FIELDS = {"password", "token", "api_key", "authorization", "secret"}
_CONFIGURED = False


def redact_sensitive_fields(
    _: Any, __: str, event_dict: dict[str, Any]
) -> dict[str, Any]:
    for key in event_dict:
        if key.lower() in _SENSITIVE_FIELDS:
            event_dict[key] = "***"
    return event_dict


def safe_device_id_fields(device_id: str) -> dict[str, str]:
    if _SAFE_DEVICE_ID.fullmatch(device_id):
        return {"device_id": device_id}
    return {}


def configure_logging() -> None:
    global _CONFIGURED
    if _CONFIGURED:
        return

    processors = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True, key="timestamp"),
        redact_sensitive_fields,
    ]

    app_logger = logging.getLogger("app")
    app_logger.setLevel(logging.INFO)
    app_logger.propagate = False

    if not any(
        getattr(handler, "_netpulse_json_handler", False)
        for handler in app_logger.handlers
    ):
        handler = logging.StreamHandler()
        handler.setFormatter(
            ProcessorFormatter(
                processor=structlog.processors.JSONRenderer(),
                foreign_pre_chain=processors,
            )
        )
        setattr(handler, "_netpulse_json_handler", True)
        app_logger.addHandler(handler)

    structlog.configure(
        processors=processors + [ProcessorFormatter.wrap_for_formatter],
        logger_factory=LoggerFactory(),
        wrapper_class=BoundLogger,
        cache_logger_on_first_use=True,
    )
    _CONFIGURED = True
