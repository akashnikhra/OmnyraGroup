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

    def test_badge_wraps_long_name(self):
        s = b.badge_svg("AIGP", "AI Governance Professional")
        self.assertIn(">AI Governance</text>", s)
        self.assertIn(">Professional</text>", s)
        self.assertIn(">Lead Auditor</text>", b.badge_svg("ISO 27001", "Lead Auditor"))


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


class DetailTests(unittest.TestCase):
    def test_detail(self):
        p = b.mock_exam_page(aigp())
        self.assertIn('<link rel="canonical" href="https://omnyragroup.online/mock-exams/aigp/">', p)
        self.assertIn("<title>AIGP Mock Exams — Practice Tests | OMNyra Group</title>", p)
        self.assertIn(">Get Access<", p)
        wa = b.wa_link("Hi OMNyra, I'd like access to the AIGP Mock Exams (₹1,000 / $12).")
        self.assertIn('href="%s"' % b.e(wa), p)
        for s in ["₹1,000", "≈ $12 USD", "2 months' access · Portal access sent to your email",
                  "Tap Get Access to chat with our team", "Complete your payment with our team",
                  "Share the email you want to use", "Get your exam portal invite",
                  "OMNyra mock exams are independent practice material and are not affiliated with or "
                  "endorsed by the IAPP. AIGP is a trademark of the IAPP.",
                  "8 mocks", "165 minutes", "70% pass mark"]:
            self.assertIn(b.e(s), p)
        self.assertIn('"priceCurrency":"INR","price":"1000"', p)
        self.assertIn('"priceCurrency":"USD","price":"12"', p)
        self.assertIn('"@type":"FAQPage"', p)
        self.assertNotRegex(p.lower(), NO_PAYMENT_WORDS)

    def test_wa_prefill_keeps_rupee_and_apostrophe(self):
        from urllib.parse import unquote
        wa = b.wa_link("Hi OMNyra, I'd like access to the AIGP Mock Exams (₹1,000 / $12).")
        self.assertEqual(unquote(wa.split("text=", 1)[1]),
                         "Hi OMNyra, I'd like access to the AIGP Mock Exams (₹1,000 / $12).")


class ReviewFixTests(unittest.TestCase):
    def test_every_live_exam_has_disclaimer(self):
        for m in b.live_exams():
            self.assertTrue(m.get("disclaimer", "").strip(), m["slug"])
            self.assertIn(b.e(m["disclaimer"]), b.mock_exam_page(m))

    def test_badge_label_fits_inside_hexagon(self):
        s = b.badge_svg("AIGP", "AI Governance Professional")
        self.assertIn('y="176" fill="#9fd8f0" font-family="Inter,Arial,sans-serif" font-size="11"', s)

    def test_detail_price_box_shows_badge(self):
        p = b.mock_exam_page(aigp())
        box = p[p.index('class="enrol-card price-box'):]
        box = box[:box.index("</aside>")]
        self.assertIn('<div class="price-badge">' + b.badge_svg("AIGP", "AI Governance Professional"), box)

    def test_get_access_in_hero_and_price_box(self):
        self.assertEqual(b.mock_exam_page(aigp()).count(">Get Access<"), 2)


class WiringTests(unittest.TestCase):
    def test_nav_and_footer(self):
        self.assertIn(("/mock-exams/", "Mock Exams"), b.NAV_ITEMS)
        self.assertEqual(b.NAV_ITEMS.index(("/mock-exams/", "Mock Exams")),
                         b.NAV_ITEMS.index(("/programs/", "Programs")) + 1)
        self.assertIn('href="/mock-exams/"', b.footer())


if __name__ == "__main__":
    unittest.main()
