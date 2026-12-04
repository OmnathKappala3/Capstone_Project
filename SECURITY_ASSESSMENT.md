# NetPulse Security Assessment

## Scope and method

This assessment covers the local FastAPI + SQLAlchemy + SQLite API and React/Vite client in this repository. It is based on source inspection and the automated tests listed below; it is not a penetration test or a review of a deployed environment. The separate Django app in `capStoneProject8/` is outside this assessment.

The confirmed Hands-on 9 gap was missing authentication and authorization on network data routes. The changes in this capstone add those controls without replacing existing device or alert records.

## Findings and controls

| Area | Assessment | Current control / follow-up |
| --- | --- | --- |
| Authentication | **Confirmed gap before this change; addressed** | Argon2 password hashes; generic login failures; dummy Argon2 verification for unknown usernames; 30-minute default HS256 JWTs with signature, algorithm, subject, issued-at, and expiry validation. |
| Authorization | **Confirmed gap before this change; addressed** | Active users and their current database role are checked for every protected request. Both roles can read; only admins can register devices or change status. |
| Input validation | **Existing controls with improvements** | Pydantic constrains device type/status and validates IPv4; text fields reject blank values and have length limits. Query values and pagination are bounded. Seed passwords must be distinct and 12–128 characters. |
| SQL queries | **Protected in reviewed paths** | SQLAlchemy expressions bind values; search escapes SQL `LIKE` wildcards. Username lookups use SQLAlchemy predicates. No raw user-built SQL was identified in the reviewed API paths. |
| XSS | **Protected in reviewed React views** | Untrusted API values are rendered as React text. No `dangerouslySetInnerHTML` or manual HTML injection sink was found in `frontend/src`. |
| Error handling | **Protected with safe responses** | Invalid credentials/tokens return generic `401` responses with `WWW-Authenticate: Bearer`; insufficient role returns `403`; unexpected server failures use a generic response. Password hashes are excluded from user response schemas. |
| Secrets | **Requires deployment configuration** | `.env` is ignored and `.env.example` contains placeholders. A strong random process-local signing key is generated when none is configured; set a private stable `JWT_SECRET_KEY` for restarts or multiple workers. Do not commit credentials. |
| Logging | **Protected in reviewed paths** | Authentication routes do not log request bodies, passwords, hashes, or tokens. Existing structured logging avoids request bodies and query strings and redacts sensitive top-level fields. |
| CORS | **Explicit allowlist added** | Only configured origins are allowed; localhost and 127.0.0.1 on port 5173 are the development defaults. Allowed methods and headers are restricted to the API's needs. |
| Response headers | **Added** | Responses set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`. |

## Route authorization matrix

| Route group | Admin | Viewer | Anonymous |
| --- | --- | --- | --- |
| `GET /health`, `POST /auth/login`, local docs | Allowed | Allowed | Allowed |
| `GET /auth/me` | Allowed | Allowed | `401` |
| `GET /devices*`, `GET /alerts`, `GET /analytics/devices` | Allowed | Allowed | `401` |
| `POST /devices`, `PATCH /devices/{device_id}/status` | Allowed | `403` | `401` |

The React client hides write controls for viewers, but the server enforces the role independently. It keeps bearer tokens in memory only, so a page refresh requires a new login. A protected-request `401` clears the client session; `403` does not.

## Edge cases verified

- Missing, malformed, expired, tampered, or incomplete JWTs.
- Inactive and deleted users, including after a token has already been issued.
- Unknown username, wrong password, and malformed stored password hash.
- Role changes take effect on the next request.
- Viewer read access and rejected writes; admin registration and status update.
- Unique usernames and database-enforced role values.
- Blank/oversized device text validation, safe profile responses, and security headers.
- Allowed and untrusted CORS origins.
- Idempotent user seeding without replacing existing credentials.
- Existing filter/analytics edge cases, including empty data, wildcard searches, pagination bounds, and repeatable demo data.

## Test evidence and remaining limitations

The implementation was verified with the backend pytest suite and the frontend production build. See the root [README](README.md) for the latest run results.

This remains a local learning project: local HTTP is not suitable for deployment; there are no refresh tokens, token revocation, MFA, password reset, account lockout, or production login rate limiting. Use HTTPS, a managed secret store, a production database, and deployment-specific CORS/security settings before exposing the service. SQLite `create_all()` adds the users table but is not a general schema migration system.
