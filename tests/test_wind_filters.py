"""T-065: Server validation tests for project.windFilter."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class WindFilterValidationTests(unittest.TestCase):
    def test_valid_wind_filter_passes(self):
        doc = {
            "name": "Wind Test",
            "windFilter": {
                "sectors": 12,
                "months": [11, 12, 1, 2, 3],
                "hourStart": 16,
                "hourEnd": 22,
                "minWs": 1.0,
                "maxWs": 15.0,
                "minT": 10.0,
                "maxT": 35.0,
                "comfortSpeed": 4.0,
            },
        }
        self.assertIsNone(server._validate_project_document(doc))

    def test_invalid_wind_filter_rejected(self):
        for bad in [
            {"windFilter": "bad"},
            {"windFilter": {"sectors": 10}},
            {"windFilter": {"months": []}},
            {"windFilter": {"months": [13]}},
            {"windFilter": {"hourStart": 25}},
            {"windFilter": {"minWs": -2}},
            {"windFilter": {"comfortSpeed": 100}},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")


if __name__ == "__main__":
    unittest.main()
