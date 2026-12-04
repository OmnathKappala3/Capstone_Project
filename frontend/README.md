# NetPulse dashboard

The React + TypeScript dashboard connects to the NetPulse FastAPI API. Inventory, search, summary counts, and analytics come from the backend; the frontend does not contain a hardcoded device dataset.

## Contents

- [Run locally](#run-locally)
- [Authentication and roles](#authentication-and-roles)
- [Dashboard behavior](#dashboard-behavior)
- [Verify](#verify)

## Run locally

From the repository root, install the Python requirements and configure `.env` using the root [setup instructions](../README.md#setup-and-run). Start the API:

```bash
python -m uvicorn app.main:app --reload --port 8001
```

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the Vite URL shown in the terminal (normally [http://127.0.0.1:5173](http://127.0.0.1:5173)). Vite proxies `/auth`, `/devices`, and `/analytics` to `http://127.0.0.1:8001`.

## Authentication and roles

The login screen uses the active accounts created by `python -m scripts.seed_users` from the repository root. Set unique local `DEMO_ADMIN_PASSWORD` and `DEMO_VIEWER_PASSWORD` values in `.env` first; passwords and access tokens are never written to browser storage. A page refresh requires signing in again.

Both roles can read the dashboard. Admins can add devices and change device status. Viewers see read-only access. The API independently enforces these permissions; hiding a frontend control is not an authorization check. A protected-request `401` returns to login, while `403` keeps the viewer signed in and displays a permission error.

## Dashboard behavior

Search matches device names. Status and type filters can be combined with search and are sent to the backend. Summary cards use `/devices/summary`; the analytics panel uses `/analytics/devices` for device-type status bars, alert totals, repeated-alert devices, and latest alerts. Loading, retry, and empty states are available. Admin writes refresh inventory and analytics.

React renders API values as text rather than injecting HTML. Logout clears the current profile/token and unmounts dashboard state; in-flight requests are canceled or ignored.

## Verify

Run from this directory:

```bash
npm run lint
npm run build
```

Run backend authentication and route-permission tests from the repository root with `python -m pytest -q`.
