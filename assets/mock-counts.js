/* Live mock counts for /mock-exams/ pages.
 * Each count on the page is a <span data-mock-prefix="aigp-" data-one="1 mock" data-many="{n} mocks">.
 * The built number stays if the Exam Portal cannot be reached. Counts only published exams: the
 * portal's own read rule already hides drafts and archived exams from the public.
 * Needs window.OMNYRA_CONFIG (Exam Portal/assets/config.js) with the public URL and anon key. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else api.run(root);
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

  function run(win) {
    var doc = win.document;
    var els = doc.querySelectorAll("[data-mock-prefix]");
    var cfg = win.OMNYRA_CONFIG || {};
    if (!els.length || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !win.fetch) return;
    var url = String(cfg.SUPABASE_URL).replace(/\/+$/, "") + "/rest/v1/exams?select=id,status&status=eq.published";
    win.fetch(url, { headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: "Bearer " + cfg.SUPABASE_ANON_KEY } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!Array.isArray(rows)) return;
        Array.prototype.forEach.call(els, function (el) {
          var text = label(countFor(rows, el.getAttribute("data-mock-prefix")),
                           el.getAttribute("data-one"), el.getAttribute("data-many"));
          if (text) el.textContent = text;
        });
      })
      .catch(function () { /* keep the built number */ });
  }

  return { countFor: countFor, label: label, run: run };
});
