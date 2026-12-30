import os
import re
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import build_site_pages as b  # noqa: E402


def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


NO_PAYMENT_WORDS = r"\bupi\b|pay by|buy on whatsapp"


class NavHighlightTests(unittest.TestCase):
    def test_generated_nav_marks_mock_exams_new(self):
        n = b.nav()
        self.assertIn('<a class="nav-hot" href="/mock-exams/">Mock Exams<span class="nav-new">New</span></a>', n)
        self.assertEqual(n.count('class="nav-new"'), 2)  # desktop links + mobile panel

    def test_homepage_nav_marks_mock_exams_new(self):
        h = read("index.html")
        self.assertEqual(h.count('<a href="/mock-exams/" class="nav-hot">Mock Exams<span class="nav-new">New</span></a>'), 2)


class PromoAssetTests(unittest.TestCase):
    def test_generated_pages_load_promo_assets(self):
        self.assertIn('<link rel="stylesheet" href="/assets/promo.css">', b.head("t", "d", "/x/", []))
        self.assertIn('<script src="/assets/promo.js" defer></script>', b.footer())

    def test_homepage_loads_promo_assets(self):
        h = read("index.html")
        self.assertIn('<link rel="stylesheet" href="/assets/promo.css">', h)
        self.assertIn('<script src="/assets/promo.js" defer></script>', h)

    def test_promo_js_offer_matches_config(self):
        js = read("assets/promo.js")
        a = next(m for m in b.MOCK_EXAMS if m["slug"] == "aigp")
        for plan in a["plans"]:
            self.assertIn(b.fmt_inr(plan["inr"]), js)
            self.assertIn("$%d" % plan["usd"], js)
            self.assertIn("%d months" % plan["months"], js)
        self.assertIn("Get Access", js)
        self.assertIn("https://wa.me/919063370816", js)
        self.assertIn("/mock-exams/aigp/", js)
        self.assertNotRegex(js.lower(), NO_PAYMENT_WORDS)

    def test_promo_js_rules(self):
        js = read("assets/promo.js")
        for rule in ["/mock-exams", "Exam(%20| )Portal", "sessionStorage", "localStorage",
                     "Escape", "aria-modal", "prefers-reduced-motion"]:
            self.assertIn(rule, js)
        self.assertRegex(js, r"DISMISS_DAYS\s*=\s*7\b")
        self.assertRegex(js, r"DELAY_MS\s*=\s*10000\b")
        self.assertRegex(js, r"SCROLL_RATIO\s*=\s*0\.25\b")
        # the delay counts from when the page started opening, not from when this
        # deferred script ran (the homepage takes ~4s to parse plus a long 3D start-up)
        self.assertIn("Math.max(0, DELAY_MS - sinceOpen())", js)
        self.assertEqual(len(re.findall(r"\bheadline:", js)), 3)

    def test_promo_count_is_live_with_a_fallback_matching_the_builder(self):
        js = read("assets/promo.js")
        a = next(m for m in b.MOCK_EXAMS if m["slug"] == "aigp")
        self.assertRegex(js, r"FALLBACK_MOCKS\s*=\s*%d\b" % a["mocks"])
        self.assertRegex(js, r'PREFIX\s*=\s*"%s"' % re.escape(b.id_prefix(a)))
        self.assertIn("data-mock-prefix", js)
        self.assertIn("/assets/mock-counts.js", js)
        self.assertIn("/Exam%20Portal/assets/config.js", js)
        # no typed-in count left in the copy: every number comes from the live count
        self.assertNotRegex(js, r"\b\d+ (timed |full |full-length )?(AIGP )?mock exams?\b")


if __name__ == "__main__":
    unittest.main()
