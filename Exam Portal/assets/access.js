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

  /* ---------- multi-exam grants, per-student view, top-ups ---------- */
  var EMAIL_RE = /^[^@\s<>"'(),;:]+@[^@\s<>"'(),;:]+\.[a-z]{2,}$/i;
  function isEmail(t) { return EMAIL_RE.test(String(t || "").trim()); }
  var AIGP_FAMILY = "aigp-practice";
  var lc = function (s) { return String(s || "").trim().toLowerCase(); };
  var isPublished = function (e) { return String((e && e.status) || "").toLowerCase() === "published"; };
  var later = function (a, b) { return new Date(a) > new Date(b) ? a : b; };

  /* "aigp-practice-3" -> "aigp-practice"; ids without a trailing number are their own family. */
  function examFamily(examId) { return String(examId || "").replace(/-\d+$/, ""); }

  function codesByCode(codes) {
    var m = {};
    (codes || []).forEach(function (c) { m[c.code] = c; });
    return m;
  }

  function codeLive(c, now) {
    return !!c && c.active !== false && (!c.expires_at || new Date(c.expires_at) > (now || new Date()));
  }

  /* Not revoked, code active and unexpired, access open-ended or still running. */
  function isLiveInvite(inv, byCode, now) {
    var t = now || new Date();
    return !!inv && inv.status !== "revoked" && codeLive(byCode[inv.exam_code], t) &&
      (!inv.access_expires_at || new Date(inv.access_expires_at) > t);
  }

  /* Newest live code for the exam; {blocked} when it only has paused/expired codes; null when none. */
  function pickCodeForExam(codes, examId, now) {
    var mine = (codes || []).filter(function (c) { return c.exam_id === examId; });
    if (!mine.length) return null;
    var live = mine.filter(function (c) { return codeLive(c, now); })
      .sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    return live.length ? { code: live[0].code } : { blocked: true };
  }

  /* Code named after the exam id, valid for exam_codes (^[A-Z0-9][A-Z0-9-]{3,31}$), unique in taken. */
  function autoCodeName(examId, taken) {
    var base = String(examId || "").toUpperCase().replace(/[^A-Z0-9-]/g, "-").replace(/^-+/, "");
    if (base.length < 4) base = (base + "-EXAM").replace(/^-+/, "");
    base = base.slice(0, 32);
    var used = {};
    (taken || []).forEach(function (c) { used[String(c).toUpperCase()] = true; });
    if (!used[base]) return base;
    for (var n = 2; ; n++) {
      var suffix = "-" + n;
      var cand = base.slice(0, 32 - suffix.length) + suffix;
      if (!used[cand]) return cand;
    }
  }

  /* Pasted list (commas, semicolons, spaces, new lines) -> unique lowercase emails + rejects. */
  function parseEmails(text) {
    var emails = [], invalid = [], seen = {};
    // "Jo Smith" <jo@x.com> and Jo Smith <jo@x.com> (copied from a mail client) → jo@x.com
    var unwrapped = String(text || "").replace(/[^,;\n<>]*<\s*([^<>\s]+)\s*>/g, " $1 ");
    unwrapped.split(/[\s,;]+/).forEach(function (raw) {
      var t = raw.trim();
      if (!t) return;
      if (!EMAIL_RE.test(t)) { invalid.push(t); return; }
      var e = t.toLowerCase();
      if (!seen[e]) { seen[e] = true; emails.push(e); }
    });
    return { emails: emails, invalid: invalid };
  }

  /* One Excel cell: codes and/or exam ids split by ; | , plus AIGP-ALL (every published AIGP mock). */
  function parseExamCell(cell, ctx) {
    var codes = (ctx && ctx.codes) || [], exams = (ctx && ctx.exams) || [];
    var examIds = [], unknown = [], unpublished = [];
    var add = function (id, token) {
      var ex = exams.filter(function (x) { return x.id === id; })[0];
      if (ex && !isPublished(ex)) { unpublished.push(token); return; }
      if (examIds.indexOf(id) === -1) examIds.push(id);
    };
    String(cell || "").split(/[;|,]/).forEach(function (raw) {
      var t = raw.trim();
      if (!t) return;
      var up = t.toUpperCase();
      if (up === "AIGP-ALL") {
        exams.filter(function (e) { return isPublished(e) && examFamily(e.id) === AIGP_FAMILY; })
          .forEach(function (e) { add(e.id); });
        return;
      }
      var c = codes.filter(function (x) { return x.code === up; })[0];
      if (c) { add(c.exam_id, t); return; }
      var ex = exams.filter(function (x) { return lc(x.id) === lc(t); })[0];
      if (ex) { add(ex.id, t); return; }
      unknown.push(t);
    });
    return { examIds: examIds, unknown: unknown, unpublished: unpublished };
  }

  /* Rows to write for emails x examIds. mode: 2|6 (months from now), null (no limit),
   * "keep" (each student's current live end; students without one are errors). */
  function planGrant(o) {
    var now = o.now || new Date();
    var rows = [], errors = [], warnings = [];
    // Access only through a paused or expired code is not current access.
    var live = o.codes ? liveCodeInvites(o.known, o.codes, now) : (o.known || []);
    (o.emails || []).forEach(function (email) {
      var existing = existingEnd(live, email, now);
      var mine = (o.known || []).filter(function (r) { return lc(r.email) === lc(email); });
      // A grant never undoes a revoke: revoked exams are skipped (use Reinstate instead).
      var revoked = {};
      mine.forEach(function (r) { if (r.status === "revoked") revoked[r.exam_id] = true; });
      mine.forEach(function (r) { if (r.status !== "revoked") delete revoked[r.exam_id]; });
      var ids = (o.examIds || []).filter(function (id) { return !revoked[id]; });
      var nRevoked = (o.examIds || []).length - ids.length;
      var parts = [];
      var end;
      if (o.mode === "keep") {
        if (existing === undefined) { errors.push({ email: email, msg: "needs a duration (no current access)" }); return; }
        end = existing;
      } else {
        end = resolveExpiry(o.mode, existing, now);
        // An explicit duration applies to new grants only: exams the student still holds
        // (not revoked, not ended) keep their own end — use Extend to change those.
        var held = {};
        live.forEach(function (r) {
          if (lc(r.email) !== lc(email) || r.status === "revoked") return;
          if (r.access_expires_at == null || new Date(r.access_expires_at).getTime() > now.getTime()) held[r.exam_id] = true;
        });
        var before = ids.length;
        ids = ids.filter(function (id) { return !held[id]; });
        var kept = before - ids.length;
        if (existing !== undefined && existing !== end) {
          parts.push("new exams end " + (end ? fmtDate(end) : "No limit") +
            "; current exams end " + (existing ? fmtDate(existing) : "No limit"));
        }
        if (kept) parts.push(kept + (kept === 1 ? " exam already held is" : " exams already held are") + " left as is");
      }
      if (nRevoked) parts.push(nRevoked + (nRevoked === 1 ? " revoked exam" : " revoked exams") + " skipped — use Reinstate on the Students list");
      if (parts.length) warnings.push({ email: email, msg: parts.join("; ") });
      ids.forEach(function (id) { rows.push({ email: email, exam_id: id, access_expires_at: end }); });
    });
    return { rows: rows, errors: errors, warnings: warnings };
  }

  /* Invites whose code is active and unexpired (revoked ones kept: callers check status). */
  function liveCodeInvites(invites, codes, now) {
    var byCode = codesByCode(codes);
    return (invites || []).filter(function (r) { return codeLive(byCode[r.exam_code], now); });
  }

  /* Drop rows for exams the student holds only as revoked: a grant never undoes a revoke. */
  function skipRevoked(rows, invites) {
    var st = {};
    (invites || []).forEach(function (r) {
      var k = lc(r.email) + "|" + r.exam_id;
      if (r.status !== "revoked") st[k] = "live"; else if (!st[k]) st[k] = "revoked";
    });
    var out = (rows || []).filter(function (r) { return st[lc(r.email) + "|" + r.exam_id] !== "revoked"; });
    return { rows: out, skipped: (rows || []).length - out.length };
  }

  function byEmail(invites) {
    var m = {};
    (invites || []).forEach(function (r) { var k = lc(r.email); (m[k] = m[k] || []).push(r); });
    return m;
  }

  /* Latest end of a set of invites; null when any is open-ended; undefined when empty. */
  function latestEnd(list) {
    if (!list.length) return undefined;
    var best;
    for (var i = 0; i < list.length; i++) {
      var v = list[i].access_expires_at;
      if (v == null) return null;
      best = best === undefined ? v : later(best, v);
    }
    return best;
  }

  /* One row per student. status: revoked (all revoked) / expired (nothing live) / registered / invited. */
  function groupByStudent(invites, byCode, now) {
    var m = byEmail(invites);
    return Object.keys(m).sort().map(function (email) {
      var list = m[email];
      var live = list.filter(function (r) { return isLiveInvite(r, byCode, now); });
      var kept = list.filter(function (r) { return r.status !== "revoked"; });
      var status = !kept.length ? "revoked" : !live.length ? "expired"
        : live.some(function (r) { return r.status === "registered"; }) ? "registered" : "invited";
      var emailedAt = null;
      list.forEach(function (r) { if (r.emailed_at) emailedAt = emailedAt ? later(emailedAt, r.emailed_at) : r.emailed_at; });
      return { email: email, invites: list, status: status,
               accessUntil: live.length ? latestEnd(live) : latestEnd(kept), emailedAt: emailedAt };
    });
  }

  /* Published mocks of the family that students with live access in that family lack.
   * Each student keeps their latest live family end (null = no limit). A revoked invite
   * for the exam counts as having it, so a deliberate revoke is never undone. */
  function topUpCandidates(o) {
    var now = o.now || new Date();
    var family = o.family || AIGP_FAMILY;
    var byCode = codesByCode(o.codes);
    var famExams = (o.exams || []).filter(function (e) { return isPublished(e) && examFamily(e.id) === family; });
    var students = {};
    (o.invites || []).forEach(function (r) {
      if (examFamily(r.exam_id) !== family) return;
      var k = lc(r.email);
      var s = students[k] = students[k] || { has: {}, live: [] };
      s.has[r.exam_id] = true;
      if (isLiveInvite(r, byCode, now)) s.live.push(r);
    });
    var eligible = Object.keys(students).sort().filter(function (k) { return students[k].live.length; });
    var out = [];
    famExams.forEach(function (e) {
      var missing = eligible.filter(function (k) { return !students[k].has[e.id]; });
      if (!missing.length) return;
      var pick = pickCodeForExam(o.codes, e.id, now);
      out.push({ exam_id: e.id, title: e.title || e.id, blocked: !!(pick && pick.blocked),
        students: missing.map(function (k) { return { email: k, access_expires_at: latestEnd(students[k].live) }; }) });
    });
    return out;
  }

  /* One invite id per email (its earliest live invite) so send-invites mails each student once. */
  function oneInvitePerEmail(invites, byCode, now) {
    var m = byEmail(invites);
    var ids = [];
    Object.keys(m).sort().forEach(function (k) {
      var live = m[k].filter(function (r) { return isLiveInvite(r, byCode, now); })
        .sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
      if (live.length) ids.push(live[0].id);
    });
    return ids;
  }

  /* Drop grants the student already holds unrevoked with the same end date, so a
   * re-grant never rewrites (and resets the status of) an unchanged invite. */
  function dropUnchanged(rows, invites) {
    var held = {};
    (invites || []).forEach(function (r) {
      if (r.status === "revoked") return;
      held[lc(r.email) + "|" + r.exam_id] = r.access_expires_at == null ? null : new Date(r.access_expires_at).getTime();
    });
    return (rows || []).filter(function (r) {
      var k = lc(r.email) + "|" + r.exam_id;
      if (!(k in held)) return true;
      var end = r.access_expires_at == null ? null : new Date(r.access_expires_at).getTime();
      return held[k] !== end;
    });
  }

  /* Exam code to write a grant on: the student's existing invite for that exam (so a
   * re-grant updates it instead of adding a second row on another code), unless that
   * code is known and not live; otherwise the exam's picked code from map. */
  function rowCode(row, invites, map, byCode) {
    var mine = (invites || []).filter(function (r) { return lc(r.email) === lc(row.email) && r.exam_id === row.exam_id; });
    mine.sort(function (a, b) { return (a.status === "revoked") - (b.status === "revoked"); });
    for (var i = 0; i < mine.length; i++) {
      var c = byCode && byCode[mine[i].exam_code];
      if (!byCode || (c && c.active && !(c.expires_at && new Date(c.expires_at) <= new Date()))) return mine[i].exam_code;
    }
    return (map || {})[row.exam_id];
  }

  /* Invite links expire after 24 hours (Supabase setting). For a student row from
   * groupByStudent: "expired" (invited, never logged in, last emailed 24h+ ago or
   * never emailed), "fresh" (link still usable), "signed-in" (has logged in), or
   * "none" (revoked / access ended — no email should go out). */
  var INVITE_LINK_HOURS = 24;
  function inviteLinkState(student, now) {
    if (!student) return "none";
    if (student.status === "registered") return "signed-in";
    if (student.status !== "invited") return "none";
    if (!student.emailedAt) return "expired";
    var age = (now || new Date()).getTime() - new Date(student.emailedAt).getTime();
    return age >= INVITE_LINK_HOURS * 3600 * 1000 ? "expired" : "fresh";
  }

  var api = { MONTHS: MONTHS, inviteLinkState: inviteLinkState, addMonths: addMonths, parseMonths: parseMonths, existingEnd: existingEnd,
              resolveExpiry: resolveExpiry, extendEnd: extendEnd, accessLabel: accessLabel, fmtDate: fmtDate,
              AIGP_FAMILY: AIGP_FAMILY, examFamily: examFamily, codesByCode: codesByCode, isLiveInvite: isLiveInvite,
              pickCodeForExam: pickCodeForExam, autoCodeName: autoCodeName, parseEmails: parseEmails,
              parseExamCell: parseExamCell, planGrant: planGrant, groupByStudent: groupByStudent,
              topUpCandidates: topUpCandidates, oneInvitePerEmail: oneInvitePerEmail, dropUnchanged: dropUnchanged, rowCode: rowCode,
    isEmail: isEmail, liveCodeInvites: liveCodeInvites, skipRevoked: skipRevoked };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OmnyraAccess = api;
})(typeof window !== "undefined" ? window : this);
