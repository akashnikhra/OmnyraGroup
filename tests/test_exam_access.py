"""Static checks for the Exam Portal access-duration feature (no Supabase needed)."""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTAL = os.path.join(ROOT, "Exam Portal")


def read(rel):
    with open(os.path.join(PORTAL, rel), encoding="utf-8") as f:
        return f.read()


def fn_body(sql, name):
    start = sql.index("function public.%s(" % name)
    return sql[start:sql.index("$$;", sql.index("$$", start) + 2)]


class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.sql = read("supabase/migration_exam_access_v4.sql")

    def test_adds_nullable_column(self):
        self.assertIn("add column if not exists access_expires_at timestamptz", self.sql)
        self.assertNotRegex(self.sql.lower(), r"update\s+public\.exam_invites\s+set\s+access_expires_at")

    def test_checks_use_expiry(self):
        live = "access_expires_at is null or i.access_expires_at > now()"
        self.assertIn(live, fn_body(self.sql, "check_invite"))
        self.assertIn(live, fn_body(self.sql, "start_attempt"))
        policy = self.sql[self.sql.index('create policy "own codes read"'):]
        self.assertIn(live, policy[:policy.index(";")])

    def test_validate_invite_raises_access_expired(self):
        body = fn_body(self.sql, "validate_invite")
        self.assertIn("raise exception 'ACCESS_EXPIRED'", body)

    def test_resume_allowed_after_expiry(self):
        body = fn_body(self.sql, "start_attempt")
        self.assertLess(body.index("Resume existing active attempt"), body.index("raise exception 'NOT_INVITED'"))


class ClientTests(unittest.TestCase):
    def test_remote_reads_and_writes_expiry(self):
        js = read("assets/remote.js")
        self.assertIn("id,email,exam_code,exam_id,status,emailed_at,access_expires_at,created_at,updated_at", js)
        self.assertRegex(js, r"async function extendInvites\(ids, iso\)")
        self.assertRegex(js, r"async function myAccessUntil\(\)")
        exports = js[js.index("window.OmnyraRemote = {"):]
        for name in ("extendInvites", "myAccessUntil", "myExpiredAccess"):
            self.assertIn(name, exports)
        # undefined expiry must not be sent (keeps an existing end date on re-invite)
        self.assertIn('if (r.access_expires_at !== undefined) row.access_expires_at = r.access_expires_at;', js)

    def test_my_exam_ids_drops_expired(self):
        js = read("assets/remote.js")
        body = js[js.index("async function myExamIds()"):js.index("async function myInvites()")]
        self.assertIn("access_expires_at", body)
        # an exam with an attempt in progress stays reachable after access ends (server allows resume)
        self.assertIn('.from("attempts")', body)
        self.assertIn('["created", "in-progress", "autosaved"]', body)

    def test_messages(self):
        self.assertIn("ACCESS_EXPIRED:", read("assets/portal.js"))
        login = read("student/login.html")
        self.assertIn("Contact OMNyra to renew.", login)
        self.assertIn("myExpiredAccess", login)
        home = read("student/index.html")
        self.assertIn("myAccessUntil", home)
        self.assertIn("Access until", home)


class AdminPageTests(unittest.TestCase):
    def setUp(self):
        self.h = read("admin/access.html")

    def test_loads_helper_and_has_duration_field(self):
        self.assertIn('<script src="../assets/access.js"></script>', self.h)
        # grant-access flow (2026-12-22): duration is a radio group on the Grant panel
        for v in ('value="2"', 'value="6"', 'value="none"', 'value="keep"'):
            self.assertIn('name="grantMonths" ' + v, self.h)
        self.assertIn("Pick an access duration.", self.h)

    def test_end_dates_looked_up_per_email(self):
        js = read("assets/remote.js")
        self.assertRegex(js, r"async function invitesForEmails\(emails\)")
        self.assertIn("invitesForEmails", js[js.index("window.OmnyraRemote = {"):])
        # Grant and bulk both reload the full paged list from the server before reading end dates
        # (invitesForEmails itself is unpaged and capped at 1000 rows, so the page no longer uses it)
        self.assertGreaterEqual(self.h.count("await refreshInvites();"), 2)
        self.assertIn("R.listAllInvitesAdmin()", self.h)

    def test_bulk_column_and_errors(self):
        self.assertIn("access_months", self.h)
        self.assertIn("access_months must be 2, 6 or none", self.h)
        self.assertIn("access_months required for a new student", self.h)

    def test_list_column_and_extend(self):
        # grant-access flow (2026-12-22): one row per student, Extend all on the row
        self.assertIn("<th>Access until</th>", self.h)
        self.assertIn("data-extend-all", self.h)
        self.assertIn("R.extendInvites(", self.h)
        # no Extend on revoked students or "No limit" access (would turn unlimited into a date)
        self.assertIn("const canExtend = s.status !== 'revoked' && s.accessUntil !== null;", self.h)

    def test_template_has_months_column(self):
        self.assertIn("email,exam_code,access_months", read("questions/template-invites.csv"))
        self.assertIn("email,exam_code,access_months", self.h)


class DeployTests(unittest.TestCase):
    def test_invite_email_skips_expired_access(self):
        ts = read("supabase/functions/send-invites/index.ts")
        self.assertIn('.select("id,email,exam_code,exam_id,status,access_expires_at")', ts)
        self.assertIn("skipped_access_expired", ts)

    def test_setup_doc_lists_v4(self):
        self.assertIn("migration_exam_access_v4.sql", read("SUPABASE_SETUP.md"))


if __name__ == "__main__":
    unittest.main()
