# NetPulse

NetPulse is a small modular-monolith FastAPI API for registering network devices and recording an alert when a device first transitions from online to offline. It uses in-memory storage only; all data is cleared when the application restarts.

Hands-on 2 adds a collection-based device summary and a deterministic asynchronous simulated probe. The probe does not contact a real device or change saved status or alerts. Restarting the application resets all in-memory devices and alerts.

## Setup and run

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) for Swagger UI.

## API walkthrough

1. Register `RTR-101` with `POST /devices` using the example shown in Swagger.
2. Send `PATCH /devices/RTR-101/status` with `{"status": "offline"}` twice.
3. `GET /alerts` returns exactly one alert for the first online-to-offline transition. Initial offline registration and repeated offline updates do not create alerts.

The API exposes six operations: create/list devices, get a device, update status, list alerts, and health. `GET /health` returns `{"status": "ok"}`. FastAPI generates `/openapi.json` from the route declarations, request/response models, and documented responses; Swagger UI at `/docs` renders that schema.

## Architecture

- **Routes** validate HTTP requests and translate service errors into HTTP 404/409 responses.
- **Service** enforces unique IDs, missing-device behavior, and offline-transition rules.
- **Repository** owns the in-memory device dictionary and alert list, returning copies to callers.
- **Events** creates a timestamped offline alert and records it through the repository.

These modules are one deployable application, so NetPulse is a modular monolith rather than a collection of independently deployed services. A future database-backed repository can implement the same repository operations; the service's business rules and routes need not access storage directly.

## Tests

Run from the project root:

```bash
python -m pytest -q
```
