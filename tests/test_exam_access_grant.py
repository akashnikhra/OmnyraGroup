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


class RemoteHelperTests(unittest.TestCase):
    def setUp(self):
        self.js = read("assets/remote.js")

    def fn(self, name):
        start = self.js.index("async function %s(" % name)
        nxt = self.js.find("\nasync function ", start + 10)
        return self.js[start:nxt if nxt != -1 else len(self.js)]

    def test_helpers_defined_and_exported(self):
        exports = self.js[self.js.index("window.OmnyraRemote = {"):]
        for name in ("listAllInvitesAdmin", "ensureCodesForExams", "sendInviteEmailsChunked"):
            self.assertIn("async function %s(" % name, self.js)
            self.assertIn(name, exports)

    def test_all_invites_are_paged(self):
        self.assertIn(".range(", self.fn("listAllInvitesAdmin"))

    def test_auto_codes_are_labelled(self):
        body = self.fn("ensureCodesForExams")
        self.assertIn('label: "auto"', body)
        self.assertIn("pickCodeForExam", body)
        self.assertIn("autoCodeName", body)

    def test_email_chunks_of_200(self):
        self.assertIn("200", self.fn("sendInviteEmailsChunked"))

    def test_no_backend_files_changed(self):
        out = subprocess.run(["git", "diff", "--name-only", BASE, "--", "Exam Portal/supabase"],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
        self.assertEqual(out, "")


if __name__ == "__main__":
    unittest.main()
