"""The server accepts the roof shapes of the app and refuses anything else."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server  # noqa: E402


@pytest.mark.parametrize("roof", [None, {"kind": "hip", "angle": 25, "color": "#8a5a44"}, {"kind": "mansard", "angle": 45, "cap": 3},
                                  {"kind": "gable", "angle": 30, "turn": True}, {"kind": "shed", "angle": 10, "low": 2}, {"kind": "flat"}])
def test_good_roofs(roof):
    assert server._validate_roof(roof) is None


@pytest.mark.parametrize("roof", ["hip", {}, {"kind": "dome"}, {"kind": "hip", "angle": 80}, {"kind": "hip", "angle": float("nan")}, {"kind": "hip", "angle": True},
                                  {"kind": "shed", "low": -1}, {"kind": "shed", "low": 1.5}, {"kind": "gable", "turn": "yes"}, {"kind": "hip", "color": "red\"><script>"}])
def test_bad_roofs(roof):
    assert server._validate_roof(roof)
