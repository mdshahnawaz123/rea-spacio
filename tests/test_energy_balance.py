"""T-063: Server validation tests for project.energy settings (incl. night_ach & comfort_threshold)."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class EnergySettingsValidationTests(unittest.TestCase):
    def test_valid_energy_settings_pass(self):
        doc = {
            "name": "Energy Test",
            "energy": {
                "u_wall": 0.25,
                "g_value": 0.25,
                "shading": 0.6,
                "ach": 0.4,
                "night_ach": 2.5,
                "mass_kj": 240,
                "comfort_threshold": 27.5,
            },
        }
        self.assertIsNone(server._validate_project_document(doc))

    def test_invalid_energy_settings_rejected(self):
        for bad in [
            {"energy": "bad"},
            {"energy": {"g_value": 1.5}},
            {"energy": {"night_ach": -1}},
            {"energy": {"night_ach": 50}},
            {"energy": {"u_wall": True}},
            {"energy": {"comfort_threshold": 60}},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")

    def test_values_the_page_accepts_can_be_saved(self):
        """An older project with air changes 0 or no sun through the glass must stay savable."""
        for ok in ({"ach": 0}, {"g_value": 0}, {"shading": 0}, {"g_value": 1, "shading": 1}, {"u_wall": 0.0}, None):
            self.assertIsNone(server._validate_project_document({"name": "Old", "energy": ok}), ok)


if __name__ == "__main__":
    unittest.main()
