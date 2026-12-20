# Logins: the user signs in by hand

Signing in is always the user's job: never ask for, accept or enter passwords or one-time codes, not
with the Playwright CLI and not with `client press`. This holds in the rehearsal and during the run.
`client` is short for `screenreader-speech-capture-client`.

Run `app-dossier guide signing-in` and follow its steps (the form of the browser commands is in
[using the browser](browser.md)). With the bridge, add the following. A local browser has neither the
speech nor the markers. A **run** is an open test session.

- **After opening the login page:** [focus the page](focus.md#focus-the-page); during a run, then
  `client mark login-start`.
- **When you ask the user to sign in:** the bridge records what the screen reader speaks, where anyone
  who can reach the bridge can read it. Turning off the screen reader's typing echo first avoids that.
  If they use RDP, they must stay connected: disconnecting leaves no active desktop.
- **While they sign in:** send no input and read no speech.
- **Once they are signed in, during a run:** `client mark login-done`, and don't read or quote the
  speech between the two markers. Then focus the page again and continue from a new step marker.

If the user can't reach the browser, report that the pages behind the login can't be tested, or agree
on another browser. A login form can be audited only as far as that works without credentials (names,
roles, focus order, errors on an empty submit); report the rest as not verified.
