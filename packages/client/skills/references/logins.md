# Logins: the user signs in by hand

Signing in is always the user's job, so that credentials never reach you, the transcript or your
tool calls. Don't ask for passwords or one-time codes, and don't enter any with the Playwright CLI or `client press`,
even if the user posts them in the chat. This holds for every sign-in step (password, second
factor, CAPTCHA, an expired session), whether it shows up in the rehearsal or during the run.
`client` is short for `screenreader-speech-capture-client`.

The steps marked **bridge** apply only when the browser is the bridge's, on the VM with the screen
reader; a local browser has neither the speech nor the markers. A **run** is an open test session.

1. Open the login page (`goto`; the form of the browser commands is in
   [using the browser](browser.md)). **Bridge:** [focus the page](focus.md#focus-the-page); during a run, then
   `client mark login-start`.
2. Ask the user to sign in in that browser and to tell you when they are done. **Bridge:** warn them
   that the screen reader may speak what they type, and that the bridge records it where anyone who
   can reach the bridge can read it; turning off the screen reader's typing echo first avoids that.
   If they use RDP, they must stay connected: disconnecting leaves no active desktop.
3. Wait for their answer. Until then, don't send input, run a browser command (several save a snapshot by
   themselves) or read speech.
4. Check that they are signed in, without a snapshot at first: it includes what is in text fields,
   password fields too, so a sign-in that failed or wasn't submitted would show you the password.
   Look at the URL and title (`tab-list`) and ask the user to confirm
   that the sign-in form is gone. Only then take a `snapshot`.
5. **Bridge, during a run:** `client mark login-done`, and don't read or quote the speech between the
   two markers. Then focus the page again and continue from a new step marker.

If the user can't reach the browser (a headless one, or no access to the VM's desktop), stop and
report that the pages behind the login can't be tested, or agree on another browser. A login form can
be audited only as far as that works without credentials (names, roles, focus order, errors on an
empty submit); report the rest as not verified.
