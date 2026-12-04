from collections.abc import Callable
from types import SimpleNamespace

import pytest


@pytest.fixture
def admin_user_dependency() -> Callable[[], SimpleNamespace]:
    return lambda: SimpleNamespace(
        id=1,
        username="test-admin",
        role="admin",
        is_active=True,
    )
