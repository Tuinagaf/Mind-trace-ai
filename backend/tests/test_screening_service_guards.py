import pytest
from app.services.screening_service import ScreeningService


def _phq9_base(val: int = 0) -> dict[str, int]:
    return {f"phq9_{i}": val for i in range(1, 10)}


def _gad7_base(val: int = 0) -> dict[str, int]:
    return {f"gad7_{i}": val for i in range(1, 8)}


def test_phq9_crisis_only_when_phq9_9_positive():
    ans_crisis = _phq9_base(0)
    ans_crisis["phq9_9"] = 1
    assert ScreeningService.evaluate_phq9(ans_crisis)["is_crisis_signal"] is True

    ans_no_crisis = _phq9_base(2)
    ans_no_crisis["phq9_9"] = 0
    assert ScreeningService.evaluate_phq9(ans_no_crisis)["is_crisis_signal"] is False


@pytest.mark.parametrize("bad_key", ["phq9_10", "abc", "phq9_1 "])
def test_phq9_rejects_invalid_keys(bad_key):
    ans = _phq9_base(0)
    del ans["phq9_1"]
    ans[bad_key] = 1
    with pytest.raises(ValueError):
        ScreeningService.evaluate_phq9(ans)


def test_phq9_and_gad7_reject_missing_items():
    phq_short = _phq9_base(0)
    del phq_short["phq9_9"]
    with pytest.raises(ValueError):
        ScreeningService.evaluate_phq9(phq_short)

    gad_short = _gad7_base(0)
    del gad_short["gad7_7"]
    with pytest.raises(ValueError):
        ScreeningService.evaluate_gad7(gad_short)


@pytest.mark.parametrize("bad_val", [99, -1, "2", True])
def test_phq9_and_gad7_reject_invalid_item_values(bad_val):
    phq = _phq9_base(0)
    phq["phq9_1"] = bad_val  # type: ignore[assignment]
    with pytest.raises(ValueError):
        ScreeningService.evaluate_phq9(phq)

    gad = _gad7_base(0)
    gad["gad7_1"] = bad_val  # type: ignore[assignment]
    with pytest.raises(ValueError):
        ScreeningService.evaluate_gad7(gad)
