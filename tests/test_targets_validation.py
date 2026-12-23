import unittest
from server import _validate_project_document


class TargetsValidation(unittest.TestCase):
    def test_absent_and_numbers(self):
        for doc in ({}, {"targets": None}, {"targets": {}}, {"targets": {"homes": 120, "land_value": 2.5e7, "parking_spare": -3, "irr": None}}):
            self.assertIsNone(_validate_project_document(doc))

    def test_anything_else_is_refused(self):
        for bad in ([], "x", {"homes": "120"}, {"homes": True}, {"homes": float("nan")}, {"homes": [1]}, {"gfa": 1e20}, {"<b>": 1}, {f"k{i}": 1 for i in range(41)}):
            with self.subTest(bad=bad):
                self.assertIsNotNone(_validate_project_document({"targets": bad}))


if __name__ == "__main__":
    unittest.main()
