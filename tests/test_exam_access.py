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


if __name__ == "__main__":
    unittest.main()
