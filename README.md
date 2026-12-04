# NetPulse

**A secure network-inventory and operations dashboard built with FastAPI, SQLite, React, and TypeScript.**

NetPulse helps operators review device health, search and filter inventory, and monitor alerts. The API protects inventory and analytics behind authentication; only administrators can register devices or change device status.

> This repository also contains a separate Django learning capstone in [`capStoneProject8/`](capStoneProject8/README.md). It has its own dependencies, settings, and database and is not part of the FastAPI application described below.

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Technology](#technology)
- [Quick start](#quick-start)
- [Login and roles](#login-and-roles)
- [Dashboard guide](#dashboard-guide)
- [API reference](#api-reference)
- [Architecture](#architecture)
- [Database and demo data](#database-and-demo-data)
- [Security notes](#security-notes)
- [Tests and quality checks](#tests-and-quality-checks)
- [Troubleshooting](#troubleshooting)
- [Related documentation](#related-documentation)

## Screenshots

These captures show the responsive sign-in page and an authenticated administrator dashboard with local demonstration data. They contain no passwords or access tokens. Select an image to open it at full size.

<p align="center">
  <a href="./docs/screenshots/netpulse-login.png">
    <img src="./docs/screenshots/netpulse-login.png" alt="NetPulse secure sign-in page" width="760">
  </a>
</p>

<p align="center">
  <a href="./docs/screenshots/netpulse-dashboard.png">
    <img src="./docs/screenshots/netpulse-dashboard.png" alt="Authenticated NetPulse dashboard showing device totals, analytics, alerts, and inventory" width="900">
  </a>
</p>

## Features

- Authenticated device inventory with search, status/type filters, and summary counts.
- Fleet analytics for device health, alert totals, repeated-alert devices, and recent alerts.
- Admin-only device registration and status changes; viewers have read-only access.
- Password hashing with Argon2 and short-lived signed access tokens.
- Request validation, safe error responses, security headers, restrictive CORS, and request IDs.
- Responsive React interface with loading, empty, retry, and permission-error states.
- SQLite persistence for devices, alerts, and user accounts.

## Technology

| Layer | Technology |
| --- | --- |
| API | Python, FastAPI, Pydantic, Uvicorn |
| Data access | SQLAlchemy |
| Database | SQLite |
| Authentication | Argon2 password hashing, HS256 JWT |
| Web client | React, TypeScript, Vite, Tailwind CSS |
| Tests | pytest, frontend production build, Oxlint |

## Quick start

### Prerequisites

- Python 3.11 or newer
- Node.js 20.19+ or 22.12+
- npm

### 1. Install backend dependencies

Run these commands from the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1` and copy the template with `Copy-Item .env.example .env`.

### 2. Configure local secrets and create demo accounts

Edit the root `.env` file. Set a private, stable `JWT_SECRET_KEY` and two different private passwords:

```dotenv
JWT_SECRET_KEY=<private-random-signing-key>
DEMO_ADMIN_PASSWORD=<private-admin-password>
DEMO_VIEWER_PASSWORD=<different-private-viewer-password>
```

Generate a signing key locally with:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Use the generated value for `JWT_SECRET_KEY`. Choose passwords of 12-128 characters; do not use the placeholders from `.env.example`, reuse passwords, commit `.env`, or share credentials.

Create the demo accounts:

```bash
python -m scripts.seed_users
```

This creates the usernames `admin` and `viewer`. The script hashes passwords with Argon2, is safe to rerun, and skips existing usernames without changing their passwords. If you use another Python installation, activate `.venv` first or run `.venv/bin/python -m scripts.seed_users`.

### 3. Start the API

In the activated virtual environment, from the repository root:

```bash
python -m uvicorn app.main:app --reload --port 8001
```

The API health check is [http://127.0.0.1:8001/health](http://127.0.0.1:8001/health), and interactive Swagger documentation is available at [http://127.0.0.1:8001/docs](http://127.0.0.1:8001/docs).

### 4. Start the web client

Open a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The Vite development server proxies `/auth`, `/devices`, and `/analytics` to the API on port `8001`.

## Login and roles

Use the passwords configured in `.env` to sign in as `admin` or `viewer`. There is no public registration form: the local seeder creates these two demo accounts.

| Capability | Admin | Viewer | Signed out |
| --- | --- | --- | --- |
| View devices, alerts, and analytics | Yes | Yes | `401 Unauthorized` |
| Search and filter inventory | Yes | Yes | Sign-in required |
| Register a device | Yes | No (`403 Forbidden`) | `401 Unauthorized` |
| Change device status | Yes | No (`403 Forbidden`) | `401 Unauthorized` |

The API checks the active account and its current role on every protected request. Hiding an admin control in the frontend is not the security boundary. Access tokens and profile data stay in browser memory; refreshing the page requires signing in again. A `401` clears the client session, while a `403` keeps the user signed in and reports the permission error.

## Dashboard guide

- **Summary cards** show total, online, and offline device counts.
- **Network intelligence** shows status counts by device type, alert totals, repeated-alert devices, and the latest alerts.
- **Inventory** supports case-insensitive device-name search, status/type filters, and filter reset.
- **Add device** and **status controls** are available to admins only.
- **Feedback states** explain loading, empty results, API failures, and denied writes, with retry actions where appropriate.

When an online device is changed to offline, the API records an alert. Registering a device initially offline or repeating an offline update does not create another transition alert.

## API reference

Interactive request/response schemas are available in Swagger at `/docs` while the API is running.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Health check |
| `POST` | `/auth/login` | Public | Exchange username/password for an access token |
| `GET` | `/auth/me` | Authenticated | Return the current safe user profile |
| `GET` | `/devices` | Authenticated | List devices; supports filters and pagination |
| `GET` | `/devices/summary` | Authenticated | Return device totals |
| `POST` | `/devices` | Admin | Register a device |
| `PATCH` | `/devices/{device_id}/status` | Admin | Change device status |
| `GET` | `/alerts` | Authenticated | List alert records |
| `GET` | `/analytics/devices` | Authenticated | Return read-only fleet and alert analytics |

`GET /devices` accepts optional `status`, `device_type`, `search`, `limit`, and `offset` parameters. Search is a case-insensitive substring match against device names. Results are ordered by `device_id`; `limit` is between 1 and 100 and `offset` must be non-negative. If an offset is supplied without a limit, the default page size is 20.

To try protected routes in Swagger, sign in with `POST /auth/login`, copy the returned access token, select **Authorize**, and enter `Bearer <access_token>`.

## Architecture

NetPulse is a modular monolith: its API, services, repositories, and database are deployed as one application.

```text
app/
  routes/          HTTP endpoints and request handling
  db/              SQLAlchemy models and database setup
  auth.py          authenticated-user and role dependencies
  config.py        environment-backed security and CORS settings
  security.py      password hashing and JWT operations
frontend/
  src/api/         typed API clients
  src/auth/        in-memory authentication state
  src/components/  login, analytics, and device registration UI
scripts/           safe, repeatable demo data and user seeders
tests/             API, authentication, data, and edge-case tests
capStoneProject8/  separate Django learning capstone
```

Routes validate requests and translate service errors to HTTP responses. Services enforce device rules; repositories perform SQLAlchemy operations. Device status changes and their resulting alerts are committed in the same transaction. Analytics are read-only SQL aggregates.

## Database and demo data

The FastAPI application uses `netpulse.db` in the repository root by default. SQLAlchemy creates missing tables, including `users`, without replacing existing device or alert records. `create_all()` is not a general schema migration system; back up the database before schema changes.

Optional repeatable sample-data scripts:

```bash
python scripts/seed_devices.py
python scripts/seed_demo_alerts.py
```

The alert seeder references existing devices and marks its rows with `[DEMO][HANDS-ON-7][SEED]`. It does not modify device records. To remove only its marked alerts:

```bash
python scripts/seed_demo_alerts.py --cleanup
```

Do not delete or replace the database to reset a demo unless you intentionally want to remove all local devices, alerts, and users. The Django capstone has a separate database.

## Security notes

- Passwords are stored as Argon2 hashes, never as plaintext.
- JWTs use HS256 and expire after 30 minutes by default. Configure a stable private signing key for restarts or multiple workers.
- The backend verifies the current active user and role for protected requests.
- CORS is restricted to configured origins; development defaults allow localhost and `127.0.0.1` on port 5173.
- Responses set `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` security headers.
- Request IDs are returned in `X-Request-ID` and included in structured JSON logs. Logs avoid request bodies and query strings.
- The client stores no access token in local storage or cookies; a page refresh requires a new sign-in.

This is a local learning project, not a production deployment template. Before exposing it publicly, use HTTPS, a managed secret store, production-grade account lifecycle controls, rate limiting, and deployment-specific CORS/security settings. See the [security assessment](SECURITY_ASSESSMENT.md) for verified controls, edge cases, and remaining limitations.

## Tests and quality checks

Run from the repository root with the Python virtual environment active:

```bash
python -m pytest -q
cd frontend
npm run build
npm run lint
```

The backend tests cover authentication and authorization, malformed/expired/tampered tokens, inactive users, role changes, validation, CORS, headers, request tracing, CRUD behavior, analytics edge cases, and idempotent seeders. The frontend build runs TypeScript project checks before producing production assets.

Latest recorded verification: **62 backend tests passed** with one existing Starlette/httpx deprecation warning; the frontend production build and lint passed.

## Troubleshooting

| Symptom | Resolution |
| --- | --- |
| `ModuleNotFoundError: dotenv` | Activate `.venv` and install dependencies with `python -m pip install -r requirements.txt`. Run the seeder with the same environment. |
| Login says credentials are incorrect | Confirm `.env` has the two demo password values, then run `python -m scripts.seed_users`. Existing usernames are skipped and their passwords are not reset. |
| Dashboard says the API is unavailable | Start FastAPI on port `8001`; keep Vite running on port `5173`. Check `/health`. |
| Login appears again after refresh | Expected: the access token is held in memory only. Sign in again. |
| Viewer receives `403 Forbidden` on a write | Expected: only the admin role can register devices or change status. |

## Related documentation

- [Security assessment](SECURITY_ASSESSMENT.md)
- [Frontend-specific guide](frontend/README.md)
- [Separate Django capstone](capStoneProject8/README.md)
