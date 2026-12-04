import os
import secrets

from dotenv import load_dotenv

load_dotenv()


def _positive_integer(name: str, default: int) -> int:
    value = int(os.getenv(name, str(default)))
    if value <= 0:
        raise ValueError(f"{name} must be a positive integer")
    return value


_configured_jwt_secret = os.getenv("JWT_SECRET_KEY")
if _configured_jwt_secret and (
    len(_configured_jwt_secret) < 32
    or _configured_jwt_secret.upper().startswith("REPLACE_")
):
    raise ValueError(
        "JWT_SECRET_KEY must be replaced with a private value of at least "
        "32 characters"
    )
JWT_SECRET_KEY = _configured_jwt_secret or secrets.token_urlsafe(48)
JWT_ALGORITHM = "HS256"
JWT_ACCESS_TOKEN_MINUTES = _positive_integer("JWT_ACCESS_TOKEN_MINUTES", 30)
JWT_ACCESS_TOKEN_SECONDS = JWT_ACCESS_TOKEN_MINUTES * 60
CORS_ORIGINS = tuple(
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
)
