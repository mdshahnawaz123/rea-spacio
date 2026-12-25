"""T-064: Server validation tests for project.climateShift."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class ClimateShiftValidationTests(unittest.TestCase):
    def test_valid_climate_shift_passes(self):
        doc = {
            "name": "Hotter Test",
            "climateShift": {
                "warmerC": 2.5,
                "cityHeatC": 1.5,
                "source": "Client 2050 brief",
                "yearMode": "hot",
                "year": 2024,
            },
        }
        self.assertIsNone(server._validate_project_document(doc))

    def test_invalid_climate_shift_rejected(self):
        for bad in [
            {"climateShift": "bad"},
            {"climateShift": {"warmerC": 8.5}},
            {"climateShift": {"warmerC": -0.5}},
            {"climateShift": {"cityHeatC": 10}},
            {"climateShift": {"warmerC": True}},
            {"climateShift": {"source": "x" * 200}},
            {"climateShift": {"yearMode": "rcp85"}},
            {"climateShift": {"year": 1800}},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")


if __name__ == "__main__":
    unittest.main()
