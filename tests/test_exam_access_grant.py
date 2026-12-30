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


class GrantPanelTests(unittest.TestCase):
    def setUp(self):
        self.h = read("admin/access.html")

    def test_grant_panel_elements(self):
        for i in ('id="grantEmails"', 'id="grantExams"', 'id="grantSendEmail"', 'id="grantPreview"',
                  'id="grantBtn"', 'id="advancedCodes"'):
            self.assertIn(i, self.h)
        self.assertIn('<details id="advancedCodes"', self.h)
        self.assertIn("data-family", self.h)

    def test_grant_uses_rules_and_existing_writes(self):
        for call in ("A.parseEmails(", "A.planGrant(", "R.ensureCodesForExams(", "R.addInvites(",
                     "A.oneInvitePerEmail(", "R.sendInviteEmailsChunked(", "P.notify("):
            self.assertIn(call, self.h)

    def test_old_single_invite_form_gone(self):
        for gone in ("getElementById('oneOk')", "getElementById('oneError')", 'id="oneCode"', 'id="oneMonths"'):
            self.assertNotIn(gone, self.h)

    def test_bulk_accepts_several_exams_per_cell(self):
        self.assertIn("A.parseExamCell(", self.h)
        self.assertIn("AIGP-ALL", read("questions/template-invites.csv"))


class StudentsViewTests(unittest.TestCase):
    def setUp(self):
        self.h = read("admin/access.html")

    def test_one_row_per_student(self):
        self.assertIn("A.groupByStudent(", self.h)
        self.assertIn("R.listAllInvitesAdmin(", self.h)
        self.assertNotIn("R.listInvitesAdmin(", self.h)

    def test_row_actions_and_filters(self):
        for attr in ("data-revoke-one", "data-reinstate-one", "data-add-exams", "data-extend-all",
                     "data-revoke-all", "data-reinstate-all", "data-resend"):
            self.assertIn(attr, self.h)
        for i in ('id="studentSearch"', 'id="studentExam"', 'id="studentStatus"', 'id="emailAllBtn"'):
            self.assertIn(i, self.h)

    def test_bulk_email_is_one_per_student(self):
        body = self.h[self.h.index("getElementById('emailAllBtn').addEventListener"):]
        self.assertIn("emailStudents(", body[:body.index("});")])
        email_fn = self.h[self.h.index("async function emailStudents("):]
        self.assertIn("A.oneInvitePerEmail(", email_fn[:email_fn.index("\n    }\n")])

    def test_no_browser_prompt_and_no_inline_status(self):
        self.assertNotIn("window.prompt(", self.h)
        self.assertNotIn('id="emailStatus"', self.h)
        self.assertNotIn("setEmailStatus(", self.h)


class TopUpBannerTests(unittest.TestCase):
    def setUp(self):
        self.h = read("admin/access.html")

    def handler(self):
        start = self.h.index("getElementById('topUpBtn').addEventListener")
        return self.h[start:self.h.index("\n    });", start)]

    def test_banner_markup(self):
        self.assertIn('<section id="topUpBanner"', self.h)
        self.assertRegex(self.h, r'<section id="topUpBanner"[^>]*\shidden')
        self.assertIn('id="topUpBtn"', self.h)
        self.assertIn('id="topUpReview"', self.h)
        self.assertIn("A.topUpCandidates(", self.h)

    def test_top_up_confirms_then_writes_without_email(self):
        body = self.handler()
        self.assertIn("window.confirm(", body)
        self.assertIn("writeGrants(", body)
        self.assertLess(body.index("window.confirm("), body.index("writeGrants("))
        self.assertIn("sendEmail: false", body)
        self.assertNotIn("sendInviteEmails", body)
        self.assertNotIn("emailStudents(", body)

    def test_top_up_keeps_each_students_end(self):
        self.assertIn("access_expires_at: st.access_expires_at", self.h)


ADMIN_PAGES = ("admin/access.html", "admin/login.html", "admin/upload.html", "admin/index.html", "admin/students.html")


class AdminPopupTests(unittest.TestCase):
    def test_no_inline_message_elements(self):
        for page in ADMIN_PAGES:
            h = read(page)
            self.assertEqual(re.findall(r'<(?:p|div|span)[^>]*id="\w*(?:Error|Status|Sent|Ok)"', h), [], page)
            self.assertNotIn('class="error-text"', h, page)

    def test_pages_use_notify(self):
        for page in ADMIN_PAGES:
            self.assertIn("P.notify(", read(page), page)


class ReviewFixTests(unittest.TestCase):
    def setUp(self):
        self.h = read("admin/access.html")

    def test_end_dates_from_full_paged_list(self):
        # invitesForEmails is unpaged (1000-row cap): grant + bulk must use the full list.
        self.assertNotIn("R.invitesForEmails(", self.h)

    def test_grant_click_guarded_before_any_await(self):
        i = self.h.index("getElementById('grantBtn').addEventListener('click'")
        body = self.h[i:i + 600]
        self.assertIn("if (granting) return;", body)
        self.assertLess(body.index("granting = true"), body.index("await "))

    def test_write_reuses_existing_code(self):
        self.assertIn("A.rowCode(", self.h)


class DeferredMinorTests(unittest.TestCase):
    def setUp(self):
        self.h = read("admin/access.html")

    def test_m1_bulk_uses_shared_email_check(self):
        self.assertIn("A.isEmail(em)", self.h)

    def test_m2_write_path_skips_revoked(self):
        self.assertIn("A.skipRevoked(", self.h)
        self.assertIn("'Revoked exams were not re-granted'", self.h)

    def test_m3_paused_codes_not_current_access(self):
        self.assertIn("A.liveCodeInvites(", self.h)
        self.assertIn("codes, now: new Date()", self.h)

    def test_m4_bulk_reports_unpublished(self):
        self.assertIn("cell.unpublished.length", self.h)

    def test_m5_chunked_send_keeps_partial_results(self):
        js = read("assets/remote.js")
        body = js[js.index("async function sendInviteEmailsChunked"):]
        body = body[:body.index("\n}\n") + 3]
        self.assertIn("catch", body)
        self.assertIn("status: 'failed'", body)
        # no "No new emails needed" success pop-up when every email failed
        self.assertIn("if (sent || (!failed.length && (detail.length || !linkNotes))) {", self.h)

    def test_m6_refresh_after_failed_write(self):
        self.assertIn("} finally {\n        await refreshCodes();\n        await refreshInvites();", self.h)

    def test_m7_extend_all_leaves_no_limit_alone(self):
        self.assertIn("r.status !== 'revoked' && r.access_expires_at != null", self.h)

    def test_m8_exam_page_errors_are_error_popups(self):
        ex = read("student/exam.html")
        self.assertNotIn("P.toast(P.friendlyError(e))", ex)
        self.assertGreaterEqual(ex.count("P.notify({ type: 'error'"), 2)


if __name__ == "__main__":
    unittest.main()
