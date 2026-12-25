"""T-062: Server validation tests for project.noiseSources and project.noiseWalls."""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class NoiseSourcesValidationTests(unittest.TestCase):
    def test_valid_noise_sources_and_walls_pass(self):
        doc = {
            "name": "Test",
            "noiseSources": [
                {"id": "ns_1", "kind": "point", "name": "Plant", "levelDb": 96.5, "pts": [[10, 20]], "height": 2.0},
                {"id": "ns_2", "kind": "line", "name": "Rail", "levelDb": 72.0, "pts": [[0, 0], [50, 0]], "height": 0.8},
            ],
            "noiseWalls": [
                {"id": "nw_1", "name": "Barrier", "pts": [[5, 5], [45, 5]], "height": 3.5},
            ],
        }
        self.assertIsNone(server._validate_project_document(doc))

    def test_invalid_noise_source_rejected(self):
        for bad in [
            {"noiseSources": "not-a-list"},
            {"noiseSources": [{"id": "ns_1", "kind": "area", "levelDb": 80, "pts": [[0, 0]]}]},
            {"noiseSources": [{"id": "ns_1", "kind": "point", "levelDb": 5, "pts": [[0, 0]]}]},
            {"noiseSources": [{"id": "ns_1", "kind": "line", "levelDb": 70, "pts": [[0, 0]]}]},
            {"noiseSources": [{"kind": "point", "levelDb": 90, "pts": [[0, 0]]}]},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")

    def test_invalid_noise_wall_rejected(self):
        for bad in [
            {"noiseWalls": "not-a-list"},
            {"noiseWalls": [{"id": "nw_1", "pts": [[0, 0]], "height": 3}]},
            {"noiseWalls": [{"id": "nw_1", "pts": [[0, 0], [10, 0]], "height": 25}]},
            {"noiseWalls": [{"pts": [[0, 0], [10, 0]], "height": 3}]},
        ]:
            self.assertIsNotNone(server._validate_project_document(bad), f"Expected rejection for {bad}")


if __name__ == "__main__":
    unittest.main()
