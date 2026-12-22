"""Static checks for the Exam Portal grant-access flow (no Supabase needed)."""
import os
import re
import subprocess
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTAL = os.path.join(ROOT, "Exam Portal")
BASE = "d25b762"  # feat/exam-access-duration: branch base (ledger ruling, Task 0)


def read(rel):
    with open(os.path.join(PORTAL, rel), encoding="utf-8") as f:
        return f.read()


class NotifyTests(unittest.TestCase):
    def test_portal_js_has_notify_stack(self):
        js = read("assets/portal.js")
        self.assertIn("function notify(", js)
        self.assertIn("notify: notify", js)
        self.assertIn("dismissNotify: dismissNotify", js)
        self.assertIn('"alert"', js)
        self.assertIn("6000", js)
        # toast() still exists and routes through notify
        body = js[js.index("function toast("):]
        self.assertIn("notify(", body[:body.index("}") + 1])

    def test_css_has_notify_styles(self):
        css = read("assets/portal.css")
        for s in (".notify-stack", ".notify-error", ".notify-success", ".notify-warning", ".notify-info",
                  "prefers-reduced-motion", ".field-invalid"):
            self.assertIn(s, css)


if __name__ == "__main__":
    unittest.main()
