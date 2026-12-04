import { useEffect, useMemo, useState } from 'react'
import './App.css'

type DeviceStatus = 'online' | 'offline'
type DeviceType = 'router' | 'switch' | 'server'

interface Device {
  device_id: string
  name: string
  device_type: DeviceType
  ip_address: string
  status: DeviceStatus
}

type InventoryState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; devices: Device[] }

interface DeviceSummary {
  total: number
  online: number
  offline: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseDeviceList(value: unknown): Device[] {
  if (!Array.isArray(value)) {
    throw new Error('The device service returned an unexpected response.')
  }

  return value.map((item, index) => {
    if (
      !isRecord(item) ||
      typeof item.device_id !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.ip_address !== 'string' ||
      (item.device_type !== 'router' &&
        item.device_type !== 'switch' &&
        item.device_type !== 'server') ||
      (item.status !== 'online' && item.status !== 'offline')
    ) {
      throw new Error(
        `The device service returned an invalid record at position ${index + 1}.`,
      )
    }

    return {
      device_id: item.device_id,
      name: item.name,
      device_type: item.device_type,
      ip_address: item.ip_address,
      status: item.status,
    }
  })
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return 'An unexpected error occurred while loading devices.'
}

function App() {
  const [inventory, setInventory] = useState<InventoryState>({
    status: 'loading',
  })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function loadDevices() {
      setInventory({ status: 'loading' })

      try {
        const response = await fetch('/devices', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })

        if (!response.ok) {
          throw new Error(`Could not load devices (HTTP ${response.status}).`)
        }

        const payload: unknown = await response.json()
        setInventory({ status: 'success', devices: parseDeviceList(payload) })
      } catch (error: unknown) {
        if (!controller.signal.aborted) {
          setInventory({ status: 'error', message: getErrorMessage(error) })
        }
      }
    }

    void loadDevices()

    return () => controller.abort()
  }, [retryCount])

  const summary = useMemo<DeviceSummary | null>(() => {
    if (inventory.status !== 'success') {
      return null
    }

    return inventory.devices.reduce<DeviceSummary>(
      (counts, device) => {
        counts.total += 1
        if (device.status === 'online') {
          counts.online += 1
        } else {
          counts.offline += 1
        }
        return counts
      },
      { total: 0, online: 0, offline: 0 },
    )
  }, [inventory])

  const retry = () => setRetryCount((count) => count + 1)

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            NP
          </div>
          <div>
            <p className="brand-eyebrow">NETWORK OPERATIONS</p>
            <h1>NetPulse</h1>
          </div>
        </div>
        <p className="header-caption">Device monitoring dashboard</p>
      </header>

      <main id="main-content" className="dashboard">
        <section className="page-heading" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">OVERVIEW</p>
            <h2 id="page-title">Network inventory</h2>
            <p className="page-description">
              A live view of registered infrastructure and device health.
            </p>
          </div>
          <span className="live-indicator">
            <span aria-hidden="true" />
            Live inventory
          </span>
        </section>

        <section className="summary-grid" aria-label="Device summary">
          <SummaryCard
            label="Total Devices"
            value={summary?.total}
            tone="blue"
          />
          <SummaryCard
            label="Online Devices"
            value={summary?.online}
            tone="green"
          />
          <SummaryCard
            label="Offline Devices"
            value={summary?.offline}
            tone="red"
          />
        </section>

        <section className="inventory-panel" aria-labelledby="inventory-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">OVERVIEW</p>
              <h2 id="inventory-title">Device inventory</h2>
            </div>
            <span className="device-count">
              {summary ? `${summary.total} devices` : '—'}
            </span>
          </div>

          {inventory.status === 'loading' && (
            <div className="message-state" role="status" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              Loading device inventory…
            </div>
          )}

          {inventory.status === 'error' && (
            <div className="message-state error-state" role="alert">
              <div>
                <h3>Inventory unavailable</h3>
                <p>{inventory.message}</p>
                <p className="error-hint">
                  Confirm the FastAPI service is running, then try again.
                </p>
              </div>
              <button className="retry-button" type="button" onClick={retry}>
                Retry
              </button>
            </div>
          )}

          {inventory.status === 'success' && inventory.devices.length === 0 && (
            <div className="message-state empty-state" role="status">
              <h3>No devices registered</h3>
              <p>Devices will appear here when they are added to NetPulse.</p>
            </div>
          )}

          {inventory.status === 'success' && inventory.devices.length > 0 && (
            <div className="table-scroll">
              <table>
                <caption className="visually-hidden">
                  Network device inventory with identifiers, names, types, IP
                  addresses, and statuses.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Device ID</th>
                    <th scope="col">Device name</th>
                    <th scope="col">Device type</th>
                    <th scope="col">IP address</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.devices.map((device, index) => (
                    <tr key={`${device.device_id}-${index}`}>
                      <td className="device-id">{device.device_id || '—'}</td>
                      <td className="device-name">{device.name || '—'}</td>
                      <td>
                        <span className="type-tag">{device.device_type}</span>
                      </td>
                      <td className="ip-address">{device.ip_address || '—'}</td>
                      <td>
                        <span className={`status-tag ${device.status}`}>
                          <span aria-hidden="true" />
                          {device.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="dashboard-footer">
          <span>NetPulse Infrastructure Monitoring</span>
          {inventory.status === 'success' && (
            <span>
              Showing {inventory.devices.length}{' '}
              {inventory.devices.length === 1 ? 'device' : 'devices'}
            </span>
          )}
        </footer>
      </main>
    </div>
  )
}

interface SummaryCardProps {
  label: string
  value: number | undefined
  tone: 'blue' | 'green' | 'red'
}

function SummaryCard({ label, value, tone }: SummaryCardProps) {
  return (
    <article className={`summary-card ${tone}`}>
      <div className="summary-card-heading">
        <p>{label}</p>
        <span aria-hidden="true" />
      </div>
      <p className="summary-value" aria-live="polite">
        {value ?? '—'}
      </p>
    </article>
  )
}

export default App
