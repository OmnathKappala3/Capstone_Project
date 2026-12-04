import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AnalyticsDashboard from './components/AnalyticsDashboard'
import AddDeviceDialog from './components/AddDeviceDialog'
import {
  ApiError,
  getDeviceAnalytics,
  getDeviceSummary,
  getDevices,
  updateDeviceStatus,
  type Device,
  type DeviceAnalytics,
  type DeviceStatus,
  type DeviceSummary,
  type DeviceType,
} from './api/devices'
import { useAuth } from './auth/useAuth'
import LoginPage from './components/LoginPage'
import type { AuthUser } from './api/auth'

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

function Dashboard({ user }: { user: AuthUser }) {
  const { logout } = useAuth()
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
  const [writeError, setWriteError] = useState<string | null>(null)
  const [updatingDeviceId, setUpdatingDeviceId] = useState<string | null>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const writeControllerRef = useRef<AbortController | null>(null)

  useEffect(
    () => () => writeControllerRef.current?.abort(),
    [],
  )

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

  async function handleStatusChange(device: Device, nextStatus: DeviceStatus) {
    setWriteError(null)
    setSuccessMessage(null)
    setUpdatingDeviceId(device.device_id)
    const controller = new AbortController()
    writeControllerRef.current = controller
    try {
      await updateDeviceStatus(device.device_id, nextStatus, controller.signal)
      setSuccessMessage(`${device.name} is now ${nextStatus}.`)
      setRefreshKey((key) => key + 1)
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        return
      }
      setWriteError(
        error instanceof ApiError && error.status === 403
          ? 'Your account does not have permission to change device status.'
          : 'The device status could not be updated. Please try again.',
      )
    } finally {
      if (writeControllerRef.current === controller) {
        writeControllerRef.current = null
        if (!controller.signal.aborted) {
          setUpdatingDeviceId(null)
        }
      }
    }
  }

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
    <div className="min-h-screen bg-[linear-gradient(180deg,#f8fbff_0%,#f3f6fb_48%,#f7f9fc_100%)] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-white/70 bg-white/85 shadow-[0_8px_30px_-24px_rgba(15,23,42,0.35)] backdrop-blur-xl">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-700 to-cyan-500 text-sm font-extrabold tracking-tight text-white shadow-lg shadow-blue-700/20"
            >
              NP
            </div>
            <div>
              <p className="text-[9px] font-bold tracking-[0.2em] text-slate-400">
                NETWORK OPERATIONS
              </p>
              <h1 className="mt-0.5 text-lg font-bold tracking-tight text-slate-950">
                NetPulse
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-2.5 py-1.5 shadow-sm sm:px-3">
              <span
                aria-hidden="true"
                className="flex size-8 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
              >
                {user.username.slice(0, 1).toUpperCase()}
              </span>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold text-slate-800">
                  {user.username}
                </p>
                <p className="text-[9px] font-bold tracking-[0.14em] text-blue-700 uppercase">
                  {user.role}
                </p>
              </div>
            </div>
            <button
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:px-4 sm:text-sm"
              onClick={logout}
              type="button"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pb-8 pt-8 sm:px-6 sm:pt-10 lg:px-8">
        <section
          aria-labelledby="page-title"
          className="relative mb-7 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 px-6 py-7 text-white shadow-xl shadow-blue-950/10 sm:px-8 sm:py-9"
        >
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 size-96 rounded-full border border-white/10" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-4 -top-16 size-64 rounded-full border border-cyan-200/10" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-200/20 bg-white/10 px-3 py-1.5 text-[10px] font-bold tracking-[0.16em] text-cyan-100 uppercase">
                <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-cyan-300" />
                Operations overview
              </span>
              <h2
                className="text-3xl font-bold tracking-tight text-white sm:text-4xl"
                id="page-title"
              >
                Network inventory
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80 sm:text-base">
                One clear view of your infrastructure, device health, and active alerts.
              </p>
            </div>
            <div className="flex w-fit items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.08] px-4 py-3 backdrop-blur-md">
              <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300">
                <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
                  <path d="M4 12h4l2.2-6 3.6 12 2.2-6H20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                </svg>
              </span>
              <span>
                <span className="block text-[9px] font-bold tracking-[0.16em] text-blue-100/60 uppercase">Workspace</span>
                <span className="mt-0.5 block text-sm font-semibold text-white">Infrastructure health</span>
              </span>
            </div>
          </div>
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

        {writeError && (
          <p
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            role="alert"
          >
            {writeError}
          </p>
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
          className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-3"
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
          className="overflow-hidden rounded-[1.5rem] border border-slate-200/80 bg-white shadow-[0_18px_50px_-36px_rgba(15,23,42,0.35)]"
        >
          <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <p className="mb-1 text-[9px] font-bold tracking-[0.18em] text-blue-600">
                YOUR FLEET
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
            {user.role === 'admin' ? (
              <button
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 sm:w-auto"
                onClick={() => {
                  setSuccessMessage(null)
                  setWriteError(null)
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
            ) : (
              <span className="w-fit rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
                Read-only access
              </span>
            )}
          </div>

          <div className="grid gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-[minmax(240px,1fr)_180px_180px_auto]">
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
                    {user.role === 'admin' && (
                      <TableHeading>Admin action</TableHeading>
                    )}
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
                      {user.role === 'admin' && (
                        <td className="whitespace-nowrap px-5 py-4">
                          <label
                            className="sr-only"
                            htmlFor={`status-${device.device_id}`}
                          >
                            Change status for {device.name}
                          </label>
                          <select
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100 disabled:opacity-50"
                            disabled={updatingDeviceId !== null}
                            id={`status-${device.device_id}`}
                            onChange={(event) => {
                              const value = event.currentTarget.value
                              if (value === 'online' || value === 'offline') {
                                void handleStatusChange(device, value)
                              }
                            }}
                            value={device.status}
                          >
                            <option value="online">Online</option>
                            <option value="offline">Offline</option>
                          </select>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="flex flex-col gap-2 px-1 pt-5 text-[11px] text-slate-400 sm:flex-row sm:justify-between">
          <span>NetPulse · Infrastructure monitoring</span>
          {currentInventory?.status === 'success' && (
            <span aria-live="polite">
              Showing {currentInventory.devices.length}{' '}
              {currentInventory.devices.length === 1 ? 'device' : 'devices'}
            </span>
          )}
        </footer>
      </main>

      {isAddDialogOpen && user.role === 'admin' && (
        <AddDeviceDialog
          onClose={closeAddDialog}
          onCreated={handleDeviceCreated}
        />
      )}
    </div>
  )
}

function App() {
  const { user } = useAuth()
  return user ? <Dashboard user={user} /> : <LoginPage />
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
  const details: Record<SummaryCardProps['tone'], string> = {
    blue: 'Across your registered inventory',
    green: 'Currently reporting healthy',
    red: 'May need your attention',
  }

  return (
    <article className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_14px_38px_-30px_rgba(15,23,42,0.5)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_20px_44px_-30px_rgba(15,23,42,0.38)] sm:min-h-36 sm:p-6">
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-1 ${summaryToneClasses[tone]}`}
      />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold tracking-[0.16em] text-slate-500 uppercase">
          {label}
        </p>
        <span
          aria-hidden="true"
          className={`flex size-8 items-center justify-center rounded-xl ${
            tone === 'blue'
              ? 'bg-blue-50 text-blue-600'
              : tone === 'green'
                ? 'bg-emerald-50 text-emerald-600'
                : 'bg-rose-50 text-rose-600'
          }`}
        >
          <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 20 20">
            <path d="M4 15V9m6 6V5m6 10v-4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          </svg>
        </span>
      </div>
      <p
        aria-live="polite"
        className="mt-4 text-4xl font-bold tracking-tight text-slate-950 tabular-nums"
      >
        {value ?? '—'}
      </p>
      <p className="mt-1 text-xs text-slate-500">{details[tone]}</p>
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
