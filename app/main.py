from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import re
import time
import traceback
from uuid import uuid4

import structlog
from fastapi.middleware.cors import CORSMiddleware
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse, PlainTextResponse
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response

from app.config import CORS_ORIGINS
from app.db.database import Base, engine
from app.db import models as db_models
from app.logging_config import configure_logging, safe_device_id_fields
from app.routes.analytics import router as analytics_router
from app.routes.auth import router as auth_router
from app.routes.devices import router
from app.services.device_service import (
    DeviceAlreadyExistsError,
    DeviceNotFoundError,
)

logger = structlog.get_logger(__name__)
_SAFE_REQUEST_ID = re.compile(r"[A-Za-z0-9_-]{1,64}\Z")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    configure_logging()
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="NetPulse API",
    description="Persistent network device monitoring API",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(CORS_ORIGINS),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Accept", "Authorization", "Content-Type", "X-Request-ID"],
)
app.include_router(router)
app.include_router(analytics_router)
app.include_router(auth_router)


def _apply_security_headers(response: Response) -> None:
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"


@app.middleware("http")
async def request_context_middleware(
    request: Request, call_next: RequestResponseEndpoint
) -> Response:
    structlog.contextvars.clear_contextvars()
    supplied_id = request.headers.get("X-Request-ID", "")
    request_id = (
        supplied_id if _SAFE_REQUEST_ID.fullmatch(supplied_id) else uuid4().hex
    )
    structlog.contextvars.bind_contextvars(request_id=request_id)
    request.state.request_id = request_id
    started_at = time.perf_counter()
    status_code = status.HTTP_500_INTERNAL_SERVER_ERROR

    try:
        response = await call_next(request)
        status_code = response.status_code
        response.headers["X-Request-ID"] = request_id
        _apply_security_headers(response)
        return response
    except Exception as exc:
        stack_trace = [
            {
                "file": frame.filename.rsplit("/", 1)[-1],
                "line": frame.lineno,
                "function": frame.name,
            }
            for frame in traceback.extract_tb(exc.__traceback__)
        ]
        logger.error(
            "request_failed",
            exception_type=type(exc).__name__,
            stack_trace=stack_trace,
        )
        raise
    finally:
        route = request.scope.get("route")
        path = getattr(route, "path", request.url.path)
        logger.info(
            "request_completed",
            method=request.method,
            path=path,
            status_code=status_code,
            duration_ms=round((time.perf_counter() - started_at) * 1000, 3),
        )
        structlog.contextvars.clear_contextvars()


@app.exception_handler(Exception)
async def unexpected_exception_handler(
    request: Request, _: Exception
) -> PlainTextResponse:
    return PlainTextResponse(
        "Internal Server Error",
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        headers={
            "X-Request-ID": request.state.request_id,
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "strict-origin-when-cross-origin",
        },
    )


@app.exception_handler(DeviceAlreadyExistsError)
async def device_already_exists_handler(
    request: Request, exc: DeviceAlreadyExistsError
) -> JSONResponse:
    logger.warning(
        "domain_error",
        error_type=type(exc).__name__,
        **safe_device_id_fields(exc.device_id),
    )
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": str(exc)},
    )


@app.exception_handler(DeviceNotFoundError)
async def device_not_found_handler(
    request: Request, exc: DeviceNotFoundError
) -> JSONResponse:
    logger.warning(
        "domain_error",
        error_type=type(exc).__name__,
        **safe_device_id_fields(exc.device_id),
    )
    return JSONResponse(
        status_code=status.HTTP_404_NOT_FOUND,
        content={"detail": str(exc)},
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
