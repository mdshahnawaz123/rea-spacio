import copy
import unittest
from server import _validate_project_document

PLAN = {"w": 8.0, "d": 9.0, "side": "bottom", "rooms": [["living", 0, -3, 8, 12], ["living", 0, 2, 3, 4, 1]], "has": [["living", 40.5, 1]]}
CHOICE = {"id": "a", "s": "floor", "k": 2, "t": "b1", "o": [[0, 0], [8, 0], [8, 9], [0, 9]], "n": 3, "r": PLAN, "name": "Ours"}
TYPE = {"id": "t1", "name": "Ours", "type": "b1", "on": False, "plan": {**PLAN, "min": [7, 8], "max": [9, 10]}}


class RoomLayoutValidation(unittest.TestCase):
    def mass(self, plans):
        return _validate_project_document({"alternatives": [{"masses": [{"roomPlans": plans}]}]})

    def types(self, types):
        return _validate_project_document({"homeTypes": types})

    def test_valid(self):
        self.assertIsNone(self.mass([CHOICE, {**CHOICE, "r": None}]))
        self.assertIsNone(self.types([TYPE]))
        self.assertIsNone(self.types([]))

    def test_bad_choices(self):
        self.assertIsNotNone(self.mass("x"))
        self.assertIsNotNone(self.mass([CHOICE] * 401))
        for key, value in (("s", "all"), ("t", "b9"), ("k", 1.5), ("k", True), ("o", [[0, 0]]), ("o", [[0, float("nan")]] * 3), ("r", []), ("name", "x" * 61)):
            with self.subTest(key=key):
                self.assertIsNotNone(self.mass([{**CHOICE, key: value}]))

    def test_bad_layouts_and_types(self):
        for key, value in (("w", 0), ("w", True), ("side", "up"), ("rooms", []), ("rooms", [["living", 0, 0, 1, float("inf")]]),
                           ("rooms", [["<b>", 0, 0, 1, 1]]), ("rooms", [["living", 0, 0, 1, 1]] * 41), ("has", [["living", 1, 5]]), ("max", [1])):
            with self.subTest(key=key, value=str(value)[:30]):
                self.assertIsNotNone(self.mass([{**CHOICE, "r": {**PLAN, key: value}}]))
                t = copy.deepcopy(TYPE)
                t["plan"][key] = value
                self.assertIsNotNone(self.types([t]))
        for key, value in (("name", "<b>"), ("name", ""), ("id", "a b"), ("on", 1), ("type", None), ("plan", PLAN)):
            with self.subTest(key=key):
                self.assertIsNotNone(self.types([{**TYPE, key: value}]))
        self.assertIsNotNone(self.types([TYPE] * 41))


if __name__ == "__main__":
    unittest.main()
