import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AnalyticsDashboard from './components/AnalyticsDashboard'
import AddDeviceDialog from './components/AddDeviceDialog'
import {
  getDeviceAnalytics,
  getDeviceSummary,
  getDevices,
  type Device,
  type DeviceAnalytics,
  type DeviceStatus,
  type DeviceSummary,
  type DeviceType,
} from './api/devices'

type InventoryState =
  | { status: 'loading' }
  | { status: 'error'; message: string; requestKey: string }
  | { status: 'success'; devices: Device[]; requestKey: string }

type SummaryState =
  | { status: 'loading' }
  | { status: 'error'; refreshKey: number }
  | { status: 'success'; summary: DeviceSummary; refreshKey: number }

type AnalyticsState =
  | { status: 'loading' }
  | { status: 'error'; message: string; refreshKey: number }
  | {
      status: 'success'
      analytics: DeviceAnalytics
      refreshKey: number
    }

interface Filters {
  search: string
  status: DeviceStatus | 'all'
  deviceType: DeviceType | 'all'
}

const initialFilters: Filters = {
  search: '',
  status: 'all',
  deviceType: 'all',
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return 'An unexpected error occurred while loading devices.'
}

function getAnalyticsErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return 'An unexpected error occurred while loading analytics.'
}

function App() {
  const [inventory, setInventory] = useState<InventoryState>({
    status: 'loading',
  })
  const [summaryState, setSummaryState] = useState<SummaryState>({
    status: 'loading',
  })
  const [analyticsState, setAnalyticsState] = useState<AnalyticsState>({
    status: 'loading',
  })
  const [filters, setFilters] = useState<Filters>(initialFilters)
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const timeoutId = window.setTimeout(
      () => setDebouncedSearch(filters.search.trim()),
      250,
    )
    return () => window.clearTimeout(timeoutId)
  }, [filters.search])

  const activeFilters = useMemo(
    () => ({
      search: debouncedSearch,
      status: filters.status,
      deviceType: filters.deviceType,
    }),
    [debouncedSearch, filters.status, filters.deviceType],
  )
  const inventoryRequestKey = `${refreshKey}:${JSON.stringify(activeFilters)}`

  useEffect(() => {
    const controller = new AbortController()

    async function loadDevices() {
      try {
        const devices = await getDevices(activeFilters, controller.signal)
        setInventory({
          status: 'success',
          devices,
          requestKey: inventoryRequestKey,
        })
      } catch (error: unknown) {
        if (!controller.signal.aborted) {
          setInventory({
            status: 'error',
            message: getErrorMessage(error),
            requestKey: inventoryRequestKey,
          })
        }
      }
    }

    void loadDevices()
    return () => controller.abort()
  }, [activeFilters, inventoryRequestKey])

  useEffect(() => {
    const controller = new AbortController()

    async function loadSummary() {
      try {
        const summary = await getDeviceSummary(controller.signal)
        setSummaryState({ status: 'success', summary, refreshKey })
      } catch {
        if (!controller.signal.aborted) {
          setSummaryState({ status: 'error', refreshKey })
        }
      }
    }

    void loadSummary()
    return () => controller.abort()
  }, [refreshKey])

  useEffect(() => {
    const controller = new AbortController()

    async function loadAnalytics() {
      try {
        const analytics = await getDeviceAnalytics(controller.signal)
        setAnalyticsState({ status: 'success', analytics, refreshKey })
      } catch (error: unknown) {
        if (!controller.signal.aborted) {
          setAnalyticsState({
            status: 'error',
            message: getAnalyticsErrorMessage(error),
            refreshKey,
          })
        }
      }
    }

    void loadAnalytics()
    return () => controller.abort()
  }, [refreshKey])

  const currentInventory =
    inventory.status !== 'loading' &&
    inventory.requestKey === inventoryRequestKey
      ? inventory
      : null
  const currentSummary =
    summaryState.status !== 'loading' &&
    summaryState.refreshKey === refreshKey
      ? summaryState
      : null
  const currentAnalytics =
    analyticsState.status !== 'loading' &&
    analyticsState.refreshKey === refreshKey
      ? analyticsState
      : null
  const isInventoryLoading = currentInventory === null

  const retry = useCallback(() => setRefreshKey((key) => key + 1), [])

  const closeAddDialog = useCallback(() => {
    setIsAddDialogOpen(false)
    window.requestAnimationFrame(() => addButtonRef.current?.focus())
  }, [])

  const handleDeviceCreated = useCallback(
    (device: Device) => {
      setIsAddDialogOpen(false)
      setSuccessMessage(`${device.name} was registered successfully.`)
      setRefreshKey((key) => key + 1)
      window.requestAnimationFrame(() => addButtonRef.current?.focus())
    },
    [],
  )

  function updateFilter<Key extends keyof Filters>(
    key: Key,
    value: Filters[Key],
  ) {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  function clearFilters() {
    setFilters(initialFilters)
  }

  const hasActiveFilters =
    filters.search.trim() !== '' ||
    filters.status !== 'all' ||
    filters.deviceType !== 'all'

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex size-11 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-sm font-extrabold tracking-tight text-blue-800"
            >
              NP
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-[0.16em] text-slate-500">
                NETWORK OPERATIONS
              </p>
              <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-900">
                NetPulse
              </h1>
            </div>
          </div>
          <p className="hidden text-sm text-slate-500 sm:block">
            Device monitoring dashboard
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-8 pt-8 sm:px-6 sm:pt-10 lg:px-8">
        <section
          aria-labelledby="page-title"
          className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <p className="mb-2 text-[10px] font-bold tracking-[0.16em] text-slate-500">
              OVERVIEW
            </p>
            <h2
              className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              id="page-title"
            >
              Network inventory
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              A live view of registered infrastructure and device health.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            <span
              aria-hidden="true"
              className="size-2 rounded-full bg-emerald-500"
            />
            Live inventory
          </span>
        </section>

        {successMessage && (
          <div
            className="mb-5 flex items-start justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            role="status"
          >
            <span>{successMessage}</span>
            <button
              aria-label="Dismiss success message"
              className="rounded p-0.5 text-emerald-800 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              onClick={() => setSuccessMessage(null)}
              type="button"
            >
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
        )}

        {currentSummary?.status === 'error' && (
          <div
            className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            role="alert"
          >
            Device totals are unavailable.{' '}
            <button
              className="font-semibold underline underline-offset-2 hover:text-amber-950"
              onClick={retry}
              type="button"
            >
              Retry
            </button>
          </div>
        )}

        <section
          aria-label="Device summary"
          className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4"
        >
          <SummaryCard
            label="Total Devices"
            value={
              currentSummary?.status === 'success'
                ? currentSummary.summary.total_devices
                : undefined
            }
            tone="blue"
          />
          <SummaryCard
            label="Online Devices"
            value={
              currentSummary?.status === 'success'
                ? currentSummary.summary.online_count
                : undefined
            }
            tone="green"
          />
          <SummaryCard
            label="Offline Devices"
            value={
              currentSummary?.status === 'success'
                ? currentSummary.summary.offline_count
                : undefined
            }
            tone="red"
          />
        </section>

        <AnalyticsDashboard
          onRetry={retry}
          state={currentAnalytics ?? { status: 'loading' }}
        />

        <section
          aria-labelledby="inventory-title"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm shadow-slate-900/5"
        >
          <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <p className="mb-1 text-[10px] font-bold tracking-[0.16em] text-slate-500">
                OVERVIEW
              </p>
              <div className="flex items-center gap-3">
                <h2
                  className="text-lg font-bold tracking-tight text-slate-900"
                  id="inventory-title"
                >
                  Device inventory
                </h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  {currentInventory?.status === 'success'
                    ? `${currentInventory.devices.length} ${
                        currentInventory.devices.length === 1
                          ? 'device'
                          : 'devices'
                      }`
                    : '—'}
                </span>
              </div>
            </div>
            <button
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:w-auto"
              onClick={() => {
                setSuccessMessage(null)
                setIsAddDialogOpen(true)
              }}
              ref={addButtonRef}
              type="button"
            >
              <span aria-hidden="true" className="text-lg leading-none">
                +
              </span>
              Add device
            </button>
          </div>

          <div className="grid gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-[minmax(240px,1fr)_180px_180px_auto]">
            <div>
              <label
                className="sr-only"
                htmlFor="search-devices"
              >
                Search device names
              </label>
              <input
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                id="search-devices"
                onChange={(event) => updateFilter('search', event.currentTarget.value)}
                placeholder="Search device name…"
                type="search"
                value={filters.search}
              />
            </div>
            <div>
              <label className="sr-only" htmlFor="filter-status">
                Filter by status
              </label>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                id="filter-status"
                onChange={(event) => {
                  const value = event.currentTarget.value
                  if (value === 'all' || value === 'online' || value === 'offline') {
                    updateFilter('status', value)
                  }
                }}
                value={filters.status}
              >
                <option value="all">All statuses</option>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
              </select>
            </div>
            <div>
              <label className="sr-only" htmlFor="filter-device-type">
                Filter by device type
              </label>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-700 shadow-sm outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                id="filter-device-type"
                onChange={(event) => {
                  const value = event.currentTarget.value
                  if (
                    value === 'all' ||
                    value === 'router' ||
                    value === 'switch' ||
                    value === 'server'
                  ) {
                    updateFilter('deviceType', value)
                  }
                }}
                value={filters.deviceType}
              >
                <option value="all">All device types</option>
                <option value="router">Router</option>
                <option value="switch">Switch</option>
                <option value="server">Server</option>
              </select>
            </div>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!hasActiveFilters}
              onClick={clearFilters}
              type="button"
            >
              Clear filters
            </button>
          </div>

          {isInventoryLoading && (
            <div
              className="flex min-h-52 items-center justify-center gap-3 px-6 py-12 text-sm text-slate-500"
              role="status"
              aria-live="polite"
            >
              <span
                aria-hidden="true"
                className="size-5 animate-spin rounded-full border-2 border-slate-200 border-t-blue-700 motion-reduce:animate-none"
              />
              Loading device inventory…
            </div>
          )}

          {currentInventory?.status === 'error' && (
            <div
              className="flex min-h-52 flex-col items-center justify-center gap-3 px-6 py-12 text-center"
              role="alert"
            >
              <div>
                <h3 className="font-semibold text-slate-900">
                  Inventory unavailable
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {currentInventory.message}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Confirm the FastAPI service is running, then try again.
                </p>
              </div>
              <button
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                onClick={retry}
                type="button"
              >
                Retry
              </button>
            </div>
          )}

          {currentInventory?.status === 'success' &&
            currentInventory.devices.length === 0 && (
            <div
              className="flex min-h-52 flex-col items-center justify-center px-6 py-12 text-center"
              role="status"
            >
              <h3 className="font-semibold text-slate-900">
                {hasActiveFilters ? 'No matching devices' : 'No devices registered'}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                {hasActiveFilters
                  ? 'Try adjusting your search or filters.'
                  : 'Devices will appear here when they are added to NetPulse.'}
              </p>
            </div>
          )}

          {currentInventory?.status === 'success' &&
            currentInventory.devices.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <caption className="sr-only">
                  Network device inventory with identifiers, names, types, IP
                  addresses, and statuses.
                </caption>
                <thead className="bg-slate-50">
                  <tr>
                    <TableHeading>Device ID</TableHeading>
                    <TableHeading>Device name</TableHeading>
                    <TableHeading>Device type</TableHeading>
                    <TableHeading>IP address</TableHeading>
                    <TableHeading>Status</TableHeading>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {currentInventory.devices.map((device) => (
                    <tr
                      className="transition-colors hover:bg-slate-50/80"
                      key={device.device_id}
                    >
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs tabular-nums text-slate-500">
                        {device.device_id}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-sm font-semibold text-slate-900">
                        {device.name}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium capitalize text-slate-600">
                          {device.device_type}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs tabular-nums text-slate-600">
                        {device.ip_address}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4">
                        <StatusBadge status={device.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="flex flex-col gap-2 px-1 pt-4 text-xs text-slate-400 sm:flex-row sm:justify-between">
          <span>NetPulse Infrastructure Monitoring</span>
          {currentInventory?.status === 'success' && (
            <span aria-live="polite">
              Showing {currentInventory.devices.length}{' '}
              {currentInventory.devices.length === 1 ? 'device' : 'devices'}
            </span>
          )}
        </footer>
      </main>

      {isAddDialogOpen && (
        <AddDeviceDialog
          onClose={closeAddDialog}
          onCreated={handleDeviceCreated}
        />
      )}
    </div>
  )
}

interface SummaryCardProps {
  label: string
  value: number | undefined
  tone: 'blue' | 'green' | 'red'
}

const summaryToneClasses: Record<SummaryCardProps['tone'], string> = {
  blue: 'bg-blue-500',
  green: 'bg-emerald-500',
  red: 'bg-rose-500',
}

function SummaryCard({ label, value, tone }: SummaryCardProps) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/5 sm:min-h-32 sm:p-6">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span
          aria-hidden="true"
          className={`size-2.5 rounded-full ${summaryToneClasses[tone]}`}
        />
      </div>
      <p
        aria-live="polite"
        className="mt-5 text-3xl font-bold tracking-tight text-slate-900"
      >
        {value ?? '—'}
      </p>
    </article>
  )
}

function TableHeading({ children }: { children: string }) {
  return (
    <th
      className="whitespace-nowrap px-5 py-3.5 text-[10px] font-bold tracking-[0.1em] text-slate-500 uppercase"
      scope="col"
    >
      {children}
    </th>
  )
}

function StatusBadge({ status }: { status: DeviceStatus }) {
  const colors =
    status === 'online'
      ? 'bg-emerald-50 text-emerald-800'
      : 'bg-rose-50 text-rose-800'
  const dot = status === 'online' ? 'bg-emerald-500' : 'bg-rose-500'

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${colors}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  )
}

export default App
