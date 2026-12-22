"""Static checks for the simpler student sign-in page (no Supabase needed)."""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTAL = os.path.join(ROOT, "Exam Portal")


def read(rel):
    with open(os.path.join(PORTAL, rel), encoding="utf-8") as f:
        return f.read()


class StudentLoginCssTests(unittest.TestCase):
    def test_password_inputs_styled(self):
        css = read("assets/portal.css")
        rule = re.search(r'([^{}]*input\[type="email"\][^{}]*)\{', css)
        self.assertIsNotNone(rule)
        self.assertIn('input[type="password"]', rule.group(1))
        self.assertRegex(css, r"\.pass-wrap\s*\{")
        self.assertRegex(css, r"\.pass-toggle\s*\{")


if __name__ == "__main__":
    unittest.main()
