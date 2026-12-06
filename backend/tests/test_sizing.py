"""Unit tests for the sizing engine on known cases."""
import json
from pathlib import Path

import pytest

import sizing

CHARTS = json.loads((Path(__file__).resolve().parents[1] / "data" / "charts.json").read_text())["brands"]
TEE = [
    {"label": "S", "chest": [86, 92], "waist": [74, 80], "shoulder": [42, 44], "height": [164, 176]},
    {"label": "M", "chest": [92, 98], "waist": [80, 86], "shoulder": [44, 46], "height": [168, 180]},
    {"label": "L", "chest": [98, 104], "waist": [86, 92], "shoulder": [46, 48], "height": [172, 184]},
]
MID_M = {"height": 174, "chest": 95, "waist": 83, "shoulder": 45}


def test_every_sample_chart_is_valid_and_fictional():
    assert 4 <= len(CHARTS) <= 6
    for brand in CHARTS:
        assert "Sample brand" in brand["blurb"]
        for garment, chart in brand["charts"].items():
            assert sizing.validate_chart(garment, chart["sizes"])


def test_middle_of_a_size_is_a_perfect_confident_match():
    result = sizing.recommend(MID_M, "tee", TEE, "regular")
    assert result["size"] == "M"
    assert result["score"] == 100
    assert result["confidence"]["level"] == "high"
    assert {a["band"] for a in result["areas"]} == {"good"}
    assert result["runner_up"] in ("S", "L")
    assert result["ladder"]["area"] == "chest" and result["ladder"]["body_cm"] == 95


def test_is_deterministic():
    assert sizing.recommend(MID_M, "tee", TEE, "slim") == sizing.recommend(dict(MID_M), "tee", list(TEE), "slim")


def test_on_the_boundary_the_larger_size_wins_for_regular():
    body = {"height": 176, "chest": 98, "waist": 86, "shoulder": 46}
    result = sizing.recommend(body, "tee", TEE, "regular")
    assert (result["size"], result["runner_up"]) == ("L", "M")   # too small costs more than too big


def test_between_sizes_is_not_a_confident_answer():
    body = {"height": 176, "chest": 97.4, "waist": 85.4, "shoulder": None}
    result = sizing.recommend(body, "tee", TEE, "regular")
    assert {result["size"], result["runner_up"]} == {"M", "L"}
    assert result["confidence"]["level"] != "high"
    assert "between" in result["confidence"]["reasons"][0]


def test_fit_preference_moves_a_borderline_body():
    body = {"height": 176, "chest": 98, "waist": 86, "shoulder": 46}
    assert sizing.recommend(body, "tee", TEE, "slim")["size"] == "M"
    assert sizing.recommend(body, "tee", TEE, "relaxed")["size"] == "L"


def test_area_notes_and_bands():
    tight = sizing.assess_area("chest", 100, 92, 98, 8.0, "regular")     # 5 cm over the middle of M
    assert tight["band"] == "tight" and tight["word"] == "tight" and tight["z"] == -1.25
    assert tight["ease_cm"] == 3.0 and "3 cm ease" in tight["note"]
    snug = sizing.assess_area("waist", 86, 80, 86, 10.0, "regular")
    assert (snug["band"], snug["word"], snug["level"]) == ("tight", "snug", 1)
    loose = sizing.assess_area("chest", 88, 92, 98, 8.0, "regular")
    assert (loose["band"], loose["word"]) == ("loose", "loose")
    long_ = sizing.assess_area("length", 160, 168, 180, 0.0, "slim")      # fit preference does not move length
    assert (long_["band"], long_["word"]) == ("loose", "long")
    assert long_["note"] == "Length: long"


def test_tight_costs_more_than_loose():
    tight = sizing.assess_area("chest", 98, 92, 98, 8.0, "regular")
    loose = sizing.assess_area("chest", 92, 92, 98, 8.0, "regular")
    assert tight["penalty"] == pytest.approx(loose["penalty"] * 2.25, rel=0.01)


def test_missing_optional_measurement_is_skipped_and_named():
    body = {"height": 174, "chest": 95, "waist": 83, "shoulder": None}
    result = sizing.recommend(body, "tee", TEE, "regular")
    assert result["size"] == "M" and result["skipped"] == ["shoulder"]
    assert any("shoulders" in reason for reason in result["confidence"]["reasons"])
    assert result["confidence"]["value"] < sizing.recommend(MID_M, "tee", TEE, "regular")["confidence"]["value"]


def test_missing_primary_measurement_is_an_error():
    with pytest.raises(sizing.SizingError):
        sizing.recommend({"height": 174, "waist": 83}, "tee", TEE, "regular")
    with pytest.raises(sizing.SizingError):
        sizing.recommend(MID_M, "cape", TEE, "regular")
    with pytest.raises(sizing.SizingError):
        sizing.recommend(MID_M, "tee", TEE, "baggy")


def test_estimates_lower_confidence_and_are_flagged():
    measured = sizing.recommend(MID_M, "tee", TEE, "regular")
    guessed = sizing.recommend(MID_M, "tee", TEE, "regular", estimated=["chest", "waist", "shoulder"])
    assert guessed["size"] == measured["size"]
    assert guessed["confidence"]["value"] < measured["confidence"]["value"]
    assert guessed["confidence"]["level"] == "medium"
    assert [a["estimated"] for a in guessed["areas"]] == [True, True, True, False]


def test_outside_the_chart_is_low_confidence():
    big = {"height": 190, "chest": 124, "waist": 112, "shoulder": 52}
    result = sizing.recommend(big, "tee", TEE, "regular")
    assert result["size"] == "L" and result["outside_chart"] is True
    assert result["confidence"]["level"] == "low"
    small = {"height": 150, "chest": 70, "waist": 60, "shoulder": 36}
    assert sizing.recommend(small, "tee", TEE, "regular")["size"] == "S"


def test_estimate_measurements_known_values():
    assert sizing.estimate_measurements(178, 75, "mens", "average") == {
        "chest": 96.0, "waist": 85.5, "hips": 98.5, "inseam": 80.0, "shoulder": 43.5}
    womens = sizing.estimate_measurements(165, 60, "womens", "average")
    assert womens == {"chest": 89.0, "waist": 72.0, "hips": 99.0, "inseam": 75.0, "shoulder": 39.0}
    athletic = sizing.estimate_measurements(178, 75, "mens", "athletic")
    assert athletic["chest"] > 96.0 and athletic["waist"] < 85.5
    with pytest.raises(sizing.SizingError):
        sizing.estimate_measurements(178, 75, "mens", "giant")


def test_complete_body_fills_gaps_only():
    body, estimated = sizing.complete_body({"height": 178, "weight": 75, "range": "mens", "build": "average",
                                            "chest": 101, "estimated": []})
    assert body["chest"] == 101 and body["waist"] == 85.5
    assert estimated == ["hips", "inseam", "shoulder", "waist"]
    body, estimated = sizing.complete_body({"height": 178, "chest": 101})
    assert body["waist"] is None and estimated == []


def test_validate_chart_rejects_bad_charts():
    ok = [{"label": "1", "waist": [70, 75], "hips": [90, 95], "inseam": [76, 82]},
          {"label": "2", "waist": [75, 80], "hips": [95, 100], "inseam": [77, 83]}]
    assert sizing.validate_chart("jeans", ok)[1]["waist"] == [75.0, 80.0]
    for bad in (ok[:1],                                                   # one size only
                [ok[1], ok[0]],                                           # not ascending
                [ok[0], dict(ok[1], label="1")],                          # duplicate label
                [ok[0], dict(ok[1], waist=[80, 75])],                     # min after max
                [ok[0], {"label": "2", "waist": [75, 80]}],               # missing areas
                [ok[0], dict(ok[1], hips=["a", "b"])]):
        with pytest.raises(sizing.SizingError):
            sizing.validate_chart("jeans", bad)


def test_sample_brands_give_sensible_sizes_for_an_average_body():
    body, _ = sizing.complete_body({"height": 178, "weight": 75, "range": "mens", "build": "average"})
    loom = next(b for b in CHARTS if b["id"] == "loomhaven")
    assert sizing.recommend(body, "tee", loom["charts"]["tee"]["sizes"])["size"] == "M"
    calder = next(b for b in CHARTS if b["id"] == "calderpike")
    assert sizing.recommend(body, "jeans", calder["charts"]["jeans"]["sizes"])["size"] == "32"
