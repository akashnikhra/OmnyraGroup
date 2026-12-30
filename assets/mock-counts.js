/* Live mock counts, for any exam family (AIGP, CIPP/E, ...).
 * Each count is a <span data-mock-prefix="aigp-" data-one="1 mock" data-many="{n} mocks">: the
 * number of published Exam Portal exams whose id starts with that prefix. The built number stays
 * if the Exam Portal cannot be reached. Counts only published exams: the portal's own read rule
 * already hides drafts and archived exams from the public.
 * Needs window.OMNYRA_CONFIG (Exam Portal/assets/config.js) with the public URL and anon key.
 * On load it fills the whole page (the /mock-exams/ pages). Content added later, such as the
 * promo pop-up, calls window.OmnyraMockCounts.apply(window, element); the portal is read once
 * per page however many times apply runs. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.OmnyraMockCounts = api; api.run(root); }
})(typeof window !== "undefined" ? window : this, function () {
  function countFor(rows, prefix) {
    var n = 0;
    (rows || []).forEach(function (r) {
      var id = String((r && r.id) || "");
      var published = !r || r.status === undefined || r.status === "published";
      if (published && prefix && id.indexOf(prefix) === 0) n += 1;
    });
    return n;
  }

  function label(n, one, many) {
    if (!(n > 0)) return null;
    return n === 1 ? one : String(many).replace("{n}", String(n));
  }

  // One read of the published exams per page; resolves to the rows, or null on any failure.
  var KEY = "__omnyraMockRows";
  function load(win) {
    if (win[KEY]) return win[KEY];
    var cfg = win.OMNYRA_CONFIG || {};
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !win.fetch) return Promise.resolve(null);
    var url = String(cfg.SUPABASE_URL).replace(/\/+$/, "") + "/rest/v1/exams?select=id,status&status=eq.published";
    win[KEY] = win.fetch(url, { headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: "Bearer " + cfg.SUPABASE_ANON_KEY } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) { return Array.isArray(rows) ? rows : null; })
      .catch(function () { return null; });
    return win[KEY];
  }

  // Fill every count inside scope (the page, or one element such as the pop-up).
  function apply(win, scope) {
    var els = scope && scope.querySelectorAll ? scope.querySelectorAll("[data-mock-prefix]") : [];
    if (!els.length) return Promise.resolve();
    return load(win).then(function (rows) {
      if (!rows) return; // keep the built number
      Array.prototype.forEach.call(els, function (el) {
        var text = label(countFor(rows, el.getAttribute("data-mock-prefix")),
                         el.getAttribute("data-one"), el.getAttribute("data-many"));
        if (text) el.textContent = text;
      });
    });
  }

  function run(win) { return apply(win, win.document); }

  return { countFor: countFor, label: label, load: load, apply: apply, run: run };
});
