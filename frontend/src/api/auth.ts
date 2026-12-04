import { requestJson } from './client'

export type UserRole = 'admin' | 'viewer'

export interface AuthUser {
  id: number
  username: string
  role: UserRole
  is_active: boolean
  created_at: string
}

interface TokenResponse {
  access_token: string
  token_type: 'bearer'
  expires_in: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseTokenResponse(value: unknown): TokenResponse {
  if (
    !isRecord(value) ||
    typeof value.access_token !== 'string' ||
    value.token_type !== 'bearer' ||
    typeof value.expires_in !== 'number' ||
    !Number.isInteger(value.expires_in) ||
    value.expires_in <= 0
  ) {
    throw new Error('The authentication service returned an invalid token.')
  }

  return {
    access_token: value.access_token,
    token_type: 'bearer',
    expires_in: value.expires_in,
  }
}

function parseUser(value: unknown): AuthUser {
  if (
    !isRecord(value) ||
    typeof value.id !== 'number' ||
    !Number.isInteger(value.id) ||
    typeof value.username !== 'string' ||
    (value.role !== 'admin' && value.role !== 'viewer') ||
    typeof value.is_active !== 'boolean' ||
    typeof value.created_at !== 'string' ||
    Number.isNaN(Date.parse(value.created_at))
  ) {
    throw new Error('The authentication service returned an invalid profile.')
  }

  return {
    id: value.id,
    username: value.username,
    role: value.role,
    is_active: value.is_active,
    created_at: value.created_at,
  }
}

export async function authenticate(
  username: string,
  password: string,
): Promise<TokenResponse> {
  const payload = await requestJson('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
  return parseTokenResponse(payload)
}

export async function getCurrentProfile(): Promise<AuthUser> {
  const payload = await requestJson('/auth/me')
  return parseUser(payload)
}
