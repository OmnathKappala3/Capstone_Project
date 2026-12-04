# NetPulse dashboard

The React + TypeScript dashboard loads the device inventory from the NetPulse FastAPI service. It does not contain a separate or hardcoded device dataset.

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

Open the Vite URL shown in the terminal. The development server proxies `/devices` to `http://127.0.0.1:8000`.

## Verify

```bash
npm run lint
npm run build
```
