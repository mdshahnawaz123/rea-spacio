"""The server accepts what houses and offices are planned from and refuses anything else."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server  # noqa: E402

HOUSE = {"v": 1, "front": 0, "beds": 4, "mirror": True, "party": [False, True], "maid": True, "driver": False, "garage": 1, "pool": True, "front_m": 5, "rear_m": 4.5, "step": 1, "inset": 1, "level": 1, "of": 2}
OFFICE = {"v": 1, "core": "side", "tenants": 2, "module": 1.35, "m2": 12, "build_up": 1.1}


def test_good():
    assert server._validate_plan_wishes({}) is None
    assert server._validate_plan_wishes({"homePlan": HOUSE}) is None
    assert server._validate_plan_wishes({"officePlan": OFFICE}) is None
    assert server._validate_plan_wishes({"homePlan": {**HOUSE, "edits": [{"f": 0, "r": "majlis", "s": "y1", "v": 0.8}, {"f": 1, "r": "bathA", "s": "x0", "v": -0.35}]}}) is None


@pytest.mark.parametrize("edits", [{}, "x", [1], [{"f": 0, "r": "majlis", "s": "y1"}], [{"f": 0, "r": "<b>", "s": "y1", "v": 1}], [{"f": 0, "r": "majlis", "s": "z", "v": 1}], [{"f": 0, "r": "majlis", "s": "y1", "v": float("nan")}], [{"f": 0, "r": "majlis", "s": "y1", "v": 1}] * 61])
def test_bad_room_changes(edits):
    assert server._validate_plan_wishes({"homePlan": {**HOUSE, "edits": edits}})


@pytest.mark.parametrize("change", [{"v": 2}, {"beds": 9}, {"beds": True}, {"front": "0"}, {"party": [1, 0]}, {"garage": 5}, {"rear_m": float("nan")}, {"extra": "<script>"}])
def test_bad_house(change):
    assert server._validate_plan_wishes({"homePlan": {**HOUSE, **change}})


@pytest.mark.parametrize("change", [{"v": None}, {"core": "roof"}, {"tenants": 3}, {"tenants": True}, {"m2": 0}, {"module": float("inf")}, {"x": 1}])
def test_bad_office(change):
    assert server._validate_plan_wishes({"officePlan": {**OFFICE, **change}})


def test_numbers_too_long_are_refused():
    handler = next(c for c in vars(server).values() if isinstance(c, type) and hasattr(c, "_parse"))
    asker = handler.__new__(handler)
    with pytest.raises(ValueError):
        asker._parse(b'{"project": {"bay": 1' + b"0" * 400 + b"}}")
    assert asker._parse(b'{"a": 123456789012}') == {"a": 123456789012}
