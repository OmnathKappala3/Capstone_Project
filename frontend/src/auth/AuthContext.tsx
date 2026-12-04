import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { authenticate, getCurrentProfile, type AuthUser } from '../api/auth'
import {
  setAccessToken,
  setUnauthorizedHandler,
} from '../api/client'
import { AuthContext } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isAuthenticating, setIsAuthenticating] = useState(false)
  const generation = useRef(0)

  const logout = useCallback(() => {
    generation.current += 1
    setAccessToken(null)
    setUser(null)
    setIsAuthenticating(false)
  }, [])

  const login = useCallback(
    async (username: string, password: string) => {
      const currentGeneration = ++generation.current
      setAccessToken(null)
      setUser(null)
      setIsAuthenticating(true)

      try {
        const token = await authenticate(username, password)
        if (generation.current !== currentGeneration) {
          return
        }
        setAccessToken(token.access_token)
        const profile = await getCurrentProfile()
        if (generation.current === currentGeneration) {
          setUser(profile)
        }
      } catch (error: unknown) {
        if (generation.current === currentGeneration) {
          setAccessToken(null)
          setUser(null)
        }
        throw error
      } finally {
        if (generation.current === currentGeneration) {
          setIsAuthenticating(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    setUnauthorizedHandler(logout)
    return () => setUnauthorizedHandler(null)
  }, [logout])

  const value = useMemo(
    () => ({ user, isAuthenticating, login, logout }),
    [user, isAuthenticating, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
