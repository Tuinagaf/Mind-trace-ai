"""Global test fixtures for backend test suite."""

import os
import pytest

os.environ.setdefault("COMMUNITY_HMAC_KEY", "test_community_hmac_key_for_pytest")

from app.core.config import settings
from app.core.rate_limit import reset_rate_limiter_for_tests

if not settings.COMMUNITY_HMAC_KEY:
    settings.COMMUNITY_HMAC_KEY = "test_community_hmac_key_for_pytest"


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    reset_rate_limiter_for_tests()
    yield
    reset_rate_limiter_for_tests()
