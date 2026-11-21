"""Global test fixtures for backend test suite."""

import pytest

from app.core.rate_limit import reset_rate_limiter_for_tests


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    reset_rate_limiter_for_tests()
    yield
    reset_rate_limiter_for_tests()
