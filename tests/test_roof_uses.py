"""T-067A: Server validation tests for project.roofZones."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class RoofUsesValidationTests(unittest.TestCase):
    def test_valid_roof_zones_pass(self):
        doc = {
            "name": "Roof Test",
            "roofZones": [
                {
                    "id": "ru_1",
                    "massId": "b1",
                    "kind": "solar",
                    "name": "Solar panels",
                    "area": 120.5,
                    "rate": 450,
                    "shapes": [{"outer": [[0, 0], [10, 0], [10, 12], [0, 12]], "holes": []}],
                }
            ],
        }
        self.assertIsNone(server._validate_project_document(doc))

    def test_invalid_roof_zones_rejected(self):
        for bad in [
            {"roofZones": "bad"},
            {"roofZones": [{"id": "ru_1", "massId": "b1", "kind": "helipad"}]},
            {"roofZones": [{"massId": "b1", "kind": "garden"}]},
            {"roofZones": [{"id": "ru_1", "massId": "b1", "kind": "pool", "rate": -5}]},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")


if __name__ == "__main__":
    unittest.main()
