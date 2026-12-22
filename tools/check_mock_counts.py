"""Compare each live certification's "mocks" in build_site_pages.py with the Exam Portal.

Run after publishing or archiving a mock:  python tools/check_mock_counts.py
Reads the published exams the same way a visitor's browser does (public URL and anon key from
Exam Portal/assets/config.js). Exit 1 and list the entries to update if any count is out of date;
then edit "mocks" and rebuild with: python tools/build_site_pages.py
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))


def portal_config():
    with open(os.path.join(ROOT, "Exam Portal", "assets", "config.js"), encoding="utf-8") as f:
        src = f.read()
    url = re.search(r'SUPABASE_URL:\s*"([^"]*)"', src).group(1)
    key = re.search(r'SUPABASE_ANON_KEY:\s*"([^"]*)"', src).group(1)
    return url.rstrip("/"), key


def published_exams():
    url, key = portal_config()
    req = urllib.request.Request(url + "/rest/v1/exams?select=id,status&status=eq.published",
                                 headers={"apikey": key, "Authorization": "Bearer " + key})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def mismatches(exams, rows):
    """[(code, built, live)] for live certifications whose built count differs from the portal."""
    import build_site_pages as b
    out = []
    for m in exams:
        if m["status"] != "live":
            continue
        prefix = b.id_prefix(m)
        live = sum(1 for r in rows if str(r.get("id", "")).startswith(prefix))
        if live != m["mocks"]:
            out.append((m["code"], m["mocks"], live))
    return out


def main():
    import build_site_pages as b
    rows = published_exams()
    bad = mismatches(b.MOCK_EXAMS, rows)
    for m in b.live_exams():
        print("%-10s built %d" % (m["code"], m["mocks"]))
    if not bad:
        print("All mock counts match the Exam Portal (%d published exams)." % len(rows))
        return 0
    for code, built, live in bad:
        print('Out of date: %s says %d, the portal has %d published. Set "mocks": %d and rebuild.'
              % (code, built, live, live))
    return 1


if __name__ == "__main__":
    sys.exit(main())
