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

## The one exception: the test account of an environment file

A run signs in itself only when **both** hold:

- **The account is configured.** `TEST_ACCOUNT_PASSWORD` names its password, in the environment or in
  an `.env` file in the folder the run works in. A dossier can name another variable in its shared
  sign-in note, and the account name comes from the matching `…_USER` variable or from what the user
  types.
- **The system is a test system.** The dossier's environment says `test`, and the host is not in the
  app's `productionHosts`. On production the user signs in, whatever is configured.

Then fill the account name and the password into their fields with `fill`
([using the browser](browser.md)), as you would fill any test data, and submit with `client press`.
Type the configured password and nothing else: never a value the user posted in the chat, and never a
second factor or a CAPTCHA.

- Say in one line, before the first sign-in step, that you are signing in with the configured test
  account, so the user can stop you.
- Don't read the password back: no `snapshot` between filling it and submitting, and none after while
  the field still holds it. A snapshot holds what is in a text field. Check the sign-in by `tab-list`
  and by asking the user that the form is gone.
- Never write the password, or the account, into a report, a transcript or a dossier file.
- Nothing enforces this: the rule is text, and Claude Code's permission prompt on `fill` is what
  stands in the way. Treat a prompt as the user's chance to say no.
- Everything above still holds while a person signs in by hand: send no input and read no speech.
