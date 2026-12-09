import unittest
from server import _validate_project_document


class DoorPersistenceValidation(unittest.TestCase):
    def validate(self, mass):
        return _validate_project_document({"alternatives": [{"masses": [mass]}]})

    def test_legacy_and_valid_door_access(self):
        self.assertIsNone(self.validate({}))
        mass = {"doorPlan": {"source": "custom", "facadeCount": 4, "doors": [
            {"id": "entry", "floor": 0, "facade": 0, "distance": 3.5, "width": 1.2, "height": 2.2}
        ]}, "entryDoorId": "entry"}
        self.assertIsNone(self.validate(mass))

    def test_malformed_plans_and_entry_references(self):
        for mass in (
            {"doorPlan": "bad"},
            {"doorPlan": {"source": "custom", "facadeCount": 4, "doors": "bad"}},
            {"doorPlan": {"source": "custom", "facadeCount": 4, "doors": [{"id": "d"}, {"id": "d"}]}},
            {"doorPlan": {"source": "custom", "facadeCount": 4, "doors": []}, "entryDoorId": "missing"},
            {"entryDoorId": "orphan"},
        ):
            with self.subTest(mass=mass):
                self.assertIsNotNone(self.validate(mass))

    def test_invalid_door_values(self):
        base = {"source": "custom", "facadeCount": 4, "doors": [
            {"id": "door", "floor": 0, "facade": 0, "distance": 3, "width": 1.2, "height": 2.2}
        ]}
        for key, value in (("floor", True), ("facade", 4), ("distance", float("inf")),
                           ("width", .2), ("height", float("nan"))):
            with self.subTest(key=key):
                plan = {**base, "doors": [{**base["doors"][0], key: value}]}
                self.assertIsNotNone(self.validate({"doorPlan": plan}))


if __name__ == "__main__":
    unittest.main()
