# NetPulse

NetPulse is a FastAPI + React network operations dashboard. It supports authenticated device inventory and alert monitoring, with administrator-only device writes. Devices and alerts are stored in the local SQLite database `netpulse.db` and persist across application restarts.

The independent Django Fundamentals & Admin capstone is in [capStoneProject8](capStoneProject8/README.md). It has its own settings, dependencies, and SQLite database; it does not use this FastAPI application's database.

Hands-on 2 adds a collection-based device summary and a deterministic asynchronous simulated probe. The probe does not contact a real device or change saved status or alerts.

## Contents

- [FastAPI setup](#setup-and-run)
- [React dashboard](#react-dashboard)
- [Authentication and secure access](#authentication-and-secure-access)
- [API walkthrough and endpoints](#api-walkthrough)
- [Security assessment](SECURITY_ASSESSMENT.md)
- [Architecture and runtime](#architecture)
- [Structured logs and tracing](#structured-logs-and-request-tracing)
- [CRUD demo and tests](#crud-demonstration)
- [Test and build results](#tests)
- [Independent Django capstone](capStoneProject8/README.md)

## Setup and run

Install the Python dependencies, then create a private local environment file. Replace the JWT key and demo-password placeholders in `.env` before use; never commit or share that file. A random process-local signing key is generated if `JWT_SECRET_KEY` is absent, but it changes on restart, so configure a stable random value for normal local use.

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
cp .env.example .env       # Windows: Copy-Item .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"
python -m uvicorn app.main:app --reload --port 8001
```

Use the generated value as `JWT_SECRET_KEY` in your local `.env`, then open [http://127.0.0.1:8001/docs](http://127.0.0.1:8001/docs) for Swagger UI. The API adds a `users` table through SQLAlchemy `create_all()` without replacing existing devices or alerts. Back up `netpulse.db` before the first schema update.

## React dashboard

With the FastAPI server running, open a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the Vite URL printed in the terminal (normally [http://127.0.0.1:5173](http://127.0.0.1:5173)). Vite proxies `/auth`, `/devices`, and `/analytics` to `http://127.0.0.1:8001`.

The dashboard supports registering devices and changing status as an administrator. Viewers retain inventory, alerts, analytics, search, and filters but have no write controls. The backend remains the authorization boundary. Tailwind CSS powers the responsive frontend styling.

## Authentication and secure access

Set two different, private demo passwords in your local `.env` as `DEMO_ADMIN_PASSWORD` and `DEMO_VIEWER_PASSWORD`. Each must contain 12–128 characters. Do not send passwords, signing keys, tokens, or screenshots containing them in chat or commit them. Create the demo accounts with:

```bash
python -m scripts.seed_users
```

The seed command creates active `admin` and `viewer` users once, hashes their passwords with Argon2, and skips existing usernames on later runs without replacing their passwords. Its output contains only inserted/skipped counts. If the passwords are missing, still contain placeholders, are too short/long, or match each other, seeding stops with a safe error.

Passwords and JWTs solve different problems: Argon2 stores a one-way password verifier, while the API signs a short-lived (30-minute default) HS256 access token so later requests can prove the authenticated user. Tokens are signature- and expiry-validated, then the current active account and role are fetched from the database for every protected request. The React app keeps the access token and profile in memory only—refreshing the page requires signing in again.

| Operation | Admin | Viewer | No valid token |
| --- | --- | --- | --- |
| Read devices, alerts, analytics | Allowed | Allowed | `401 Unauthorized` |
| Register a device | Allowed | `403 Forbidden` | `401 Unauthorized` |
| Change device status | Allowed | `403 Forbidden` | `401 Unauthorized` |
| Health check, login, local API docs | Public | Public | Public |

`POST /auth/login` returns the bearer token; `GET /auth/me` returns a safe profile without a password hash. A `401` from a protected API request returns the browser to the login screen. A `403` shows a permission error and leaves the viewer signed in. Logout clears the in-memory token, user profile, and dashboard state; in-flight dashboard requests are canceled or ignored. Admin-only controls in React are for usability—the FastAPI routes enforce the same role check independently.

Security headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`. CORS allows only the configured frontend origins (localhost and 127.0.0.1 on port 5173 by default) and the API's required methods and headers. See the [security assessment](SECURITY_ASSESSMENT.md) for the observed controls, tests, and remaining limitations.

## API walkthrough

1. Sign in through the React UI, or call `POST /auth/login` with a seeded account. In Swagger, use **Authorize** and enter the returned token as `Bearer <access_token>`.
2. Register `RTR-101` with `POST /devices` using the example shown in Swagger (admin only).
3. Send `PATCH /devices/RTR-101/status` with `{"status": "offline"}` twice (admin only).
4. `GET /alerts` returns exactly one alert for the first online-to-offline transition. Initial offline registration and repeated offline updates do not create alerts.
5. `GET /analytics/devices` returns read-only fleet totals, grouped device-type/status counts, per-device alert counts, devices with repeated alerts, and the latest alert for up to five devices.

`GET /analytics/devices` uses SQL aggregation and a per-device latest-alert subquery. Alert totals include all alert rows; alert breakdowns and latest-alert results are associated with current devices, since the SQLite schema does not declare an alert/device foreign key. Devices without alerts remain present in `alert_counts_by_device` with a count of zero. The analytics route is read-only. `GET /health` returns `{"status": "ok"}`. FastAPI generates `/openapi.json` from the route declarations, request/response models, and documented responses; Swagger UI at `/docs` renders that schema.

`GET /devices` also supports optional `status`, `device_type`, `search`, `limit`, and `offset` query parameters. Search is a case-insensitive substring match against device names. Results are ordered by `device_id`; `limit` must be between 1 and 100 and `offset` must be non-negative. With neither pagination parameter, all matching devices are returned. Supplying an offset without a limit uses the default page size of 20.

Run `python scripts/seed_devices.py` to add the 15 repeatable Hands-on 5 demo devices. The API requires a `device_id`, so each seed ID is a stable `DEMO-` prefix plus the normalized device name. The script skips records when a seeded name, IP address, or generated ID already exists; it never overwrites or deletes existing records. Running it again reports zero inserted devices.

For Hands-on 7 alert analytics, first back up `netpulse.db`, then run `python scripts/seed_demo_alerts.py`. This script references existing devices only, writes alerts with the `[DEMO][HANDS-ON-7][SEED]` marker, and is idempotent. It does not create tables or modify devices. Remove only those marked demo alerts with `python scripts/seed_demo_alerts.py --cleanup`; ordinary alerts are preserved. The analytics endpoint works without demo alerts and returns empty alert collections when none exist.

The analytics repository uses grouped counts, a left outer join for all-device alert counts, `HAVING` for repeated alerts, and an inner join plus a ranked subquery for latest alerts. On the verified 15-device/four-alert dataset, `EXPLAIN QUERY PLAN` showed SQLite using a transient covering index for the alert-count join and scanning/sorting the small alert table for the latest-alert window. No persistent index was added because the current table is tiny; revisit the plan if alert volume grows.

## Architecture

- **Routes** validate HTTP requests and translate service errors into HTTP 404/409 responses.
- **Service** enforces unique IDs, missing-device behavior, and offline-transition rules.
- **Repository** implements the shared device contract using SQLAlchemy and a request-scoped SQLite session.
- **Analytics repository/service** run read-only SQL aggregates for dashboard reporting.
- **Events** creates a timestamped offline alert and records it through the repository.

These modules are one deployable application, so NetPulse is a modular monolith rather than a collection of independently deployed services. Device status changes and their resulting alerts are committed in the same transaction.

## Python runtime

Uvicorn is the ASGI server that runs the FastAPI ASGI application. ASGI supports asynchronous endpoints such as the simulated probe. The probe's synchronous SQLAlchemy lookup is run in a worker thread so it does not block the async event loop. This differs from the older WSGI interface, which is synchronous and does not natively support async request handling.

## Structured logs and request tracing

NetPulse writes application events as one JSON object per line to standard error. Each event includes an `event`, `level`, and ISO-8601 `timestamp`; HTTP events also include a `request_id`. For example:

```json
{"event":"device_status_changed","level":"info","timestamp":"2026-12-04T03:59:50.158Z","request_id":"lab-trace-401","device_id":"RTR-401","previous_status":"online","status":"offline"}
```

`request_id` correlates activity from one HTTP request and is returned in the `X-Request-ID` response header. A client-supplied ID is accepted only if it is 1-64 letters, digits, underscores, or hyphens; otherwise NetPulse generates one. `device_id` identifies a stored device and may appear in business events. It is not a request correlation ID.

Application logs use `INFO` for successful business events and request completion, `WARNING` for handled 404/409 domain errors, and `ERROR` for unexpected failures. The logger avoids request bodies and query strings. A last-resort redaction processor masks exact top-level fields named `password`, `token`, `api_key`, `authorization`, or `secret` (case-insensitive). Redaction is not a substitute for safe logging: never log complete request bodies, personal data, or nested sensitive structures.

The API retains synchronous SQLAlchemy sessions and database operations. FastAPI runs synchronous route handlers in its worker threadpool, while the probe explicitly offloads its synchronous lookup; this is a straightforward ASGI integration, not a fully asynchronous database stack.

## CRUD demonstration

The API demonstrates Create, Read, and Update without exposing a production delete operation. Run `python -m examples.sqlite_crud_demo` to demonstrate Delete against an isolated temporary SQLite database.

## Tests

Run from the project root:

```bash
python -m pytest -q
cd frontend
npm run build
npm run lint
```

The authentication tests cover missing, invalid, expired, and tampered tokens; inactive/deleted users; profile redaction; current-role enforcement; admin/viewer writes; CORS; security headers; database constraints; and idempotent user seeding. Existing tests also cover empty analytics, devices without alerts, grouped device counts, repeated alerts, latest-alert tie breaking, orphaned alerts, request tracing, pagination, and reversible demo data.

Latest implementation verification: **62 backend tests passed** (with one existing Starlette/httpx deprecation warning); `npm run build` and `npm run lint` both completed successfully. The login page was checked in a browser at desktop and mobile viewport sizes, and invalid credentials produced the expected generic error. Successful Admin/Viewer browser sessions still require the learner to set private passwords locally and run the seeder.
