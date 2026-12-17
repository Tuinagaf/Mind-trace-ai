"""Tests verifying 78-card RWS deck and positive/neutral filter for 1-card Tarot draws."""

from app.api.v1.tarot import (
    NEGATIVE_TAROT_CODES,
    POSITIVE_NEUTRAL_TAROT_CARDS,
    TAROT_CARDS,
)


def test_full_rws_deck_has_78_cards_and_positive_pool_excludes_negative_cards():
    assert len(TAROT_CARDS) == 78
    assert len(NEGATIVE_TAROT_CODES) == 13
    assert len(POSITIVE_NEUTRAL_TAROT_CARDS) == 65

    positive_codes = {c["code"] for c in POSITIVE_NEUTRAL_TAROT_CARDS}
    assert positive_codes.isdisjoint(NEGATIVE_TAROT_CODES)

    # Classic uplifting cards remain in the positive/neutral pool
    for expected in (
        "major_00_the_fool",
        "major_17_the_star",
        "major_19_the_sun",
        "major_21_the_world",
        "minor_cups_13_queen",
    ):
        assert expected in positive_codes
