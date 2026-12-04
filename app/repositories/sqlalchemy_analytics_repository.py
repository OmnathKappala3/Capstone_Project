from datetime import timezone

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.engine import Row
from sqlalchemy.orm import Session

from app.db.models import AlertRow, DeviceRow
from app.models import (
    DeviceAlertCount,
    DeviceAnalytics,
    DeviceTypeBreakdown,
    LatestDeviceAlert,
)

LATEST_ALERT_LIMIT = 5


class SQLAlchemyAnalyticsRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def get_device_analytics(self) -> DeviceAnalytics:
        totals = self._session.execute(
            select(
                func.count(DeviceRow.device_id).label("total_devices"),
                func.coalesce(
                    func.sum(case((DeviceRow.status == "online", 1), else_=0)), 0
                ).label("online_count"),
                func.coalesce(
                    func.sum(case((DeviceRow.status == "offline", 1), else_=0)), 0
                ).label("offline_count"),
            )
        ).one()

        type_rows = self._session.execute(
            select(
                DeviceRow.device_type,
                func.count(DeviceRow.device_id).label("total_count"),
                func.coalesce(
                    func.sum(case((DeviceRow.status == "online", 1), else_=0)), 0
                ).label("online_count"),
                func.coalesce(
                    func.sum(case((DeviceRow.status == "offline", 1), else_=0)), 0
                ).label("offline_count"),
            )
            .group_by(DeviceRow.device_type)
            .order_by(DeviceRow.device_type.asc())
        ).all()

        alert_counts_statement = (
            select(
                DeviceRow.device_id,
                DeviceRow.name.label("device_name"),
                func.count(AlertRow.id).label("alert_count"),
            )
            .outerjoin(AlertRow, AlertRow.device_id == DeviceRow.device_id)
            .group_by(DeviceRow.device_id, DeviceRow.name)
        )
        alert_count_rows = self._session.execute(
            alert_counts_statement.order_by(
                func.count(AlertRow.id).desc(), DeviceRow.device_id.asc()
            )
        ).all()
        repeated_alert_rows = self._session.execute(
            alert_counts_statement.having(func.count(AlertRow.id) > 1).order_by(
                func.count(AlertRow.id).desc(), DeviceRow.device_id.asc()
            )
        ).all()

        total_alerts = self._session.scalar(
            select(func.count(AlertRow.id))
        ) or 0
        latest_alerts = self._get_latest_alerts()

        repeated_devices = [
            self._to_alert_count(row) for row in repeated_alert_rows
        ]
        return DeviceAnalytics(
            total_devices=totals.total_devices,
            online_count=totals.online_count,
            offline_count=totals.offline_count,
            device_type_breakdown=[
                DeviceTypeBreakdown(
                    device_type=row.device_type,
                    total_count=row.total_count,
                    online_count=row.online_count,
                    offline_count=row.offline_count,
                )
                for row in type_rows
            ],
            total_alerts=total_alerts,
            alert_counts_by_device=[
                self._to_alert_count(row) for row in alert_count_rows
            ],
            repeated_alert_devices=repeated_devices,
            repeated_alert_device_count=len(repeated_devices),
            latest_alerts=latest_alerts,
        )

    def _get_latest_alerts(self) -> list[LatestDeviceAlert]:
        ranked_alerts = (
            select(
                AlertRow.id.label("alert_id"),
                func.row_number()
                .over(
                    partition_by=AlertRow.device_id,
                    order_by=(AlertRow.timestamp.desc(), AlertRow.id.desc()),
                )
                .label("latest_rank"),
            )
            .subquery()
        )
        statement = (
            select(
                AlertRow.id.label("alert_id"),
                AlertRow.device_id,
                DeviceRow.name.label("device_name"),
                AlertRow.message,
                AlertRow.timestamp,
            )
            .join(DeviceRow, DeviceRow.device_id == AlertRow.device_id)
            .join(ranked_alerts, ranked_alerts.c.alert_id == AlertRow.id)
            .where(
                and_(
                    ranked_alerts.c.latest_rank == 1,
                    or_(
                        DeviceRow.status == "online",
                        DeviceRow.status == "offline",
                    ),
                )
            )
            .order_by(AlertRow.timestamp.desc(), AlertRow.id.desc())
            .limit(LATEST_ALERT_LIMIT)
        )

        rows = self._session.execute(statement).all()
        return [
            LatestDeviceAlert(
                alert_id=row.alert_id,
                device_id=row.device_id,
                device_name=row.device_name,
                message=row.message,
                timestamp=(
                    row.timestamp
                    if row.timestamp.tzinfo is not None
                    else row.timestamp.replace(tzinfo=timezone.utc)
                ),
            )
            for row in rows
        ]

    @staticmethod
    def _to_alert_count(row: Row[tuple[str, str, int]]) -> DeviceAlertCount:
        return DeviceAlertCount(
            device_id=row[0],
            device_name=row[1],
            alert_count=row[2],
        )
