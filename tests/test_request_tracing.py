import asyncio
import json
import logging
import re
import sys
from collections.abc import Iterator
from io import StringIO
from pathlib import Path

import pytest
import structlog
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.requests import Request

from app.auth import get_current_user
from app.db.database import Base, create_session_dependency
from app.main import (
    app,
    request_context_middleware,
    unexpected_exception_handler,
)
from app.logging_config import configure_logging, redact_sensitive_fields
from app.routes import devices as device_routes


@pytest.fixture
def client(
    tmp_path: Path,
    admin_user_dependency: object,
) -> Iterator[TestClient]:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'request-tracing.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    app.dependency_overrides[device_routes.get_session] = (
        create_session_dependency(factory)
    )
    app.dependency_overrides[get_current_user] = admin_user_dependency
    configure_logging()

    try:
        # Avoid entering the app lifespan, which initializes the persistent database.
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


@pytest.fixture
def log_output(client: TestClient) -> Iterator[StringIO]:
    app_logger = logging.getLogger("app")
    handler = next(
        handler
        for handler in app_logger.handlers
        if getattr(handler, "_netpulse_json_handler", False)
    )
    output = StringIO()
    handler.stream = output
    try:
        yield output
    finally:
        handler.stream = sys.__stderr__


def _json_events(output: str) -> list[dict[str, object]]:
    return [json.loads(line) for line in output.splitlines() if line.strip()]


def test_request_id_is_generated_preserved_and_validated(
    client: TestClient,
) -> None:
    generated = client.get("/health")
    assert generated.status_code == 200
    generated_id = generated.headers["X-Request-ID"]
    assert re.fullmatch(r"[a-f0-9]{32}", generated_id)

    supplied = client.get("/health", headers={"X-Request-ID": "lab-trace-101"})
    assert supplied.headers["X-Request-ID"] == "lab-trace-101"

    invalid = client.get("/health", headers={"X-Request-ID": "not a safe/id"})
    assert invalid.headers["X-Request-ID"] != "not a safe/id"
    assert re.fullmatch(r"[a-f0-9]{32}", invalid.headers["X-Request-ID"])


def test_device_workflow_is_correlated_and_creates_one_alert(
    client: TestClient, log_output: StringIO
) -> None:
    request_id = "lab-trace-201"
    device = {
        "device_id": "RTR-201",
        "name": "Branch Router",
        "device_type": "router",
        "ip_address": "192.168.10.41",
        "status": "online",
    }

    registered = client.post(
        "/devices", json=device, headers={"X-Request-ID": request_id}
    )
    assert registered.status_code == 201
    assert registered.headers["X-Request-ID"] == request_id

    headers = {"X-Request-ID": request_id}
    first_update = client.patch(
        "/devices/RTR-201/status",
        json={"status": "offline"},
        headers=headers,
    )
    repeated_update = client.patch(
        "/devices/RTR-201/status",
        json={"status": "offline"},
        headers=headers,
    )
    alerts = client.get("/alerts", headers=headers)

    assert first_update.status_code == repeated_update.status_code == 200
    assert alerts.status_code == 200
    assert len(alerts.json()) == 1

    events = _json_events(log_output.getvalue())
    traced_events = [event for event in events if event.get("request_id") == request_id]
    names = [event["event"] for event in traced_events]
    assert "device_registration_requested" in names
    assert "device_registered" in names
    assert names.count("device_status_changed") == 1
    assert names.count("offline_alert_created") == 1
    assert names.count("request_completed") == 4
    assert all("timestamp" in event and "level" in event for event in traced_events)
    completion = [
        event for event in traced_events if event["event"] == "request_completed"
    ]
    assert [event["status_code"] for event in completion] == [201, 200, 200, 200]
    assert all(
        event["path"] == "/devices/{device_id}/status"
        for event in completion[1:3]
    )


def test_domain_not_found_is_warned_once_without_unsafe_header(
    client: TestClient, log_output: StringIO
) -> None:
    response = client.get(
        "/devices/unknown-404", headers={"X-Request-ID": "lab-trace-301"}
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Device 'unknown-404' was not found"}

    events = _json_events(log_output.getvalue())
    warnings = [event for event in events if event.get("level") == "warning"]
    assert len(warnings) == 1
    assert warnings[0]["event"] == "domain_error"
    assert warnings[0]["error_type"] == "DeviceNotFoundError"
    assert warnings[0]["device_id"] == "unknown-404"
    assert warnings[0]["request_id"] == "lab-trace-301"
    completion = next(
        event for event in events if event["event"] == "request_completed"
    )
    assert completion["status_code"] == 404


def test_duplicate_registration_keeps_409_and_logs_one_warning(
    client: TestClient, log_output: StringIO
) -> None:
    device = {
        "device_id": "RTR-409",
        "name": "Branch Router",
        "device_type": "router",
        "ip_address": "192.168.10.49",
        "status": "online",
    }
    assert client.post("/devices", json=device).status_code == 201

    response = client.post("/devices", json=device)

    assert response.status_code == 409
    assert response.json() == {"detail": "Device 'RTR-409' already exists"}
    warnings = [
        event
        for event in _json_events(log_output.getvalue())
        if event.get("level") == "warning"
    ]
    assert len(warnings) == 1
    assert warnings[0]["error_type"] == "DeviceAlreadyExistsError"
    assert warnings[0]["device_id"] == "RTR-409"


def test_unexpected_error_is_safely_traced_and_clears_context(
    log_output: StringIO,
) -> None:
    request = Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/internal-test",
            "query_string": b"private=value",
            "headers": [],
            "scheme": "http",
            "server": ("test", 80),
            "client": ("test", 1),
        }
    )

    async def fail(_: Request) -> None:
        raise RuntimeError("DEMO-PRIVATE-ERROR")

    async def invoke_middleware() -> None:
        with pytest.raises(RuntimeError, match="DEMO-PRIVATE-ERROR"):
            await request_context_middleware(request, fail)

    asyncio.run(invoke_middleware())
    events = _json_events(log_output.getvalue())
    failure = next(event for event in events if event["event"] == "request_failed")
    completion = next(
        event for event in events if event["event"] == "request_completed"
    )
    assert failure["exception_type"] == "RuntimeError"
    assert failure["stack_trace"]
    assert "DEMO-PRIVATE-ERROR" not in json.dumps(events)
    assert completion["path"] == "/internal-test"
    assert completion["status_code"] == 500
    assert "private=value" not in json.dumps(events)
    assert structlog.contextvars.get_contextvars() == {}


def test_internal_error_response_includes_request_id() -> None:
    request = Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/internal-test",
            "query_string": b"",
            "headers": [],
        }
    )
    request.state.request_id = "lab-trace-500"

    response = asyncio.run(
        unexpected_exception_handler(request, RuntimeError("DEMO-PRIVATE-ERROR"))
    )

    assert response.status_code == 500
    assert response.body == b"Internal Server Error"
    assert response.headers["X-Request-ID"] == "lab-trace-500"


def test_sensitive_fields_are_redacted_but_safe_fields_are_preserved() -> None:
    event = {
        "token": "DEMO-DO-NOT-USE",
        "Authorization": "Bearer fake",
        "device_id": "RTR-TEST",
    }

    redacted = redact_sensitive_fields(None, "info", event)

    assert redacted == {
        "token": "***",
        "Authorization": "***",
        "device_id": "RTR-TEST",
    }
    assert "DEMO-DO-NOT-USE" not in json.dumps(redacted)
