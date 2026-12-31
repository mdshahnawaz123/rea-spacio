"""One list of all Arabic of ArchiTwin Concept for a native reviewer.

    python tools/arabic_review.py arabic-concept.csv        (UTF-8, opens in Excel)

The words come from web/locales/ar.review.json. Newest first; the last two columns are for the reviewer. Nothing is changed in the app."""
import csv, json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HEAD = ["No.", "New in", "Where (key)", "English", "Arabic", "OK? (yes / no)", "Better Arabic"]


def rows():
    s = json.loads((ROOT / "web/locales/ar.review.json").read_text(encoding="utf-8"))["strings"]
    order = sorted(s, key=lambda k: s[k].get("new", ""), reverse=True)               # the newest phase first; inside it the order of the screens stays
    return [[i, s[k].get("new", "before phase 2"), k, s[k]["en"], s[k]["ar"], "yes" if s[k].get("reviewed") else "", ""] for i, k in enumerate(order, 1)]


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    with open(sys.argv[1], "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows([HEAD, *rows()])
    print(len(rows()), "strings")
