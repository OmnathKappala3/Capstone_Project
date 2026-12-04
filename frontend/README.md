# NetPulse dashboard

The React + TypeScript dashboard loads its device inventory, search results, and summary counts from the NetPulse FastAPI service. Tailwind CSS provides the responsive UI styling; the dashboard does not contain a hardcoded device dataset.

## Run locally

Start FastAPI from the project root:

```bash
python -m uvicorn app.main:app --reload
```

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the Vite URL shown in the terminal. The development server proxies `/devices` and `/devices/summary` to `http://127.0.0.1:8000`.

## Device registration and search

Use **Add device** to register a device with its required ID, name, type (`router`, `switch`, or `server`), and IPv4 address. The API assigns new devices the default `online` status and returns HTTP 409 for a duplicate ID.

Search matches device names. Status and type filters can be combined with search; these are sent to the backend rather than applied to the displayed rows in the browser. Summary cards use the unfiltered `/devices/summary` endpoint.

## Verify

Run `npm run lint` and `npm run build` from this directory.
