/* OMNyra mock-exam promo: "New" nav chip is pure CSS; this file runs the pop-up ad.
 * Rules: never on /mock-exams/, the exam portal or legal pages; once per session; hidden for
 * DISMISS_DAYS after "Maybe later"/close and CLICKED_DAYS after a Get Access click.
 * Trigger: whichever comes first of DELAY_MS, SCROLL_RATIO page scroll, or desktop exit intent.
 * QA: add ?promo=1 (or ?promo=A|B|C) to any page to force it open.
 * Copy rule: never name a payment method; payment is handled by the team in chat. */
(function () {
  "use strict";

  var DELAY_MS = 10000;     // 10 s on the page
  var SCROLL_RATIO = 0.25;  // or a quarter of the way down (homepage is ~10,000 px tall)
  var DISMISS_DAYS = 7;
  var CLICKED_DAYS = 30;
  var DAY = 86400000;
  var KEY = "omnyra-promo-";
  var WA = "https://wa.me/919063370816?text=";
  var DETAIL = "/mock-exams/aigp/";

  // Mock count: live from the Exam Portal (published exams whose id starts with PREFIX), via
  // /assets/mock-counts.js. FALLBACK_MOCKS shows if the portal can't be reached; keep it equal to
  // "mocks" in tools/build_site_pages.py (tests/test_promo.py checks this).
  var PREFIX = "aigp-";
  var FALLBACK_MOCKS = 10;
  var CONFIG_JS = "/Exam%20Portal/assets/config.js";
  var COUNTS_JS = "/assets/mock-counts.js";
  function count(noun) { return { noun: noun }; } // singular noun; "s" is added for more than one

  // Three hooks, rotated per visitor. The variant letter travels in the WhatsApp message so the
  // team can see which hook brought each enquiry. Copy is text plus count() parts.
  var VARIANTS = {
    A: { headline: ["Don't book your AIGP exam yet."],
         sub: ["First find your weak domains with ", count("timed mock exam"), " and an explanation for every answer."] },
    B: { headline: [count("full AIGP mock exam"), ". From ₹500."],
         sub: ["100 questions each, a 165-minute timer and your score by domain, just like exam day."] },
    C: { headline: ["Sitting the AIGP exam soon?"],
         sub: ["Practise on ", count("full-length mock exam"), " built to the real exam pattern, with every answer explained."] }
  };

  var path = location.pathname;
  if (/^\/(mock-exams|privacy|terms|cookies)(\/|$)/.test(path) || /Exam(%20| )Portal/i.test(path)) return;

  var params = new URLSearchParams(location.search);
  var forced = params.get("promo");

  function store(kind) {
    try { return kind === "s" ? window.sessionStorage : window.localStorage; } catch (e) { return null; }
  }
  function get(kind, k) { var s = store(kind); return s ? s.getItem(KEY + k) : null; }
  function set(kind, k, v) { var s = store(kind); if (s) { try { s.setItem(KEY + k, v); } catch (e) {} } }
  function within(k, days) { var t = +get("l", k); return t && Date.now() - t < days * DAY; }

  if (!forced && (get("s", "shown") || within("dismissed", DISMISS_DAYS) || within("clicked", CLICKED_DAYS))) return;

  var letter = /^[ABC]$/.test(forced || "") ? forced : get("l", "variant");
  if (!VARIANTS[letter]) {
    letter = "ABC".charAt(Math.floor(Math.random() * 3));
    set("l", "variant", letter);
  }
  var v = VARIANTS[letter];

  function track(action) {
    var detail = { event: "mock_exam_promo", promo_action: action, promo_variant: letter };
    if (window.dataLayer && window.dataLayer.push) window.dataLayer.push(detail);
    if (typeof window.gtag === "function") window.gtag("event", "mock_exam_promo_" + action, { variant: letter });
  }

  var BADGE =
    '<svg viewBox="0 0 200 220" aria-hidden="true" focusable="false">' +
    '<polygon points="100,6 190,56 190,164 100,214 10,164 10,56" fill="#ffffff"/>' +
    '<polygon points="100,16 181,61 181,159 100,204 19,159 19,61" fill="#0b2545"/>' +
    '<rect x="6" y="104" width="188" height="50" fill="#e11d2e"/>' +
    '<text x="100" y="66" fill="#fff" font-family="Inter,Arial,sans-serif" font-size="15" font-weight="600" text-anchor="middle">AI Governance</text>' +
    '<text x="100" y="86" fill="#fff" font-family="Inter,Arial,sans-serif" font-size="15" font-weight="600" text-anchor="middle">Professional</text>' +
    '<text x="100" y="142" fill="#fff" font-family="Inter,Arial,sans-serif" font-size="40" font-weight="800" text-anchor="middle">AIGP</text>' +
    '<text x="100" y="176" fill="#9fd8f0" font-family="Inter,Arial,sans-serif" font-size="11" font-weight="600" text-anchor="middle" letter-spacing="0.5">MOCK EXAMS</text>' +
    "</svg>";

  var waText = "Hi OMNyra, I'd like access to the AIGP Mock Exams (6 months ₹1,000 / $12 or 2 months ₹500 / $6). [ad " + letter + "]";

  // A count part becomes a <span> that mock-counts.js updates; text parts stay plain text.
  function countSpan(noun) {
    var s = document.createElement("span");
    var many = "{n} " + noun + "s";
    s.setAttribute("data-mock-prefix", PREFIX);
    s.setAttribute("data-one", "1 " + noun);
    s.setAttribute("data-many", many);
    s.textContent = FALLBACK_MOCKS === 1 ? "1 " + noun : many.replace("{n}", String(FALLBACK_MOCKS));
    return s;
  }
  function fill(el, parts) {
    parts.forEach(function (p) {
      el.appendChild(typeof p === "string" ? document.createTextNode(p) : countSpan(p.noun));
    });
  }

  // Loads the portal's public config and the counter once, only on pages where the pop-up may show.
  function loadScript(src) {
    return new Promise(function (done) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = s.onerror = function () { done(); };
      document.head.appendChild(s);
    });
  }
  var countsReady = null;
  function counts() {
    if (!countsReady) {
      if (typeof Promise === "undefined") return { then: function () {} };
      countsReady = (window.OMNYRA_CONFIG ? Promise.resolve() : loadScript(CONFIG_JS))
        .then(function () { return window.OmnyraMockCounts ? null : loadScript(COUNTS_JS); })
        .then(function () { return window.OmnyraMockCounts || null; });
    }
    return countsReady;
  }

  var root, dialog, lastFocus, opened = false;

  function build() {
    root = document.createElement("div");
    root.className = "promo-overlay";
    root.setAttribute("data-variant", letter);
    root.innerHTML =
      '<div class="promo-dialog" role="dialog" aria-modal="true" aria-labelledby="promo-h" aria-describedby="promo-sub">' +
        '<button type="button" class="promo-close" aria-label="Close">&times;</button>' +
        '<div class="promo-art">' + BADGE + "</div>" +
        '<div class="promo-body">' +
          '<p class="promo-kicker"><span>New</span> AIGP mock exams</p>' +
          '<h2 id="promo-h"></h2>' +
          '<p id="promo-sub" class="promo-sub"></p>' +
          '<ul class="promo-points"><li>100 questions · 165-minute timer</li><li>Score by domain</li><li>Every answer explained</li></ul>' +
          '<p class="promo-price"><strong>₹500</strong> <span>2 months · or ₹1,000 for 6 months</span></p>' +
          '<div class="promo-actions">' +
            '<a class="promo-cta" target="_blank" rel="noopener noreferrer">Get Access</a>' +
            '<a class="promo-more" href="' + DETAIL + '">See what\'s included</a>' +
          "</div>" +
          '<button type="button" class="promo-later">Maybe later</button>' +
        "</div>" +
      "</div>";
    fill(root.querySelector("#promo-h"), v.headline);
    fill(root.querySelector("#promo-sub"), v.sub);
    counts().then(function (MC) { if (MC && MC.apply) MC.apply(window, root); });
    root.querySelector(".promo-cta").href = WA + encodeURIComponent(waText);
    dialog = root.querySelector(".promo-dialog");

    root.addEventListener("click", function (ev) { if (ev.target === root) close("backdrop"); });
    root.querySelector(".promo-close").addEventListener("click", function () { close("close"); });
    root.querySelector(".promo-later").addEventListener("click", function () { close("later"); });
    root.querySelector(".promo-cta").addEventListener("click", function () {
      set("l", "clicked", String(Date.now())); track("get_access"); close("get_access", true);
    });
    root.querySelector(".promo-more").addEventListener("click", function () {
      set("l", "dismissed", String(Date.now())); track("details");
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(root);
  }

  function focusables() {
    return Array.prototype.slice.call(dialog.querySelectorAll("a[href], button"));
  }

  function onKey(ev) {
    if (!opened) return;
    if (ev.key === "Escape") { close("escape"); return; }
    if (ev.key !== "Tab") return;
    var f = focusables(), first = f[0], last = f[f.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  function open(trigger) {
    if (opened) return;
    opened = true;
    detach();
    set("s", "shown", "1");
    if (!root) build();
    lastFocus = document.activeElement;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.classList.toggle("promo-still", !!reduce);
    root.classList.add("is-open");
    document.documentElement.classList.add("promo-lock");
    setTimeout(function () { root.querySelector(".promo-cta").focus(); }, reduce ? 0 : 60);
    track("view_" + trigger);
  }

  function close(how, keepTime) {
    if (!opened) return;
    opened = false;
    if (!keepTime) set("l", "dismissed", String(Date.now()));
    root.classList.remove("is-open");
    document.documentElement.classList.remove("promo-lock");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    track("dismiss_" + how);
  }

  // Milliseconds since the page started opening. This script is deferred, so on
  // the homepage it runs ~4 s in; counting from here keeps the delay at DELAY_MS
  // from when the visitor arrived, not from when the page finished parsing.
  function sinceOpen() {
    return window.performance && performance.now ? performance.now() : 0;
  }

  var timer;
  function onScroll() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    if (max > 0 && window.scrollY / max >= SCROLL_RATIO) open("scroll");
  }
  function onExit(ev) {
    if (!ev.relatedTarget && ev.clientY <= 0) open("exit");
  }
  function detach() {
    clearTimeout(timer);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("mouseout", onExit);
  }

  function arm() {
    counts(); // start reading the live count now, so it is ready when the pop-up opens
    if (forced) { open("forced"); return; }
    timer = setTimeout(function () { open("timer"); }, Math.max(0, DELAY_MS - sinceOpen()));
    window.addEventListener("scroll", onScroll, { passive: true });
    if (window.matchMedia && window.matchMedia("(pointer: fine)").matches) document.addEventListener("mouseout", onExit);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", arm);
  else arm();
})();
