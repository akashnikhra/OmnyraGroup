"""Static checks for the simpler student sign-in page (no Supabase needed)."""
import os
import re
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTAL = os.path.join(ROOT, "Exam Portal")


def read(rel):
    with open(os.path.join(PORTAL, rel), encoding="utf-8") as f:
        return f.read()


class StudentLoginCssTests(unittest.TestCase):
    def test_password_inputs_styled(self):
        css = read("assets/portal.css")
        rule = re.search(r'([^{}]*input\[type="email"\][^{}]*)\{', css)
        self.assertIsNotNone(rule)
        self.assertIn('input[type="password"]', rule.group(1))
        self.assertRegex(css, r"\.pass-wrap\s*\{")
        self.assertRegex(css, r"\.pass-toggle\s*\{")


def block_after(src, marker, size=2500):
    i = src.index(marker)
    return src[i:i + size]


class StudentLoginPageTests(unittest.TestCase):
    def setUp(self):
        self.h = read("student/login.html")

    def test_opens_on_sign_in(self):
        login = re.search(r'<form[^>]*id="loginForm"[^>]*>', self.h).group(0)
        setup = re.search(r'<form[^>]*id="setupForm"[^>]*>', self.h).group(0)
        self.assertNotIn("hidden", login)
        self.assertIn("hidden", setup)
        self.assertNotIn("tabSetup", self.h)
        self.assertNotIn("tabLogin", self.h)

    def test_first_time_box_and_fallback(self):
        box = block_after(self.h, 'id="firstTimeBox"', 900)
        self.assertIn("Accept invitation", box)
        self.assertIn("omnyra.training@gmail.com", box)
        self.assertRegex(self.h, r'id="showSetupLink"[^>]*>\s*No invite email\? Set up with your exam code')
        self.assertIn('id="backToSignIn"', self.h)

    def test_smart_errors_after_failed_login(self):
        handler = block_after(self.h, "getElementById('loginForm').addEventListener('submit'", 3500)
        self.assertIn("R.checkInvite(", handler)
        self.assertIn("This email has no exam access. Ask OMNyra to add you.", self.h)
        self.assertIn("Wrong password, or you haven't set one yet.", self.h)
        self.assertRegex(self.h, r'id="setPassLinkBtn"[^>]*>\s*Email me a set-password link')

    def test_check_invite_failure_falls_back(self):
        i = self.h.index("await R.checkInvite(email)")
        seg = self.h[i - 200:i + 900]
        self.assertRegex(seg, r"try\s*\{[^}]*await R\.checkInvite\(email\)[^}]*\}\s*catch")
        self.assertIn("Wrong email or password.", seg)

    def test_buttons_disabled_before_await(self):
        for marker in ("async function signIn(",
                       "getElementById('resendBtn').addEventListener('click'",
                       "async function sendSetPasswordLink("):
            body = block_after(self.h, marker, 1500)
            self.assertLess(body.index(".disabled = true"), body.index("await "), marker)
        for btn in ("forgotBtn", "setPassLinkBtn", "expiredSendBtn"):
            body = block_after(self.h, "getElementById('" + btn + "').addEventListener('click'", 400)
            self.assertIn("sendSetPasswordLink(", body, btn)

    def test_popups_only(self):
        self.assertEqual(re.findall(r'<(?:p|div|span)[^>]*id="\w*(?:Error|Sent|Status)"', self.h), [])
        self.assertNotIn('class="error-text"', self.h)
        self.assertGreaterEqual(self.h.count("P.notify("), 8)
        self.assertNotIn("modeNote", self.h)

    def test_no_fake_password_dots(self):
        self.assertNotIn('placeholder="••••••••"', self.h)
        self.assertGreaterEqual(self.h.count("data-toggle-pass="), 4)

    def test_invite_and_recovery_paths_kept(self):
        for s in ("inviteMode", "recoveryMode", "PASSWORD_RECOVERY", "showInviteCard(", "inviteSetBtn",
                  'id="expiredEmail"', 'id="expiredSendBtn"'):
            self.assertIn(s, self.h)

    def test_local_mode_kept(self):
        self.assertIn('R.mode() !== "remote"', self.h)
        self.assertIn("Continue to exams", self.h)

    def test_exam_code_prefills_fallback(self):
        self.assertRegex(self.h, r"getElementById\('setupCode'\)[\s\S]{0,120}examCode|examCode[\s\S]{0,200}getElementById\('setupCode'\)")

    def test_expired_card_button_wired_before_script_stops(self):
        # The expired-invite path ends the module with a throw; the button it
        # shows must already have its click handler by then.
        wire = self.h.index("getElementById('expiredSendBtn').addEventListener('click'")
        stop = self.h.index("throw new Error('invite-expired')")
        self.assertLess(wire, stop)

    def test_forms_have_in_flight_guard(self):
        # A disabled button does not stop requestSubmit() or every Enter-key
        # path, so each form handler bails out while a request is running.
        for marker, flag in (("getElementById('loginForm').addEventListener('submit'", "signingIn"),
                             ("getElementById('setupForm').addEventListener('submit'", "settingUp")):
            body = block_after(self.h, marker, 600)
            self.assertIn("if (" + flag + ") return;", body, marker)

    def test_set_password_success_points_to_code_fallback(self):
        # Supabase reports success for an unknown email without sending
        # anything, so the success pop-up must name the exam-code route.
        body = block_after(self.h, "async function sendSetPasswordLink(", 1400)
        succ = body[body.index("type: 'success'"):]
        self.assertIn("Set up with your exam code", succ[:400])

    def test_expired_invite_gets_one_popup(self):
        # An expired invite link arrives with ?invited=1 and #error=...;
        # only the expired-invite card should speak.
        self.assertRegex(self.h, r"if \(errCode && !inviteMode\)")


class DeferredMinorLoginTests(unittest.TestCase):
    def setUp(self):
        self.h = read("student/login.html")

    def test_set_password_waits_for_backend(self):
        # Clicked during the first seconds, R.sb is still null.
        body = block_after(self.h, "async function sendSetPasswordLink(", 1400)
        self.assertIn("await R.ready", body)
        self.assertLess(body.index("await R.ready"), body.index("resetPasswordForEmail"))
        self.assertIn('R.mode() !== "remote"', body)

    def test_no_access_message_mentions_ended_access(self):
        i = self.h.index('"This email has no exam access. Ask OMNyra to add you."')
        self.assertIn("access has ended", self.h[i:i + 300])

    def test_set_password_buttons_share_cooldown(self):
        self.assertIn("const SET_PASS_BTNS = ['forgotBtn', 'setPassLinkBtn', 'expiredSendBtn']", self.h)
        body = block_after(self.h, "async function sendSetPasswordLink(", 1800)
        self.assertIn("SET_PASS_BTNS.forEach", body)
        self.assertIn("rateLimited(", body)
        self.assertRegex(self.h, r"function rateLimited\(")

    def test_eye_button_keeps_fixed_label(self):
        for pid in ("loginPass", "setupPass", "setupPass2", "invitePass", "invitePass2"):
            tag = re.search(r'<input[^>]*id="%s"[^>]*>' % pid, self.h).group(0)
            self.assertIn("aria-label=", tag, pid)
        toggle = block_after(self.h, "document.querySelectorAll('[data-toggle-pass]')", 900)
        self.assertNotIn("setAttribute('aria-label'", toggle)
        self.assertIn("aria-pressed", toggle)
        self.assertIn("EYE_OFF", toggle)

    def test_sign_in_errors_replace_each_other(self):
        self.assertIn("P.dismissNotify(lastSignInPop)", self.h)

    def test_local_mode_hides_code_fallback(self):
        i = self.h.index('if (R.mode() !== "remote") {')
        self.assertIn("$('showSetupLink').hidden = true", self.h[i:i + 1500])


if __name__ == "__main__":
    unittest.main()
