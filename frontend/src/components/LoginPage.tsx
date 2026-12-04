import { useState, type FormEvent } from 'react'
import { ApiError } from '../api/client'
import { useAuth } from '../auth/useAuth'

function getLoginError(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'The username or password is incorrect.'
  }
  if (error instanceof TypeError) {
    return 'NetPulse is unavailable. Check that the API is running, then try again.'
  }
  return 'Sign-in failed. Please try again.'
}

export default function LoginPage() {
  const { isAuthenticating, login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)
    try {
      await login(username.trim(), password)
      setPassword('')
    } catch (error: unknown) {
      setPassword('')
      setErrorMessage(getLoginError(error))
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_top_left,_#1e3a8a_0%,_#0f172a_48%,_#020617_100%)] px-4 py-8 sm:px-6 sm:py-12">
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 top-1/4 size-96 rounded-full bg-blue-500/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 bottom-0 size-[30rem] rounded-full bg-cyan-400/10 blur-3xl" />
      <div className="relative grid w-full max-w-6xl overflow-hidden rounded-[2rem] border border-white/20 bg-white shadow-[0_35px_100px_-35px_rgba(2,6,23,0.75)] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative hidden min-h-[680px] flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 p-10 text-white lg:flex xl:p-12">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-20 size-96 rounded-full border border-cyan-100/10"
          />
          <div
            aria-hidden="true"
            className="absolute -right-8 -top-4 size-64 rounded-full border border-cyan-100/10"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-400 text-sm font-extrabold shadow-lg shadow-cyan-950/40">
                NP
              </span>
              <span className="text-xl font-bold tracking-tight">NetPulse</span>
            </div>
            <p className="mt-20 max-w-md text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
              Clarity for every
              <br />
              connection.
            </p>
            <p className="mt-5 max-w-sm text-base leading-7 text-blue-100/80">
              Monitor your infrastructure, understand device health, and respond to alerts from one secure workspace.
            </p>
            <div className="mt-10 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur-sm">
              <span className="flex size-10 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-200">
                <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24">
                  <path d="M4 12h4l2.2-6 3.6 12 2.2-6H20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
                </svg>
              </span>
              <span>
                <span className="block text-sm font-semibold text-white">Fleet health at a glance</span>
                <span className="mt-0.5 block text-xs text-blue-100/60">Inventory, status, and alerts in one place</span>
              </span>
            </div>
          </div>
          <div className="relative flex items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-blue-100/70">
            <span>Protected by role-based access</span>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/10 px-3 py-1.5 font-medium text-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-300 shadow-[0_0_12px_2px_rgba(110,231,183,0.3)]" />
              Secure sign-in
            </span>
          </div>
        </section>

        <section className="flex min-h-[620px] flex-col justify-center bg-[linear-gradient(145deg,#ffffff_0%,#f8faff_100%)] px-6 py-10 sm:px-12 lg:px-14 xl:px-16">
          <div className="mb-10 lg:hidden">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-700 to-cyan-500 text-sm font-extrabold text-white shadow-lg shadow-blue-700/20">
                NP
              </span>
              <span className="text-xl font-bold tracking-tight text-slate-900">
                NetPulse
              </span>
            </div>
          </div>
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-[10px] font-bold tracking-[0.14em] text-blue-700">
              <svg aria-hidden="true" className="size-3.5" fill="none" viewBox="0 0 20 20">
                <path d="M6.5 8V6a3.5 3.5 0 1 1 7 0v2m-8 0h9a1.5 1.5 0 0 1 1.5 1.5v6A1.5 1.5 0 0 1 14.5 17h-9A1.5 1.5 0 0 1 4 15.5v-6A1.5 1.5 0 0 1 5.5 8Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
              </svg>
              SECURE ACCESS
            </p>
            <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              Welcome back.
            </h1>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              Sign in to continue to your network operations dashboard.
            </p>
          </div>

          <form className="mt-9 space-y-5" onSubmit={handleSubmit}>
            <div>
              <label
                className="mb-2 block text-sm font-semibold text-slate-700"
                htmlFor="login-username"
              >
                Username
              </label>
              <input
                autoComplete="username"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-900 shadow-sm shadow-slate-900/[0.03] outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                id="login-username"
                maxLength={64}
                onChange={(event) => setUsername(event.currentTarget.value)}
                required
                value={username}
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label
                  className="block text-sm font-semibold text-slate-700"
                  htmlFor="login-password"
                >
                  Password
                </label>
                <button
                  aria-pressed={showPassword}
                  className="rounded text-xs font-semibold text-blue-700 hover:text-blue-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  onClick={() => setShowPassword((shown) => !shown)}
                  type="button"
                >
                  {showPassword ? 'Hide password' : 'Show password'}
                </button>
              </div>
              <input
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-900 shadow-sm shadow-slate-900/[0.03] outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                id="login-password"
                maxLength={128}
                onChange={(event) => setPassword(event.currentTarget.value)}
                required
                type={showPassword ? 'text' : 'password'}
                value={password}
              />
            </div>

            {errorMessage && (
              <p
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                role="alert"
              >
                {errorMessage}
              </p>
            )}

            <button
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 px-4 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-700/20 transition duration-200 hover:-translate-y-0.5 hover:from-blue-800 hover:to-indigo-800 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
              disabled={isAuthenticating}
              type="submit"
            >
              {isAuthenticating && (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                />
              )}
              {isAuthenticating ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-8 flex items-start gap-2.5 border-t border-slate-200/80 pt-5 text-xs leading-5 text-slate-400">
            <svg aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-400" fill="none" viewBox="0 0 20 20">
              <path d="M6.5 8V6a3.5 3.5 0 1 1 7 0v2m-8 0h9A1.5 1.5 0 0 1 16 9.5v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 15.5v-6A1.5 1.5 0 0 1 5.5 8Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.4" />
            </svg>
            <p>
              Your session stays in memory only. For your security, you’ll need to sign in again after refreshing the page.
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
