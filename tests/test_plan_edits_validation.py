import copy
import unittest
from server import _validate_project_document

GOOD = {"sets": [{"f": [1, 2, 3], "n": 8, "p": [[0, 0], [40, 0], [40, 20.5]], "h": [{"i": 4, "t": "b2", "r": [0, 0, 9.5, 0, 9.5, 9, 0, 9], "e": 1, "l": 1}]}]}


class PlanEditsValidation(unittest.TestCase):
    def validate(self, plan):
        return _validate_project_document({"alternatives": [{"masses": [{"planEdits": plan}]}]})

    def test_absent_and_good(self):
        self.assertIsNone(self.validate(None))
        self.assertIsNone(self.validate(GOOD))

    def test_bad_values(self):
        def bad(change):
            plan = copy.deepcopy(GOOD)
            change(plan)
            return plan
        cases = ["x", {}, {"sets": []}, {"sets": [1]},
                 bad(lambda p: p["sets"].append(copy.deepcopy(p["sets"][0]))),
                 bad(lambda p: p["sets"][0].update(f=[True])), bad(lambda p: p["sets"][0].update(f=[1, 1])), bad(lambda p: p["sets"][0].update(n="8")),
                 bad(lambda p: p["sets"][0].update(p=[[0, 0]])), bad(lambda p: p["sets"][0].update(p=[[0, 0], [1, 1], [float("nan"), 2]])),
                 bad(lambda p: p["sets"][0]["h"][0].update(t="<b>")), bad(lambda p: p["sets"][0]["h"][0].update(i=0)),
                 bad(lambda p: p["sets"][0]["h"][0].update(r=[0, 0, 1, 1])), bad(lambda p: p["sets"][0]["h"][0].update(r=[0, 0, 1, 1, 2, float("inf")])),
                 bad(lambda p: p["sets"][0]["h"][0].update(l=True)), bad(lambda p: p["sets"][0]["h"].append(copy.deepcopy(p["sets"][0]["h"][0])))]
        for plan in cases:
            with self.subTest(plan=plan):
                self.assertIsNotNone(self.validate(plan))


if __name__ == "__main__":
    unittest.main()
