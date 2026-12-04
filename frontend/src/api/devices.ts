export const deviceTypes = ['router', 'switch', 'server'] as const
export const deviceStatuses = ['online', 'offline'] as const

export type DeviceType = (typeof deviceTypes)[number]
export type DeviceStatus = (typeof deviceStatuses)[number]

export interface Device {
  device_id: string
  name: string
  device_type: DeviceType
  ip_address: string
  status: DeviceStatus
}

export interface NewDevice {
  device_id: string
  name: string
  device_type: DeviceType
  ip_address: string
}

export interface DeviceSummary {
  total_devices: number
  online_count: number
  offline_count: number
}

export interface DeviceTypeBreakdown {
  device_type: string
  total_count: number
  online_count: number
  offline_count: number
}

export interface DeviceAlertCount {
  device_id: string
  device_name: string
  alert_count: number
}

export interface LatestDeviceAlert {
  alert_id: number
  device_id: string
  device_name: string
  message: string
  timestamp: string
}

export interface DeviceAnalytics {
  total_devices: number
  online_count: number
  offline_count: number
  device_type_breakdown: DeviceTypeBreakdown[]
  total_alerts: number
  alert_counts_by_device: DeviceAlertCount[]
  repeated_alert_devices: DeviceAlertCount[]
  repeated_alert_device_count: number
  latest_alerts: LatestDeviceAlert[]
}

export interface DeviceFilters {
  search: string
  status: DeviceStatus | 'all'
  deviceType: DeviceType | 'all'
}

export class ApiError extends Error {
  readonly status: number

  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDeviceType(value: unknown): value is DeviceType {
  return deviceTypes.some((deviceType) => deviceType === value)
}

function isDeviceStatus(value: unknown): value is DeviceStatus {
  return deviceStatuses.some((status) => status === value)
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function parseDevice(value: unknown, index: number): Device {
  if (
    !isRecord(value) ||
    typeof value.device_id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.ip_address !== 'string' ||
    !isDeviceType(value.device_type) ||
    !isDeviceStatus(value.status)
  ) {
    throw new Error(
      `The device service returned an invalid record at position ${index + 1}.`,
    )
  }

  return {
    device_id: value.device_id,
    name: value.name,
    device_type: value.device_type,
    ip_address: value.ip_address,
    status: value.status,
  }
}

function parseDeviceList(value: unknown): Device[] {
  if (!Array.isArray(value)) {
    throw new Error('The device service returned an unexpected response.')
  }

  return value.map(parseDevice)
}

function parseDeviceSummary(value: unknown): DeviceSummary {
  if (!isRecord(value)) {
    throw new Error('The device service returned an invalid summary.')
  }

  const { total_devices, online_count, offline_count } = value
  if (
    !isNonNegativeInteger(total_devices) ||
    !isNonNegativeInteger(online_count) ||
    !isNonNegativeInteger(offline_count) ||
    total_devices !== online_count + offline_count
  ) {
    throw new Error('The device service returned an invalid summary.')
  }

  return { total_devices, online_count, offline_count }
}

function parseDeviceTypeBreakdown(
  value: unknown,
  index: number,
): DeviceTypeBreakdown {
  if (
    !isRecord(value) ||
    typeof value.device_type !== 'string' ||
    !isNonNegativeInteger(value.total_count) ||
    !isNonNegativeInteger(value.online_count) ||
    !isNonNegativeInteger(value.offline_count) ||
    value.total_count !== value.online_count + value.offline_count
  ) {
    throw new Error(
      `The analytics service returned an invalid device-type record at position ${index + 1}.`,
    )
  }

  return {
    device_type: value.device_type,
    total_count: value.total_count,
    online_count: value.online_count,
    offline_count: value.offline_count,
  }
}

function parseDeviceAlertCount(
  value: unknown,
  index: number,
): DeviceAlertCount {
  if (
    !isRecord(value) ||
    typeof value.device_id !== 'string' ||
    typeof value.device_name !== 'string' ||
    !isNonNegativeInteger(value.alert_count)
  ) {
    throw new Error(
      `The analytics service returned an invalid alert-count record at position ${index + 1}.`,
    )
  }

  return {
    device_id: value.device_id,
    device_name: value.device_name,
    alert_count: value.alert_count,
  }
}

function parseLatestDeviceAlert(
  value: unknown,
  index: number,
): LatestDeviceAlert {
  if (
    !isRecord(value) ||
    !isNonNegativeInteger(value.alert_id) ||
    typeof value.device_id !== 'string' ||
    typeof value.device_name !== 'string' ||
    typeof value.message !== 'string' ||
    typeof value.timestamp !== 'string' ||
    Number.isNaN(Date.parse(value.timestamp))
  ) {
    throw new Error(
      `The analytics service returned an invalid latest-alert record at position ${index + 1}.`,
    )
  }

  return {
    alert_id: value.alert_id,
    device_id: value.device_id,
    device_name: value.device_name,
    message: value.message,
    timestamp: value.timestamp,
  }
}

function parseAnalyticsList<Value>(
  value: unknown,
  parseItem: (item: unknown, index: number) => Value,
  errorMessage: string,
): Value[] {
  if (!Array.isArray(value)) {
    throw new Error(errorMessage)
  }
  return value.map(parseItem)
}

function parseDeviceAnalytics(value: unknown): DeviceAnalytics {
  if (!isRecord(value)) {
    throw new Error('The analytics service returned an invalid response.')
  }

  const {
    total_devices,
    online_count,
    offline_count,
    device_type_breakdown,
    total_alerts,
    alert_counts_by_device,
    repeated_alert_devices,
    repeated_alert_device_count,
    latest_alerts,
  } = value
  if (
    !isNonNegativeInteger(total_devices) ||
    !isNonNegativeInteger(online_count) ||
    !isNonNegativeInteger(offline_count) ||
    !isNonNegativeInteger(total_alerts) ||
    !isNonNegativeInteger(repeated_alert_device_count) ||
    total_devices !== online_count + offline_count
  ) {
    throw new Error('The analytics service returned invalid totals.')
  }

  const parsedDeviceTypes = parseAnalyticsList(
    device_type_breakdown,
    parseDeviceTypeBreakdown,
    'The analytics service returned an invalid device-type breakdown.',
  )
  const parsedAlertCounts = parseAnalyticsList(
    alert_counts_by_device,
    parseDeviceAlertCount,
    'The analytics service returned invalid per-device alert counts.',
  )
  const parsedRepeatedDevices = parseAnalyticsList(
    repeated_alert_devices,
    parseDeviceAlertCount,
    'The analytics service returned an invalid repeated-alert list.',
  )
  const parsedLatestAlerts = parseAnalyticsList(
    latest_alerts,
    parseLatestDeviceAlert,
    'The analytics service returned an invalid latest-alert list.',
  )

  if (
    repeated_alert_device_count !== parsedRepeatedDevices.length ||
    parsedRepeatedDevices.some((device) => device.alert_count < 2)
  ) {
    throw new Error('The analytics service returned inconsistent repeated-alert totals.')
  }

  return {
    total_devices,
    online_count,
    offline_count,
    device_type_breakdown: parsedDeviceTypes,
    total_alerts,
    alert_counts_by_device: parsedAlertCounts,
    repeated_alert_devices: parsedRepeatedDevices,
    repeated_alert_device_count,
    latest_alerts: parsedLatestAlerts,
  }
}

function getDetailMessage(value: unknown): string | undefined {
  if (!isRecord(value)) {
    return undefined
  }

  if (typeof value.detail === 'string' && value.detail.trim()) {
    return value.detail
  }

  if (Array.isArray(value.detail)) {
    const messages = value.detail.flatMap((item) => {
      if (!isRecord(item) || typeof item.msg !== 'string') {
        return []
      }

      const location = Array.isArray(item.loc)
        ? item.loc.filter((part) => typeof part === 'string').join('.')
        : ''
      return [location ? `${location}: ${item.msg}` : item.msg]
    })
    if (messages.length > 0) {
      return messages.join(' ')
    }
  }

  return undefined
}

async function requestJson(
  path: string,
  options: RequestInit = {},
): Promise<unknown> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(path, { ...options, headers })
  if (!response.ok) {
    const errorBody: unknown = await response.json().catch(() => undefined)
    throw new ApiError(
      getDetailMessage(errorBody) ??
        `Request failed with HTTP ${response.status}.`,
      response.status,
    )
  }

  return response.json() as Promise<unknown>
}

export async function getDevices(
  filters: DeviceFilters,
  signal: AbortSignal,
): Promise<Device[]> {
  const params = new URLSearchParams()
  const search = filters.search.trim()
  if (search) {
    params.set('search', search)
  }
  if (filters.status !== 'all') {
    params.set('status', filters.status)
  }
  if (filters.deviceType !== 'all') {
    params.set('device_type', filters.deviceType)
  }

  const query = params.toString()
  const payload = await requestJson(`/devices${query ? `?${query}` : ''}`, {
    signal,
  })
  return parseDeviceList(payload)
}

export async function getDeviceSummary(
  signal: AbortSignal,
): Promise<DeviceSummary> {
  const payload = await requestJson('/devices/summary', { signal })
  return parseDeviceSummary(payload)
}

export async function getDeviceAnalytics(
  signal: AbortSignal,
): Promise<DeviceAnalytics> {
  const payload = await requestJson('/analytics/devices', { signal })
  return parseDeviceAnalytics(payload)
}

export async function createDevice(
  device: NewDevice,
  signal?: AbortSignal,
): Promise<Device> {
  const payload = await requestJson('/devices', {
    method: 'POST',
    body: JSON.stringify(device),
    signal,
  })
  return parseDevice(payload, 0)
}
