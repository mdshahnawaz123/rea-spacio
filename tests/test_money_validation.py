"""Payment plan, launches, timing, partner and price premiums are checked before a project is saved."""
import unittest
from server import _validate_project_document as check


class MoneyValidation(unittest.TestCase):
    def money(self, **own):
        return check({"feasibility": {"sale_price": 1000, "appraisal": own}})

    def test_good_and_old_projects(self):
        self.assertIsNone(check({"feasibility": {"sale_price": 1000, "appraisal": {"mode": "rent", "rent_aed_m2": 900}}}))
        self.assertIsNone(self.money(plan=[{"share": 10, "when": "booking"}, {"share": 90, "when": "after_booking", "at": 3}],
                                     launches=[{"share": 100, "start": 4, "months": 6, "price": -5}], land_parts=[{"share": 100, "month": 0}],
                                     timing={"soft": {"curve": "s", "start": 1, "months": None}}, partner={"mode": "profit", "share": 40}, held_pct=20))
        self.assertIsNone(check({"feasibility": {"premium": {"floor_pct": 0.5, "views": [{"kind": "open", "min": 50, "pct": 4}]}}}))
        self.assertIsNone(check({"alternatives": [{"viewLevels": {"key": "abc", "homes": {"m|0|u1": [50, 0, 5, 0]}}}]}))

    def test_bad_values(self):
        for own in ({"plan": "x"}, {"plan": [{"share": 1}] * 13}, {"plan": [5]}, {"plan": [{"share": "<b>"}]}, {"plan": [{"when": "<b>"}]}, {"launches": [{"start": float("nan")}]},
                    {"land_parts": [{"month": []}]}, {"timing": []}, {"timing": {"soft": 3}}, {"timing": {"soft": {"curve": "S curve"}}}, {"partner": "x"}, {"partner": {"share": True}}, {"held_pct": float("inf")}):
            with self.subTest(own=own):
                self.assertIsNotNone(self.money(**own))
        for q in ([], {"floor_pct": "x"}, {"views": [{}] * 7}, {"views": [{"pct": "5"}]}):
            with self.subTest(q=q):
                self.assertIsNotNone(check({"feasibility": {"premium": q}}))
        for v in ([], {"key": "a"}, {"key": 1, "homes": {}}, {"key": "a", "homes": {"u": [1, 2, 3]}}, {"key": "a", "homes": {"u": [1, 2, 3, "x"]}}):
            with self.subTest(v=v):
                self.assertIsNotNone(check({"alternatives": [{"viewLevels": v}]}))


if __name__ == "__main__":
    unittest.main()
