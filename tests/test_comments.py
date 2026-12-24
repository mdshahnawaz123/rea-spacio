"""T-058: Server validation & hosted author stamping tests for project.comments."""
import sys
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server  # noqa: E402


def _sample_comment(cid="c1", text="Check setback", by="Spoofed"):
    return {
        "id": cid,
        "alt": "a1",
        "at": [10.0, 20.0, 5.0],
        "text": text,
        "by": by,
        "when": "2026-12-24T10:00:00Z",
        "done": False,
        "replies": [],
    }


def test_validate_comments_accepts_valid_and_rejects_bad():
    assert server._validate_comments(None) is None
    assert server._validate_comments([_sample_comment()]) is None
    assert server._validate_comments([_sample_comment(cid=f"c{i}") for i in range(301)]) is not None
    assert server._validate_comments([_sample_comment(text="x" * 1001)]) is not None
    assert server._validate_comments([_sample_comment(text="   ")]) is not None
    bad_at = _sample_comment()
    bad_at["at"] = [1, 2]
    assert server._validate_comments([bad_at]) is not None
    many_rep = _sample_comment()
    many_rep["replies"] = [{"text": f"r{i}", "by": "A"} for i in range(31)]
    assert server._validate_comments([many_rep]) is not None


def test_stamp_comment_authors_uses_session_name_never_email():
    proj = {"name": "P", "comments": [_sample_comment(by="hacker@evil.com")]}
    with mock.patch.object(server, "HOSTED", True):
        server._ctx.status = {"user": {"name": "Sara Al Mansoor", "email": "sara@company.ae"}}
        server._stamp_comment_authors(proj, None)
        assert proj["comments"][0]["by"] == "Sara Al Mansoor"

        # If session name itself looks like an email, strip the domain
        proj2 = {"name": "P", "comments": [_sample_comment(by="spoof")]}
        server._ctx.status = {"user": {"name": "ali@company.ae"}}
        server._stamp_comment_authors(proj2, None)
        assert "@" not in proj2["comments"][0]["by"]
        assert proj2["comments"][0]["by"] == "ali"
        server._ctx.__dict__.clear()
