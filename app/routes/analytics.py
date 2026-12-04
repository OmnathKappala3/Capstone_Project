from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db.database import get_session
from app.models import DeviceAnalytics
from app.repositories.sqlalchemy_analytics_repository import (
    SQLAlchemyAnalyticsRepository,
)
from app.services.analytics_service import AnalyticsService

router = APIRouter(dependencies=[Depends(get_current_user)])


def get_analytics_service(
    session: Annotated[Session, Depends(get_session, scope="function")],
) -> AnalyticsService:
    return AnalyticsService(SQLAlchemyAnalyticsRepository(session))


@router.get("/analytics/devices", response_model=DeviceAnalytics)
def get_device_analytics(
    service: Annotated[AnalyticsService, Depends(get_analytics_service)],
) -> DeviceAnalytics:
    return service.get_device_analytics()
