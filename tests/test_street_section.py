"""T-066: Server validation tests for site.zeroPoint."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class ZeroPointValidationTests(unittest.TestCase):
    def test_valid_zero_point_passes(self):
        doc = {
            "name": "Zero Point Test",
            "site": {
                "zeroPoint": {
                    "x": 10.5,
                    "y": 20.25,
                    "easting": 345120.5,
                    "northing": 2784210.25,
                    "height": 4.2,
                    "label": "Survey BM-1",
                }
            },
        }
        self.assertIsNone(server._validate_project_document(doc))

    def test_invalid_zero_point_rejected(self):
        for bad in [
            {"site": {"zeroPoint": "bad"}},
            {"site": {"zeroPoint": {"x": 10}}},
            {"site": {"zeroPoint": {"x": True, "y": 2}}},
            {"site": {"zeroPoint": {"x": 1, "y": 2, "easting": "abc"}}},
            {"site": {"zeroPoint": {"x": 1, "y": 2, "label": "z" * 100}}},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")


if __name__ == "__main__":
    unittest.main()
