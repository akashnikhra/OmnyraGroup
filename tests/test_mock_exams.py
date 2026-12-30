import os
import sys
import unittest
from urllib.parse import quote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import build_site_pages as b  # noqa: E402


def exam(slug):
    return next(m for m in b.MOCK_EXAMS if m["slug"] == slug)


def aigp():
    return exam("aigp")


class ConfigTests(unittest.TestCase):
    def test_aigp_entry(self):
        a = aigp()
        self.assertEqual((a["status"], a["mocks"], a["questions"], a["minutes"], a["pass_percent"]),
                         ("live", 10, 100, 165, 70))
        self.assertEqual([(x["months"], x["inr"], x["usd"]) for x in a["plans"]], [(6, 1000, 12), (2, 500, 6)])

    def test_placeholders_coming_soon(self):
        soon = [m["code"] for m in b.MOCK_EXAMS if m["status"] == "coming_soon"]
        self.assertEqual(soon, ["CIPP/E", "CIPP/US", "CIPM", "ISO 27001", "ISO 42001", "CRISC",
                                "CISA", "CISM", "CISSP", "CCSP"])
        self.assertEqual([m["slug"] for m in b.live_exams()], ["aigp"])

    def test_slugs_url_safe(self):
        for m in b.MOCK_EXAMS:
            self.assertRegex(m["slug"], r"^[a-z0-9-]+$")

    def test_badge_svg(self):
        s = b.badge_svg(dict(exam("crisc"), full_name="Risk & Control"))
        self.assertTrue(s.startswith("<svg"))
        self.assertIn("Risk &amp; Control", s)
        self.assertIn("MOCK EXAMS", s)
        # our own artwork only: no certifier names, no external images
        for word in ("iapp", "isaca", "isc2", "<image", "href"):
            self.assertNotIn(word, s.lower())
        # AIGP keeps its navy and red
        a = b.badge_svg(aigp())
        self.assertIn("#0b2545", a)
        self.assertIn("#e11d2e", a)

    def test_badge_wraps_long_name(self):
        s = b.badge_svg(aigp())
        self.assertIn(">AI Governance</text>", s)
        self.assertIn(">Professional</text>", s)
        self.assertIn(">Lead Auditor</text>", b.badge_svg(exam("iso-27001-la")))

    def test_every_badge_is_distinct(self):
        for m in b.MOCK_EXAMS:
            self.assertIn(m["family"], b.BADGE_FAMILIES, m["slug"])
            self.assertIn(m["icon"], b.BADGE_ICONS, m["slug"])
        icons = [m["icon"] for m in b.MOCK_EXAMS]
        self.assertEqual(len(icons), len(set(icons)), "each exam needs its own icon")
        badges = [b.badge_svg(m) for m in b.MOCK_EXAMS]
        self.assertEqual(len(badges), len(set(badges)))

    def test_one_colour_family_per_certifying_body(self):
        fam = {m["code"]: m["family"] for m in b.MOCK_EXAMS}
        self.assertEqual({fam[c] for c in ("CIPP/E", "CIPP/US", "CIPM")}, {"privacy"})
        self.assertEqual({fam[c] for c in ("CISA", "CISM", "CRISC")}, {"isaca"})
        self.assertEqual({fam[c] for c in ("CISSP", "CCSP")}, {"isc2"})
        self.assertEqual({fam[c] for c in ("ISO 27001", "ISO 42001")}, {"iso"})
        bands = {b.BADGE_FAMILIES[f]["band"] for f in ("aigp", "privacy", "isaca", "isc2", "iso")}
        self.assertEqual(len(bands), 5)


NO_PAYMENT_WORDS = r"\bupi\b|pay by|buy on whatsapp"


class HubTests(unittest.TestCase):
    def test_hub(self):
        h = b.mock_exams_hub()
        self.assertIn('<link rel="canonical" href="https://omnyragroup.online/mock-exams/">', h)
        self.assertIn("<title>Certification Mock Exams | OMNyra Group</title>", h)
        self.assertIn('href="/mock-exams/aigp/"', h)
        self.assertNotIn("Coming soon", h)
        self.assertNotIn("is-soon", h)
        self.assertEqual(h.count('class="exam-tile is-request"'), 10)
        self.assertNotIn('aria-disabled="true"', h)
        self.assertNotIn('<span class="pill">Coming soon</span>', h)
        self.assertNotIn('href="/mock-exams/cipp-e/"', h)
        self.assertIn('"@type":"ItemList"', h)
        self.assertIn('"@type":"BreadcrumbList"', h)
        self.assertIn("From ₹500", h)
        self.assertIn("/ $6", h)
        self.assertNotRegex(h.lower(), NO_PAYMENT_WORDS)


    def test_coming_soon_tiles_request_on_whatsapp(self):
        h = b.mock_exams_hub()
        self.assertEqual(h.count(">Request now<"), 10)
        for m in b.MOCK_EXAMS:
            if m["status"] == "coming_soon":
                tile = b.exam_tile(m)
                self.assertIn(b.e(b.request_wa(m)), tile)
                self.assertIn('target="_blank" rel="noopener noreferrer"', tile)
        self.assertIn(quote("Hi OMNyra, I'd like to request the CIPP/E Mock Exams."), b.request_wa(
            next(m for m in b.MOCK_EXAMS if m["slug"] == "cipp-e")))
        # live exam keeps its normal tile
        self.assertNotIn("Request now", b.exam_tile(aigp()))


    def test_request_tiles_in_full_colour(self):
        css = open(os.path.join(ROOT, "assets/site.css"), encoding="utf-8").read()
        self.assertNotIn("grayscale", css)


class DetailTests(unittest.TestCase):
    def test_detail(self):
        p = b.mock_exam_page(aigp())
        self.assertIn('<link rel="canonical" href="https://omnyragroup.online/mock-exams/aigp/">', p)
        self.assertIn("<title>AIGP Mock Exams — Practice Tests | OMNyra Group</title>", p)
        self.assertIn(">Get Access<", p)
        for months, inr, usd in [(6, "₹1,000", 12), (2, "₹500", 6)]:
            wa = b.wa_link("Hi OMNyra, I'd like the %d-month access to the AIGP Mock Exams (%s / $%d)." % (months, inr, usd))
            self.assertIn('href="%s"' % b.e(wa), p)
            self.assertIn(b.e("%d months' access" % months), p)
            self.assertIn(b.e("≈ $%d USD" % usd), p)
        for s in ["₹1,000", "₹500", "Portal access sent to your email",
                  "Tap Get Access to chat with our team", "Complete your payment with our team",
                  "Share the email you want to use", "Get your exam portal invite",
                  "OMNyra mock exams are independent practice material and are not affiliated with or "
                  "endorsed by the IAPP. AIGP is a trademark of the IAPP.",
                  "10 mocks", "165 minutes", "70% pass mark"]:
            self.assertIn(b.e(s), p)
        self.assertNotIn("2 months of access, counted", p)
        for cur, price in [("INR", "1000"), ("USD", "12"), ("INR", "500"), ("USD", "6")]:
            self.assertIn('"priceCurrency":"%s","price":"%s"' % (cur, price), p)
        self.assertIn('"@type":"FAQPage"', p)
        self.assertNotRegex(p.lower(), NO_PAYMENT_WORDS)

    def test_six_month_plan_marked_best_value(self):
        p = b.mock_exam_page(aigp())
        p = p[p.index('<div class="plans">'):]
        six = p.index("6 months&#x27; access")
        self.assertLess(six, p.index("Best value"))
        self.assertLess(p.index("Best value"), p.index("2 months&#x27; access"))
        self.assertLess(six, p.index("2 months&#x27; access"))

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
        s = b.badge_svg(aigp())
        self.assertIn('y="176" fill="#9fd8f0" font-family="Inter,Arial,sans-serif" font-size="11"', s)

    def test_detail_price_box_shows_badge(self):
        p = b.mock_exam_page(aigp())
        box = p[p.index('class="enrol-card price-box'):]
        box = box[:box.index("</aside>")]
        self.assertIn('<div class="price-badge">' + b.badge_svg(aigp()), box)

    def test_get_access_in_hero_and_each_plan(self):
        p = b.mock_exam_page(aigp())
        self.assertEqual(p.count(">Get Access<"), 3)
        self.assertIn('<a class="btn btn-primary" href="#plans">Get Access</a>', p)
        self.assertIn('id="plans"', p)


class WiringTests(unittest.TestCase):
    def test_nav_and_footer(self):
        self.assertIn(("/mock-exams/", "Mock Exams"), b.NAV_ITEMS)
        self.assertEqual(b.NAV_ITEMS.index(("/mock-exams/", "Mock Exams")),
                         b.NAV_ITEMS.index(("/programs/", "Programs")) + 1)
        self.assertIn('href="/mock-exams/"', b.footer())


class LiveCountTests(unittest.TestCase):
    """Mock counts come from the portal's published exams, with the build value as fallback."""

    SCRIPTS = ('<script src="/Exam%20Portal/assets/config.js" defer></script>'
               '<script src="/assets/mock-counts.js" defer></script>')

    def test_prefix_defaults_to_slug(self):
        self.assertEqual(b.id_prefix(aigp()), "aigp-")
        self.assertEqual(b.id_prefix(dict(aigp(), id_prefix="aigp-mock-")), "aigp-mock-")

    def test_hub_tile_count_is_live(self):
        h = b.mock_exams_hub()
        self.assertIn('<span data-mock-prefix="aigp-" data-one="1 mock" data-many="{n} mocks">10 mocks</span>', h)
        self.assertIn(self.SCRIPTS, h)

    def test_detail_counts_are_live(self):
        p = b.mock_exam_page(aigp())
        self.assertIn('<span data-mock-prefix="aigp-" data-one="1 mock" data-many="{n} mocks">10 mocks</span>', p)
        self.assertIn('<li><span data-mock-prefix="aigp-" data-one="1 full-length AIGP mock exam in the exam portal" '
                      'data-many="{n} full-length AIGP mock exams in the exam portal">10 full-length AIGP mock exams '
                      'in the exam portal</span></li>', p)
        self.assertIn(self.SCRIPTS, p)
        self.assertIn("10 full-length mocks.", p)

    def test_no_hard_coded_count_in_copy(self):
        for m in b.live_exams():
            for item in m["includes"]:
                self.assertNotRegex(item, r"\b\d+ full-length", item)

    def test_only_mock_pages_load_the_counter(self):
        self.assertNotIn("mock-counts.js", b.footer())

    def test_built_pages_match_builder(self):
        def built(rel):
            with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
                return f.read()
        self.assertEqual(built("mock-exams/index.html"), b.mock_exams_hub())
        for m in b.live_exams():
            self.assertEqual(built("mock-exams/%s/index.html" % m["slug"]), b.mock_exam_page(m))

    def test_check_tool_reports_mismatch(self):
        import check_mock_counts as c
        rows = [{"id": "aigp-mock-%02d" % i} for i in range(1, 11)] + [{"id": "cipm-mock-01"}]
        self.assertEqual(c.mismatches(b.MOCK_EXAMS, rows), [])
        rows.append({"id": "aigp-mock-11"})
        self.assertEqual(c.mismatches(b.MOCK_EXAMS, rows), [("AIGP", 10, 11)])


if __name__ == "__main__":
    unittest.main()
