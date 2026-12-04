import {
  deviceTypes,
  type DeviceAnalytics,
  type DeviceType,
} from '../api/devices'

type AnalyticsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; analytics: DeviceAnalytics }

interface AnalyticsDashboardProps {
  state: AnalyticsState
  onRetry: () => void
}

interface DeviceTypeBar {
  deviceType: DeviceType
  online: number
  offline: number
}

function getDeviceTypeBars(analytics: DeviceAnalytics): DeviceTypeBar[] {
  return deviceTypes.map((deviceType) => {
    const breakdown = analytics.device_type_breakdown.find(
      (row) => row.device_type === deviceType,
    )
    return {
      deviceType,
      online: breakdown?.online_count ?? 0,
      offline: breakdown?.offline_count ?? 0,
    }
  })
}

function formatTimestamp(timestamp: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(timestamp))
}

function AnalyticsContent({ analytics }: { analytics: DeviceAnalytics }) {
  const bars = getDeviceTypeBars(analytics)
  const maxDevices = Math.max(
    1,
    ...bars.map((bar) => bar.online + bar.offline),
  )

  return (
    <div className="min-w-0 space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <MetricCard
          label="Total alerts"
          value={analytics.total_alerts}
          detail="All recorded alerts"
          tone="blue"
        />
        <MetricCard
          label="Devices with repeated alerts"
          value={analytics.repeated_alert_device_count}
          detail="Two or more recorded alerts"
          tone="amber"
        />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/70 p-4 shadow-sm shadow-slate-900/[0.03] sm:p-5">
          <div className="mb-5">
            <h3 className="font-semibold text-slate-900">
              Device status by type
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Online and offline devices, grouped by inventory type.
            </p>
          </div>

          <div
            aria-label="Stacked bar chart of online and offline devices by type"
            className="space-y-4"
            role="group"
          >
            {bars.map((bar) => {
              const onlineWidth = (bar.online / maxDevices) * 100
              const offlineWidth = (bar.offline / maxDevices) * 100
              return (
                <div
                  aria-label={`${bar.deviceType}: ${bar.online} online, ${bar.offline} offline`}
                  className="grid grid-cols-[76px_minmax(0,1fr)_auto] items-center gap-3"
                  key={bar.deviceType}
                  role="img"
                >
                  <span className="text-sm font-medium capitalize text-slate-700">
                    {bar.deviceType}
                  </span>
                  <div className="flex h-8 overflow-hidden rounded-full bg-slate-100 p-0.5">
                    <span
                      aria-hidden="true"
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 transition-[width]"
                      style={{ width: `${onlineWidth}%` }}
                    />
                    <span
                      aria-hidden="true"
                      className="h-full rounded-full bg-gradient-to-r from-rose-400 to-rose-500 transition-[width]"
                      style={{ width: `${offlineWidth}%` }}
                    />
                  </div>
                  <span className="whitespace-nowrap text-right text-xs tabular-nums text-slate-500">
                    {bar.online} online / {bar.offline} offline
                  </span>
                </div>
              )
            })}
          </div>

          <div className="mt-5 flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-sm bg-emerald-500" />
              Online
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-sm bg-rose-500" />
              Offline
            </span>
          </div>
          {analytics.total_devices === 0 && (
            <p className="mt-4 text-center text-sm text-slate-500">
              No devices are available to chart.
            </p>
          )}
        </section>

        <section className="min-w-0 rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/70 p-4 shadow-sm shadow-slate-900/[0.03] sm:p-5">
          <div className="mb-4">
            <h3 className="font-semibold text-slate-900">
              Repeated-alert devices
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Devices with more than one recorded alert.
            </p>
          </div>
          {analytics.repeated_alert_devices.length === 0 ? (
            <p
            className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 px-3 py-8 text-center text-sm text-slate-500"
              role="status"
            >
              No devices have repeated alerts.
            </p>
          ) : (
            <div className="min-w-0 overflow-x-auto">
              <table className="w-full min-w-[360px] border-collapse text-left">
                <caption className="sr-only">
                  Devices with two or more alerts and their alert totals.
                </caption>
                <thead>
                  <tr className="border-b border-slate-100">
                    <TableHeading>Device</TableHeading>
                    <TableHeading>Device ID</TableHeading>
                    <TableHeading>Alerts</TableHeading>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.repeated_alert_devices.map((device) => (
                    <tr key={device.device_id}>
                      <td className="px-3 py-3 text-sm font-medium text-slate-800">
                        {device.device_name}
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-500">
                        {device.device_id}
                      </td>
                      <td className="px-3 py-3 text-sm font-semibold tabular-nums text-amber-800">
                        {device.alert_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50/70 p-4 shadow-sm shadow-slate-900/[0.03] sm:p-5">
        <div className="mb-4">
          <h3 className="font-semibold text-slate-900">Latest alerts</h3>
          <p className="mt-1 text-xs text-slate-500">
            Most recent alert for each device, ordered newest first.
          </p>
        </div>
        {analytics.latest_alerts.length === 0 ? (
          <p
            className="rounded-lg bg-slate-50 px-3 py-6 text-center text-sm text-slate-500"
            role="status"
          >
            {analytics.total_alerts === 0
              ? 'No alerts have been recorded.'
              : 'No alerts are linked to a current device.'}
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {analytics.latest_alerts.map((alert) => (
              <li
                className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-900/[0.03] transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
                key={alert.alert_id}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {alert.device_name}
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-slate-500">
                      {alert.device_id}
                    </p>
                  </div>
                  <time
                    className="shrink-0 text-right text-[11px] text-slate-500"
                    dateTime={alert.timestamp}
                  >
                    {formatTimestamp(alert.timestamp)}
                  </time>
                </div>
                <p className="mt-3 break-words text-sm leading-5 text-slate-700">
                  {alert.message}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function MetricCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string
  value: number
  detail: string
  tone: 'blue' | 'amber'
}) {
  const indicatorClass =
    tone === 'blue'
      ? 'bg-blue-500'
      : 'bg-amber-500'

  return (
    <article className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-white to-slate-50 p-5 shadow-sm shadow-slate-900/[0.04] sm:p-6">
      <span
        aria-hidden="true"
        className={`absolute -right-7 -top-8 size-24 rounded-full opacity-[0.08] ${
          tone === 'blue' ? 'bg-blue-600' : 'bg-amber-500'
        }`}
      />
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wide text-slate-500">{label}</p>
          <p
            aria-live="polite"
            className={`mt-4 text-3xl font-bold tracking-tight tabular-nums ${
              tone === 'blue' ? 'text-blue-700' : 'text-amber-700'
            }`}
          >
            {value}
          </p>
          <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
        <span aria-hidden="true" className={`size-2.5 rounded-full ${indicatorClass}`} />
      </div>
    </article>
  )
}

function TableHeading({ children }: { children: string }) {
  return (
    <th
      className="whitespace-nowrap px-3 py-2 text-[10px] font-bold tracking-[0.1em] text-slate-500 uppercase"
      scope="col"
    >
      {children}
    </th>
  )
}

export default function AnalyticsDashboard({
  state,
  onRetry,
}: AnalyticsDashboardProps) {
  return (
    <section
      aria-labelledby="analytics-title"
      className="mb-7 rounded-[1.5rem] border border-slate-200/80 bg-white/80 p-4 shadow-[0_18px_50px_-36px_rgba(15,23,42,0.3)] backdrop-blur-sm sm:p-6"
    >
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[9px] font-bold tracking-[0.18em] text-blue-600">
            NETWORK INTELLIGENCE
          </p>
          <h2
            className="text-lg font-bold tracking-tight text-slate-900"
            id="analytics-title"
          >
            Fleet health and alerts
          </h2>
        </div>
        {state.status === 'success' && (
          <p className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
            Based on {state.analytics.total_devices}{' '}
            {state.analytics.total_devices === 1 ? 'device' : 'devices'}
          </p>
        )}
      </div>

      {state.status === 'loading' && (
        <div
          className="flex min-h-40 items-center justify-center gap-3 rounded-xl bg-white px-6 py-10 text-sm text-slate-500"
          role="status"
          aria-live="polite"
        >
          <span
            aria-hidden="true"
            className="size-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-700 motion-reduce:animate-none"
          />
          Loading device analytics…
        </div>
      )}

      {state.status === 'error' && (
        <div
          className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl bg-white px-6 py-10 text-center"
          role="alert"
        >
          <div>
            <h3 className="font-semibold text-slate-900">
              Analytics unavailable
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {state.message}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Existing inventory remains available.
            </p>
          </div>
          <button
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            onClick={onRetry}
            type="button"
          >
            Retry analytics
          </button>
        </div>
      )}

      {state.status === 'success' && (
        <AnalyticsContent analytics={state.analytics} />
      )}
    </section>
  )
}
