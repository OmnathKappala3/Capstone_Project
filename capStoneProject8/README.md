# NetPulse Django

An independent, server-rendered Django version of the NetPulse device-monitoring capstone. It uses Django ORM, SQLite, Django Admin, templates, and plain CSS. It does not import or connect to the existing FastAPI/React application or its database.

## Contents

- [Features and architecture](#what-you-will-build)
- [Local setup](#requirements-and-setup)
- [Migrations and Admin](#database-and-migrations)
- [Dashboard and inventory](#dashboard-and-inventory)
- [Demo data and ORM](#demo-data-and-orm-practice)
- [Tests](#tests)
- [Production configuration](#production-configuration)
- [Edge cases and debugging](#edge-cases-and-debugging)
- [Capstone evidence](#evidence-checklist)

## What you will build

- A `Device` model and database migrations for network inventory.
- Admin CRUD with search and type/status filters.
- An overview dashboard and searchable, filterable device inventory.
- Paginated inventory with search/filter state preserved between pages.
- A repeatable management command that inserts demo data without changing existing records.
- Automated tests for model behavior, views, filters, empty results, and safe seeding.

This folder is the Django project workspace. The **project** (`netpulse_django`) contains settings and root URL configuration; the **app** (`devices`) owns device models, views, templates, admin configuration, and tests.

## Requirements and setup

Use Python 3.10 or later. Run these commands from this folder:

```bash
python --version
python -m venv .venv
```

Activate the environment:

```powershell
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
```

```bash
# macOS / Linux
source .venv/bin/activate
```

If `python` is not available on macOS/Linux, use `python3` in the setup commands. Install Django:

```bash
python -m pip install -r requirements.txt
```

This installs the project dependencies and, on non-Windows platforms, Gunicorn for production WSGI serving. The local database is `db.sqlite3` in this folder. It is created by migrations and ignored by Git. No other NetPulse database is read or changed.

### Enable local development mode

Settings default to `DEBUG=False`. Enable debug mode only in your local terminal before running management commands. With debug enabled and no `DJANGO_SECRET_KEY`, the app generates a temporary development key; sessions may be invalidated when the process restarts.

```powershell
# Windows PowerShell
$env:DJANGO_DEBUG = "true"
```

```bash
# macOS / Linux
export DJANGO_DEBUG=true
```

For a stable local key, generate one with `python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"` and set it as `DJANGO_SECRET_KEY` in the current terminal. Do not commit the generated value.

## Database and migrations

From `capStoneProject8`, apply and verify the included initial migration:

```bash
python manage.py check
python manage.py makemigrations
python manage.py migrate
python manage.py makemigrations --check --dry-run
python manage.py showmigrations devices
```

The model has a unique `device_id`, a device name, a Router/Switch/Server type, a validated IP address, an Online/Offline status (Online by default), a location, and an automatically recorded creation timestamp.

## Django Admin

Create your own administrator interactively; choose credentials locally and never commit or share them:

```bash
python manage.py createsuperuser
python manage.py runserver 127.0.0.1:8085
```

Open [http://127.0.0.1:8085/admin/](http://127.0.0.1:8085/admin/). The Devices section supports the standard Django add, change, and delete workflows, with search by ID/name/IP and filters by type/status. If port 8085 is unavailable, choose another unused local port and use it in the URL.

## Dashboard and inventory

- [Overview](http://127.0.0.1:8085/) shows database-derived device, online, offline, and distinct-location counts.
- [Device inventory](http://127.0.0.1:8085/devices/) lists ID, name, type, IP, status, location, and creation date. Its GET form combines a case-insensitive search with device type and status filters. Results are paginated 25 at a time; page links retain the active search and filters.
- The **Add device** buttons reverse to Django Admin's device-add route.

After starting the local server, try [searching for servers](http://127.0.0.1:8085/devices/?q=server) or [filtering to offline routers](http://127.0.0.1:8085/devices/?device_type=Router&status=Offline).

The request follows Django's Model-Template-View flow: **browser → URL resolver → view → model/ORM → SQLite → template → browser**. Admin forms use the same model and database.

## Demo data and ORM practice

Run the seed command twice to verify it is safe to repeat:

```bash
python manage.py seed_devices
python manage.py seed_devices
```

On a fresh database, the first run creates 15 devices: five of each type, distributed across Chennai, Bengaluru, Hyderabad, Coimbatore, and Mumbai; 11 are Online and 4 are Offline. The second run creates zero more. The command uses `get_or_create(device_id=..., defaults=...)`; if a seed ID already exists, that record is counted as existing and left unchanged. Dashboard totals always reflect the actual database, including records manually added in Admin.

Try these ORM queries:

```bash
python manage.py shell
```

```python
from devices.models import Device

Device.objects.all()
Device.objects.count()
Device.objects.filter(status="Online")
Device.objects.filter(device_type="Router")
Device.objects.filter(location="Chennai")
Device.objects.filter(device_name__icontains="server")
```

`all()` creates a query for the model's rows, `count()` asks the database for a count, and `filter()` adds SQL conditions. `icontains` performs a case-insensitive substring match. QuerySets are evaluated when their results are needed.

## Tests

Run Django's test runner:

```bash
python manage.py test
```

Tests use Django's isolated temporary test database, not the local learner database. They cover the default status and timestamp, duplicate ID rejection, model string formatting, Admin registration/configuration, empty and populated dashboard counts, distinct locations, inventory/search/filter behavior, invalid filter values, the Admin add link, seed counts/idempotency, and preservation of an existing record that shares a seed ID.

## Production configuration

The settings fail closed when debug mode is disabled: a private `DJANGO_SECRET_KEY` and explicit `DJANGO_ALLOWED_HOSTS` are required. Set configuration through the hosting platform's environment/secrets manager, not source code or committed files.

Required production settings:

| Variable | Example | Purpose |
| --- | --- | --- |
| `DJANGO_DEBUG` | `false` | Keep Django debug pages disabled. This is the default. |
| `DJANGO_SECRET_KEY` | generated random value | Signing secret; keep private and rotate deliberately. |
| `DJANGO_ALLOWED_HOSTS` | `netpulse.example.com` | Comma-separated hostnames served by this deployment. |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | `https://netpulse.example.com` | Origins allowed to submit trusted HTTPS forms. |
| `DJANGO_SECURE_SSL_REDIRECT` | `true` | Redirect HTTP to HTTPS. Enabled by default when debug is off. |
| `DJANGO_SECURE_HSTS_SECONDS` | `31536000` | Enable HSTS only after HTTPS is fully deployed and verified. |

Optional HSTS flags are `DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS` and `DJANGO_SECURE_HSTS_PRELOAD`; enable them only when every affected subdomain is HTTPS-ready. If TLS terminates at a reverse proxy, configure that proxy to enforce HTTPS and follow Django's trusted-proxy guidance before changing redirect behavior. Never trust arbitrary forwarded headers.

For a TLS-terminating reverse proxy that **overwrites** incoming `X-Forwarded-Proto` with the actual client protocol, set `DJANGO_TRUST_X_FORWARDED_PROTO=true`. Leave it disabled otherwise; trusting a header from untrusted clients can undermine HTTPS detection.

For example, set the following values in the deployment platform's secret/configuration panel (replace the hostname, and provide a newly generated secret):

```text
DJANGO_DEBUG=false
DJANGO_SECRET_KEY=<private generated value>
DJANGO_ALLOWED_HOSTS=netpulse.example.com
DJANGO_CSRF_TRUSTED_ORIGINS=https://netpulse.example.com
DJANGO_SECURE_SSL_REDIRECT=true
DJANGO_SECURE_HSTS_SECONDS=31536000
```

Do not enable HSTS preload or include-subdomains until all affected hosts are HTTPS-only. `check --deploy` can report a preload warning when that optional setting is disabled; do not silence it by enabling preload before validating the domain and every subdomain.

Before a deployment:

```bash
python manage.py check --deploy
python manage.py migrate --noinput
python manage.py collectstatic --noinput
gunicorn netpulse_django.wsgi:application --bind 127.0.0.1:8000
```

Run Gunicorn behind a TLS-terminating web server or platform router; do not expose Django's development `runserver` to the public internet. Serve the collected `staticfiles/` directory through the hosting platform or web server. Configure backups and monitoring for the database and application process.

**Database limitation:** this capstone intentionally uses independent SQLite. That is suitable for local learning and small single-instance demonstrations, not a high-write or multi-instance deployment. Move to a managed production database and configure backups before serving real users. The demo seed records and local SQLite file are not production data.

## Edge cases and debugging

- **Empty database:** the dashboard displays zero counts and an empty-state prompt; inventory reports no matching devices.
- **Repeated seed run:** existing seed IDs are skipped; learner edits are not overwritten or deleted.
- **Existing IDs:** `device_id` is unique. Django Admin rejects duplicates; the database enforces uniqueness even if a request bypasses form validation.
- **Invalid filter values:** unsupported type/status query values are ignored instead of raising an error. Search and supported filters can be combined.
- **No search matches:** the inventory shows a clear empty state and a link to clear filters.
- **Invalid IP address or missing required values:** Django Admin's model form reports a validation error and does not save the invalid record. `GenericIPAddressField` accepts valid IPv4 or IPv6 addresses.
- **Missing table / `no such table`:** from this directory, activate the virtual environment and run `python manage.py migrate`.
- **Django import error:** confirm the virtual environment is active and run `python -m pip install -r requirements.txt`.
- **Port already in use:** start the server on another local port, for example `python manage.py runserver 127.0.0.1:8086`, then browse to that same port.
- **Static styles not appearing:** confirm `django.contrib.staticfiles` is installed, the `devices` app is enabled, and the request is made through `runserver`.
- **Unexpected totals:** seed data is additive and counts include all learner-created rows. Inspect or remove only records you intentionally added through Admin; the seed command never resets learner data.

## Evidence checklist

For the capstone submission, capture:

1. Django Admin showing Devices and its add/change controls.
2. The dashboard showing 15 total, 11 Online, 4 Offline, and 5 locations on a fresh seeded database.
3. Inventory search and type/status filter results, plus the working Add device link.
4. Output from the first and second seed runs and a passing `python manage.py test`.
