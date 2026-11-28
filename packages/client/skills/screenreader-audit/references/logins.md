# Logins: the user signs in by hand

Signing in is always the user's job, so that credentials never reach you, the transcript or your
tool calls. Don't ask for passwords or one-time codes, and don't enter any with MCP or `press`,
even if the user posts them in the chat. This holds for every sign-in step (password, second
factor, CAPTCHA, an expired session), whether it shows up in the rehearsal or during the run.
`client` is short for `screenreader-speech-capture-client`.

1. Open the login page in the MCP browser and [focus the page](../SKILL.md#focus-the-page). During
   a run, then `client mark login-start`.
2. Ask the user to sign in in that browser on the VM and to tell you when they are done. Warn them
   that the screen reader may speak what they type, and that the bridge records it where anyone who
   can reach the bridge can read it; turning off the screen reader's typing echo first avoids that.
   If they use RDP, they must stay connected: disconnecting leaves no active desktop.
3. Wait for their answer. Until then, don't send input, take snapshots or read speech.
4. Check with `browser_snapshot` that they are signed in. During a run, `client mark login-done`,
   and don't read or quote the speech between the two markers. Then focus the page again; during a
   run, continue from a new step marker.

If the user can't reach the VM's desktop, stop and report that the pages behind the login can't be
tested. A login form can be audited only as far as that works without credentials (names, roles,
focus order, errors on an empty submit); report the rest as not verified.
