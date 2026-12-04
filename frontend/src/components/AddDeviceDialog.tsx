import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ApiError,
  createDevice,
  deviceTypes,
  type Device,
  type DeviceType,
} from '../api/devices'

interface AddDeviceDialogProps {
  onClose: () => void
  onCreated: (device: Device) => void
}

const ipv4Pattern =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

function getSubmissionError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return error.message
    }
    if (error.status === 422) {
      return `Please check the device details. ${error.message}`
    }
    return error.message
  }
  if (error instanceof TypeError) {
    return 'Could not reach NetPulse. Check that the backend is running and try again.'
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'The device could not be registered. Please try again.'
}

function isDeviceType(value: string): value is DeviceType {
  return deviceTypes.some((deviceType) => deviceType === value)
}

function AddDeviceDialog({ onClose, onCreated }: AddDeviceDialogProps) {
  const dialogRef = useRef<HTMLElement>(null)
  const deviceIdRef = useRef<HTMLInputElement>(null)
  const requestControllerRef = useRef<AbortController | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    deviceIdRef.current?.focus()
  }, [])

  useEffect(
    () => () => requestControllerRef.current?.abort(),
    [],
  )

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose()
        return
      }

      if (event.key === 'Tab') {
        const focusableElements =
          dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
          )
        const firstElement = focusableElements?.item(0)
        const lastElement = focusableElements?.item(
          (focusableElements.length ?? 0) - 1,
        )

        if (firstElement && lastElement && event.shiftKey &&
          document.activeElement === firstElement) {
          event.preventDefault()
          lastElement.focus()
        } else if (
          firstElement &&
          lastElement &&
          !event.shiftKey &&
          document.activeElement === lastElement
        ) {
          event.preventDefault()
          firstElement.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSubmitting, onClose])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)

    const formData = new FormData(event.currentTarget)
    const deviceId = String(formData.get('device_id') ?? '').trim()
    const name = String(formData.get('name') ?? '').trim()
    const typeValue = String(formData.get('device_type') ?? '')
    const ipAddress = String(formData.get('ip_address') ?? '').trim()

    if (!deviceId || !name || !ipAddress || !isDeviceType(typeValue)) {
      setErrorMessage('Complete every required field before submitting.')
      return
    }
    if (!ipv4Pattern.test(ipAddress)) {
      setErrorMessage('Enter a valid IPv4 address, such as 192.168.10.1.')
      return
    }

    setIsSubmitting(true)
    const controller = new AbortController()
    requestControllerRef.current = controller
    try {
      const device = await createDevice({
        device_id: deviceId,
        name,
        device_type: typeValue,
        ip_address: ipAddress,
      }, controller.signal)
      setIsSubmitting(false)
      onCreated(device)
    } catch (error: unknown) {
      if (!controller.signal.aborted) {
        setErrorMessage(getSubmissionError(error))
        setIsSubmitting(false)
      }
    } finally {
      if (requestControllerRef.current === controller) {
        requestControllerRef.current = null
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <section
        aria-labelledby="add-device-title"
        aria-modal="true"
        className="max-h-[calc(100vh-2rem)] w-full max-w-xl overflow-y-auto rounded-[1.75rem] border border-white/60 bg-white shadow-[0_30px_90px_-28px_rgba(2,6,23,0.65)]"
        ref={dialogRef}
        role="dialog"
      >
        <div className="flex items-start justify-between border-b border-slate-100 bg-[linear-gradient(145deg,#ffffff_0%,#f4f8ff_100%)] px-6 py-6 sm:px-7">
          <div>
            <p className="text-xs font-bold tracking-[0.16em] text-blue-700">
              DEVICE MANAGEMENT
            </p>
            <h2
              className="mt-1 text-xl font-semibold tracking-tight text-slate-900"
              id="add-device-title"
            >
              Add a device
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Register a device in the NetPulse inventory.
            </p>
          </div>
          <button
            aria-label="Close add device form"
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isSubmitting}
            onClick={onClose}
            type="button"
          >
            <span aria-hidden="true" className="text-xl leading-none">
              &times;
            </span>
          </button>
        </div>

        <form className="space-y-5 px-6 py-6 sm:px-7" onSubmit={handleSubmit}>
          <div>
            <label
              className="mb-1.5 block text-sm font-medium text-slate-700"
              htmlFor="device-id"
            >
              Device ID <span className="text-rose-600">*</span>
            </label>
            <input
              autoComplete="off"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
              id="device-id"
              name="device_id"
              placeholder="RTR-106"
              ref={deviceIdRef}
              required
            />
          </div>

          <div>
            <label
              className="mb-1.5 block text-sm font-medium text-slate-700"
              htmlFor="device-name"
            >
              Device name <span className="text-rose-600">*</span>
            </label>
            <input
              autoComplete="off"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
              id="device-name"
              name="name"
              placeholder="Chennai-Edge-Router"
              required
            />
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label
                className="mb-1.5 block text-sm font-medium text-slate-700"
                htmlFor="device-type"
              >
                Device type <span className="text-rose-600">*</span>
              </label>
              <select
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
                defaultValue=""
                id="device-type"
                name="device_type"
                required
              >
                <option disabled value="">
                  Select a type
                </option>
                {deviceTypes.map((deviceType) => (
                  <option key={deviceType} value={deviceType}>
                    {deviceType[0].toUpperCase() + deviceType.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                className="mb-1.5 block text-sm font-medium text-slate-700"
                htmlFor="ip-address"
              >
                IPv4 address <span className="text-rose-600">*</span>
              </label>
              <input
                autoComplete="off"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-3 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100"
                id="ip-address"
                inputMode="decimal"
                maxLength={15}
                name="ip_address"
                placeholder="192.168.80.10"
                required
              />
            </div>
          </div>

          {errorMessage && (
            <p
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
              role="alert"
            >
              {errorMessage}
            </p>
          )}

          <p className="text-xs text-slate-500">
            New devices are registered with online status. Device IDs must be
            unique.
          </p>

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <button
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isSubmitting}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-700 to-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-700/15 transition hover:-translate-y-0.5 hover:from-blue-800 hover:to-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting && (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                />
              )}
              {isSubmitting ? 'Registering…' : 'Register device'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default AddDeviceDialog
