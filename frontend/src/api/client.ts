export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
let accessToken: string | null = null
let unauthorizedHandler: (() => void) | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

export async function requestJson(
  path: string,
  options: RequestInit = {},
): Promise<unknown> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  const requestUrl = `${API_BASE_URL}${path}`
  const backendOrigin = new URL(
    API_BASE_URL || window.location.origin,
    window.location.origin,
  ).origin
  const targetOrigin = new URL(requestUrl, window.location.origin).origin
  const isLoginRequest = path === '/auth/login'
  if (accessToken && targetOrigin === backendOrigin && !isLoginRequest) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }

  const response = await fetch(requestUrl, { ...options, headers })
  if (!response.ok) {
    if (response.status === 401 && accessToken && !isLoginRequest) {
      accessToken = null
      unauthorizedHandler?.()
    }
    const errorBody: unknown = await response.json().catch(() => undefined)
    throw new ApiError(
      getDetailMessage(errorBody) ??
        `Request failed with HTTP ${response.status}.`,
      response.status,
    )
  }

  return response.json() as Promise<unknown>
}
