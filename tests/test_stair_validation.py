import unittest
from server import _validate_project_document

class StairPersistenceValidation(unittest.TestCase):
    def validate(self, plan):
        return _validate_project_document({"alternatives": [{"masses": [{"corePlan": plan}]}]})

    def test_legacy_and_partial_settings(self):
        self.assertIsNone(self.validate(None))
        for core in ({}, {"stairSettings": {"width": 1.5}}, {"conceptStair": True, "conceptRoofStair": False, "stairDirection": "across"}):
            self.assertIsNone(self.validate({"cores": [core], "routes": []}))

    def test_malformed_collections(self):
        for plan in ("invalid", {}, {"cores": "bad", "routes": []}, {"cores": [None], "routes": []}, {"cores": [{}]*25, "routes": []}):
            with self.subTest(plan=plan):
                self.assertIsNotNone(self.validate(plan))

    def test_invalid_stair_values(self):
        for core in ({"stairDirection": "invalid"}, {"conceptStair": "false"}, {"conceptRoofStair": 1}, {"stairSettings": []}):
            self.assertIsNotNone(self.validate({"cores": [core], "routes": []}))
        for key, value in (("width", 0), ("landing", float("inf")), ("going", True), ("maxRiser", float("nan"))):
            self.assertIsNotNone(self.validate({"cores": [{"stairSettings": {key: value}}], "routes": []}))

if __name__ == "__main__":
    unittest.main()
