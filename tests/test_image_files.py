"""The image of the web version holds every Python file that server.py loads (31 December 2026: traces.py was missing in it)."""
import re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ImageFiles(unittest.TestCase):
    def test_every_own_module_is_copied(self):
        own, todo, seen = {p.stem for p in ROOT.glob("*.py")}, ["server"], set()
        while todo:
            name = todo.pop()
            if name in seen:
                continue
            seen.add(name)
            text = (ROOT / f"{name}.py").read_text(encoding="utf-8")
            todo += [m for m in re.findall(r"^\s*(?:import|from)\s+(\w+)", text, re.M) if m in own]
        copied = re.search(r"^COPY (server\.py .*?) \./$", (ROOT / "Dockerfile.hosted").read_text(encoding="utf-8"), re.M).group(1).split()
        self.assertEqual(sorted(f"{m}.py" for m in seen if f"{m}.py" not in copied), [])
        watched = (ROOT / ".github/workflows/build-spacio.yml").read_text(encoding="utf-8")
        self.assertEqual([m for m in sorted(seen) if f"'{m}.py'" not in watched], [])


if __name__ == "__main__":
    unittest.main()
