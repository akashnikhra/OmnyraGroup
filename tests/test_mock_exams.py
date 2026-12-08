import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import build_site_pages as b  # noqa: E402


def aigp():
    return next(m for m in b.MOCK_EXAMS if m["slug"] == "aigp")


class ConfigTests(unittest.TestCase):
    def test_aigp_entry(self):
        a = aigp()
        self.assertEqual((a["status"], a["mocks"], a["questions"], a["minutes"], a["pass_percent"]),
                         ("live", 8, 100, 165, 70))
        self.assertEqual((a["price_inr"], a["price_usd"]), (1000, 12))

    def test_placeholders_coming_soon(self):
        soon = [m["code"] for m in b.MOCK_EXAMS if m["status"] == "coming_soon"]
        self.assertEqual(soon, ["CIPP/E", "ISO 27001", "CRISC"])
        self.assertEqual([m["slug"] for m in b.live_exams()], ["aigp"])

    def test_slugs_url_safe(self):
        for m in b.MOCK_EXAMS:
            self.assertRegex(m["slug"], r"^[a-z0-9-]+$")

    def test_badge_svg(self):
        s = b.badge_svg("CIPP/E", "Risk & Control")
        self.assertTrue(s.startswith("<svg"))
        self.assertIn("#0b2545", s)
        self.assertIn("#e11d2e", s)
        self.assertIn("Risk &amp; Control", s)
        self.assertIn("MOCK EXAMS", s)
        self.assertNotIn("iapp", s.lower())


NO_PAYMENT_WORDS = r"\bupi\b|pay by|buy on whatsapp"


class HubTests(unittest.TestCase):
    def test_hub(self):
        h = b.mock_exams_hub()
        self.assertIn('<link rel="canonical" href="https://omnyragroup.online/mock-exams/">', h)
        self.assertIn("<title>Certification Mock Exams | OMNyra Group</title>", h)
        self.assertIn('href="/mock-exams/aigp/"', h)
        self.assertEqual(h.count("Coming soon"), 3)
        self.assertNotIn('href="/mock-exams/cipp-e/"', h)
        self.assertIn('"@type":"ItemList"', h)
        self.assertIn('"@type":"BreadcrumbList"', h)
        self.assertIn("₹1,000", h)
        self.assertNotRegex(h.lower(), NO_PAYMENT_WORDS)


if __name__ == "__main__":
    unittest.main()
