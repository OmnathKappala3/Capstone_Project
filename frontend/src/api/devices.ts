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
