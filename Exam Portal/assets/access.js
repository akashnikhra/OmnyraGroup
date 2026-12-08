/* OMNyra Exam Portal — access-duration helpers (pure, no DOM, no network).
 * Shared by admin/access.html, student pages and tools/access.test.mjs.
 * An invite's access_expires_at: ISO string = ends then; null = no limit.
 * Plans sold on the website: 2 or 6 months. */
(function (root) {
  "use strict";

  var MONTHS = [2, 6];

  function err(code) { var e = new Error(code); e.code = code; return e; }

  /* Calendar months in the browser's local time (the admin's calendar, IST in
   * practice), clamped to the last day of the target month (31 Aug + 6 = 28/29 Feb).
   * Local, not UTC: 1 Mar 03:00 IST is 28 Feb in UTC and must still end on 1 May. */
  function addMonths(date, n) {
    var d = new Date(date.getTime());
    var day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    var last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return d;
  }

  /* "2"/"6" -> number, "none" -> null (no limit), blank -> undefined (reuse existing). */
  function parseMonths(v) {
    var s = String(v == null ? "" : v).trim().toLowerCase();
    if (!s) return undefined;
    if (s === "none") return null;
    var n = Number(s);
    if (MONTHS.indexOf(n) === -1) throw err("BAD_MONTHS");
    return n;
  }

  /* End date already given to this email: latest end among its non-revoked
   * invites; null if any of them has no limit; undefined if it has none or
   * that end has already passed (a renewal needs a fresh duration). */
  function existingEnd(invites, email, now) {
    var key = String(email || "").trim().toLowerCase();
    var mine = (invites || []).filter(function (r) {
      return String(r.email || "").toLowerCase() === key && r.status !== "revoked";
    });
    if (!mine.length) return undefined;
    var best = undefined;
    for (var i = 0; i < mine.length; i++) {
      var v = mine[i].access_expires_at;
      if (v == null) return null;
      if (best === undefined || new Date(v) > new Date(best)) best = v;
    }
    if (new Date(best).getTime() <= (now || new Date()).getTime()) return undefined;
    return best;
  }

  /* months: 2|6 -> new end from now; null -> no limit; undefined -> existing. */
  function resolveExpiry(months, existing, now) {
    if (months === null) return null;
    if (months === undefined) {
      if (existing === undefined) throw err("MONTHS_REQUIRED");
      return existing;
    }
    return addMonths(now || new Date(), months).toISOString();
  }

  /* Extend from the later of now and the current end (an expired student
   * gets n months from today, not from the past date). */
  function extendEnd(currentIso, n, now) {
    var base = now || new Date();
    if (currentIso && new Date(currentIso) > base) base = new Date(currentIso);
    return addMonths(base, n).toISOString();
  }

  function fmtDate(iso) {
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  function accessLabel(iso, now) {
    if (!iso) return { text: "No limit", expired: false };
    var expired = new Date(iso).getTime() <= (now || new Date()).getTime();
    return { text: fmtDate(iso), expired: expired };
  }

  var api = { MONTHS: MONTHS, addMonths: addMonths, parseMonths: parseMonths, existingEnd: existingEnd,
              resolveExpiry: resolveExpiry, extendEnd: extendEnd, accessLabel: accessLabel, fmtDate: fmtDate };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OmnyraAccess = api;
})(typeof window !== "undefined" ? window : this);
