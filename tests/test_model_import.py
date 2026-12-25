"""T-060: Server validation tests for project.referenceModels."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server  # noqa: E402


def _sample_ref(rid="ref_1"):
    return {
        "id": rid,
        "name": "Existing Tower.ifc",
        "format": "ifc",
        "unit": "m",
        "upAxis": "z",
        "pos": [10.0, 20.0, 0.0],
        "rotDeg": 15.0,
        "visible": True,
        "asNeighbour": False,
        "outer": [[0, 0], [20, 0], [20, 15], [0, 15]],
        "height": 34.0,
    }


def test_validate_reference_models():
    assert server._validate_reference_models(None) is None
    assert server._validate_reference_models([_sample_ref()]) is None
    assert server._validate_reference_models([_sample_ref(f"r{i}") for i in range(21)]) is not None
    bad_fmt = _sample_ref()
    bad_fmt["format"] = "skp"
    assert server._validate_reference_models([bad_fmt]) is not None
    bad_h = _sample_ref()
    bad_h["height"] = -5
    assert server._validate_reference_models([bad_h]) is not None
    bad_outer = _sample_ref()
    bad_outer["outer"] = [[0, 0]] * 65
    assert server._validate_reference_models([bad_outer]) is not None
