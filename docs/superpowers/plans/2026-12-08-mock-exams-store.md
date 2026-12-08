# Certification Mock Exams Store Pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a generated `/mock-exams/` hub of badge tiles and a `/mock-exams/aigp/` detail page that sells AIGP mock-exam access (₹1,000 / $12) through a WhatsApp "Get Access" button.

**Architecture:** Everything lives in the existing generator `tools/build_site_pages.py`: a `MOCK_EXAMS` config list, a `badge_svg()` helper, `mock_exams_hub()` and `mock_exam_page(m)` page builders reusing `head()`, `nav()`, `footer()`, `crumbs_html()`, `breadcrumb()`, `wa_link()`, `e()`. Styles go in `assets/site.css`. Homepage nav/footer, `sitemap.xml`, `llms.txt` and `AGENTS.md` are hand-edited.

**Tech Stack:** Python 3 stdlib (generator + `unittest`), static HTML/CSS, GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-08-mock-exams-store-design.md`

## Global Constraints

- Generated HTML is never hand-edited; change the generator, run `python tools/build_site_pages.py`, commit the output.
- No generated page may contain the strings `UPI`, `Pay by`, or `Buy on WhatsApp` (case-insensitive).
- CTA label is exactly `Get Access`; it links to `wa_link("Hi OMNyra, I'd like access to the AIGP Mock Exams (₹1,000 / $12).")`.
- Prices: `₹1,000` and `≈ $12 USD` (fixed, no live conversion). Schema Offers: `INR` `1000`, `USD` `12`.
- Price box note: `2 months' access · Portal access sent to your email`.
- AIGP facts: 8 mocks · 100 questions each · 165 minutes · 70% pass mark.
- Access steps, verbatim: `Tap Get Access to chat with our team` / `Complete your payment with our team` / `Share the email you want to use` / `Get your exam portal invite`.
- Disclaimer, verbatim: `OMNyra mock exams are independent practice material and are not affiliated with or endorsed by the IAPP. AIGP is a trademark of the IAPP.`
- No IAPP badge, logo or book imagery. Badge colours fixed: navy `#0b2545`, red `#e11d2e`, white outline.
- Canonical URLs on `https://omnyragroup.online`. Dark/light theme via existing `omnyra-theme` tokens.
- Coming-soon placeholders: CIPP/E, ISO 27001 Lead Auditor, CRISC.

## Review Focus

1. Coming-soon entry: must render a greyed, non-link tile with a `Coming soon` pill and must get no detail page or sitemap URL.
2. Codes with `/` or `&` (e.g. `CIPP/E`, `Risk & Control`): escaped in HTML and SVG text; slugs are URL-safe (`cipp-e`).
3. `₹` and `'` in the WhatsApp prefill: URL-encoded correctly so the chat opens with the full message.
4. Narrow phones (360px): tile grid collapses to 1–2 columns, price box no longer sticky, nothing overflows horizontally.
5. Light theme: tile card, text and price box stay readable; the badge art keeps its fixed colours.

---

### Task 1: Mock exam config and badge helper

**Files:**
- Modify: `tools/build_site_pages.py` (add after `PROGRAMS`)
- Test: `tests/test_mock_exams.py` (create; also create empty `tests/__init__.py`)

**Interfaces:**
- Produces: `MOCK_EXAMS: list[dict]` with keys `slug, code, full_name, status ("live"|"coming_soon"), mocks, questions, minutes, pass_percent, price_inr, price_usd, desc, includes: list[str], faqs: list[tuple[str,str]]` (numeric/list keys may be absent on coming-soon entries); `live_exams() -> list[dict]`; `badge_svg(code: str, full_name: str) -> str`.

- [ ] **Step 1: Write failing tests** (import the generator via `sys.path.insert(0, <repo>/tools)`; `import build_site_pages as b`)

```python
def test_aigp_entry(self):
    a = next(m for m in b.MOCK_EXAMS if m["slug"] == "aigp")
    self.assertEqual((a["status"], a["mocks"], a["questions"], a["minutes"], a["pass_percent"]), ("live", 8, 100, 165, 70))
    self.assertEqual((a["price_inr"], a["price_usd"]), (1000, 12))
def test_placeholders_coming_soon(self):
    soon = [m["code"] for m in b.MOCK_EXAMS if m["status"] == "coming_soon"]
    self.assertEqual(soon, ["CIPP/E", "ISO 27001", "CRISC"])
    self.assertEqual([m["slug"] for m in b.live_exams()], ["aigp"])
def test_slugs_url_safe(self):
    for m in b.MOCK_EXAMS: self.assertRegex(m["slug"], r"^[a-z0-9-]+$")
def test_badge_svg(self):
    s = b.badge_svg("CIPP/E", "Risk & Control")
    self.assertTrue(s.startswith("<svg")); self.assertIn("#0b2545", s); self.assertIn("#e11d2e", s)
    self.assertIn("Risk &amp; Control", s); self.assertIn("MOCK EXAMS", s); self.assertNotIn("iapp", s.lower())
```

- [ ] **Step 2: Run, expect FAIL** — `python -m unittest tests.test_mock_exams -v` → AttributeError `MOCK_EXAMS`.
- [ ] **Step 3: Implement** `MOCK_EXAMS`, `live_exams()`, `badge_svg()`. AIGP `includes` must contain a "new AIGP mocks added during your 2 months are included" line and retakes; `faqs` must cover access length (2 months from the invite), how soon access arrives, paying from outside India (answer: "Yes — our team will share payment options in the chat."; no method names), and what's in a mock. Badge = the hexagon/red-band SVG from `.superpowers/brainstorm/2081-1796719896/content/tiles-v2.html`, inline (no `<use>`), `role="img"` + `aria-label="<code> mock exams"`, `code` font-size shrunk for codes longer than 5 chars.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `git add tools/build_site_pages.py tests/` · `git commit -m "feat(mock-exams): exam config and badge svg helper"`

### Task 2: Hub page `/mock-exams/`

**Files:**
- Modify: `tools/build_site_pages.py` (add `mock_exams_hub()` near `hub_page()`)
- Test: `tests/test_mock_exams.py`

**Interfaces:**
- Consumes: `MOCK_EXAMS`, `live_exams()`, `badge_svg()`.
- Produces: `mock_exams_hub() -> str` (full HTML document).

- [ ] **Step 1: Failing tests**

```python
def test_hub(self):
    h = b.mock_exams_hub()
    self.assertIn('<link rel="canonical" href="https://omnyragroup.online/mock-exams/">', h)
    self.assertIn("<title>Certification Mock Exams | OMNyra Group</title>", h)
    self.assertIn('href="/mock-exams/aigp/"', h)
    self.assertEqual(h.count("Coming soon"), 3)
    self.assertNotIn('href="/mock-exams/cipp-e/"', h)
    self.assertIn('"@type":"ItemList"', h); self.assertIn('"@type":"BreadcrumbList"', h)
    self.assertIn("₹1,000", h)
    self.assertNotRegex(h.lower(), r"upi|pay by|buy on whatsapp")
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `mock_exams_hub()`** mirroring `hub_page()`: crumbs Home › Mock Exams; H1 "Certification Mock Exams"; intro "Exam-pattern practice tests with every answer explained."; `.exam-tiles` grid. Live tile = `<a class="exam-tile reveal" href="/mock-exams/<slug>/">` with badge, name "<code> Mock Exams", meta "8 mocks · 100 questions · 165 min", price `₹1,000 <span>/ $12</span>`, "View details →". Coming-soon tile = `<div class="exam-tile is-soon" aria-disabled="true">` with badge, name, `<span class="pill">Coming soon</span>`. ItemList lists live exams only. `nav("/mock-exams/")`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(mock-exams): hub page with badge tiles`

### Task 3: Detail page `/mock-exams/<slug>/`

**Files:**
- Modify: `tools/build_site_pages.py` (add `mock_exam_page(m)`)
- Test: `tests/test_mock_exams.py`

**Interfaces:**
- Consumes: `MOCK_EXAMS`, `wa_link()`, `breadcrumb()`, `e()`.
- Produces: `mock_exam_page(m: dict) -> str`.

- [ ] **Step 1: Failing tests** (`p = b.mock_exam_page(aigp)`; compare visible copy through `b.e(...)` so apostrophe escaping matches)

```python
def test_detail(self):
    self.assertIn('<link rel="canonical" href="https://omnyragroup.online/mock-exams/aigp/">', p)
    self.assertIn("<title>AIGP Mock Exams — Practice Tests | OMNyra Group</title>", p)
    self.assertIn(">Get Access<", p)
    self.assertIn(b.e(b.wa_link("Hi OMNyra, I'd like access to the AIGP Mock Exams (₹1,000 / $12).")), p)
    for s in ["₹1,000", "≈ $12 USD", "2 months' access · Portal access sent to your email",
              "Tap Get Access to chat with our team", "Complete your payment with our team",
              "Share the email you want to use", "Get your exam portal invite",
              "not affiliated with or endorsed by the IAPP", "8 mocks", "165 minutes", "70% pass mark"]:
        self.assertIn(b.e(s), p)
    self.assertIn('"priceCurrency":"INR","price":"1000"', p); self.assertIn('"priceCurrency":"USD","price":"12"', p)
    self.assertIn('"@type":"FAQPage"', p)
    self.assertNotRegex(p.lower(), r"upi|pay by|buy on whatsapp")
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `mock_exam_page(m)`**: crumbs Home › Mock Exams › <code>; two-column `.exam-detail` grid (main + `<aside class="price-box">`). Main: H1 "<code> Mock Exams", `desc`, fact chips, "What you get" list (`includes`), "How to get access" 4-step ordered list, FAQ using the site's existing `<div class="faq"><details>` markup, `<p class="disclaimer">`. Aside: "All <code> mock exams", `₹1,000`, `≈ $12 USD`, `<a class="btn btn-primary" href="{e(wa)}" target="_blank" rel="noopener noreferrer">Get Access</a>`, note. Schema: Product (name, description, brand OMNyra Group, `offers` = two `Offer`s with key order `priceCurrency`, `price` (string), then `availability` InStock, `url`), FAQPage, BreadcrumbList.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(mock-exams): AIGP detail page with Get Access and schema`

### Task 4: Wire up, style, site links, verify

**Files:**
- Modify: `tools/build_site_pages.py` (`NAV_ITEMS`, `footer()`, `main()`)
- Modify: `assets/site.css` (append mock-exams section)
- Modify: `index.html` (homepage nav links, mobile panel, footer list)
- Modify: `sitemap.xml`, `llms.txt`, `AGENTS.md`
- Create (generated): `mock-exams/index.html`, `mock-exams/aigp/index.html`; regenerated: all existing generated pages (nav change)
- Test: `tests/test_mock_exams.py`

**Interfaces:**
- Consumes: `mock_exams_hub()`, `mock_exam_page()`, `live_exams()`.

- [ ] **Step 1: Failing test**

```python
def test_nav_and_footer(self):
    self.assertIn(("/mock-exams/", "Mock Exams"), b.NAV_ITEMS)
    self.assertEqual(b.NAV_ITEMS.index(("/mock-exams/", "Mock Exams")), b.NAV_ITEMS.index(("/programs/", "Programs")) + 1)
    self.assertIn('href="/mock-exams/"', b.footer())
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement**: insert `("/mock-exams/", "Mock Exams")` right after Programs in `NAV_ITEMS`; add a "Mock exams" link in `footer()` near "Student exam portal"; in `main()` write `mock-exams/index.html` and `mock-exams/<slug>/index.html` for each `live_exams()` entry. Append CSS using existing tokens (`--surface`, `--accent`, `--accent-line`, `--text-strong`): `.exam-tiles` grid `repeat(4,1fr)` → 2 cols ≤900px → 1 col ≤520px; `.exam-tile` hover lift + accent border, disabled under `prefers-reduced-motion`; `.is-soon` = grayscale svg, `opacity:.6`, no hover; `.exam-detail` grid `1.5fr 1fr` → single column ≤900px; `.price-box` `position:sticky; top:96px`, static ≤900px; `.pill`, `.disclaimer` (small, muted).
- [ ] **Step 4: Run tests + generate** — `python -m unittest tests.test_mock_exams -v` → all PASS; `python tools/build_site_pages.py` → prints `wrote mock-exams/index.html` and `wrote mock-exams/aigp/index.html`.
- [ ] **Step 5: Hand edits**: `index.html` add `<a href="/mock-exams/">Mock Exams</a>` after the Programs link in desktop nav and mobile panel, and a "Mock exams" item in the footer Programs list; `sitemap.xml` add `/mock-exams/` and `/mock-exams/aigp/` (priority 0.8, lastmod `2026-12-08`); `llms.txt` add a "Mock exams" line (AIGP, 8 mocks, ₹1,000 / $12, 2 months' access, link); `AGENTS.md` add `mock-exams/` to Repository Layout (generated by `build_site_pages.py` from `MOCK_EXAMS`).
- [ ] **Step 6: Verify in browser** — `python -m http.server 8123` from repo root; open `/mock-exams/` and `/mock-exams/aigp/` at desktop, 768px and 360px, dark and light. Expect: 4 tiles, only AIGP clickable, no horizontal scroll, price box readable, Get Access opens `wa.me/919063370816` with the full prefilled message (₹ intact). `grep -ril "upi" mock-exams/` → no output.
- [ ] **Step 7: Commit** — `git add tools assets index.html sitemap.xml llms.txt AGENTS.md mock-exams programs resources privacy terms cookies tests` · `git commit -m "feat(mock-exams): publish hub and AIGP pages, add nav, sitemap, llms.txt"`

### Launch note (not code)
Mocks 5–8 are `draft` in `Exam Portal/questions/manifest.json`. The page advertises 8; the team publishes them before going live.
