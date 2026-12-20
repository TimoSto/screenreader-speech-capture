# Rehearsing the flow

Walk the described flow once with the Playwright CLI before you plan the test. It shows what a
description leaves out (cookie banners, dialogs, validation, extra steps, slow loading) and whether
the flow works at all, so a later failure isn't mistaken for a screen reader problem. The ground
rules in `SKILL.md` apply; a sign-in step goes to the user ([logins](../../references/logins.md)).

1. `goto`, `snapshot`, then go through the flow with `click` and `fill`
   ([using the browser](../../references/browser.md)).
   Stay on the described flow; don't crawl the application.
2. Note for each step: the action, the element (role and accessible name), what changes (dialog,
   error, toast, route, focus) and how long it takes. This tells you what to ask and how long to
   wait in the test.
3. Stop before any side effect the user hasn't allowed. On production, submit nothing without a yes.
   If you can't complete the flow, ask the user instead of guessing.
4. Restore the start state. If the user signed in, keep the browser and `goto` the start page:
   `detach` ends the browser and with it the login. Otherwise `detach` and
   [attach](../../references/browser.md#attach) again for a fresh profile. If the flow needs a fresh
   profile despite a login, do that and have the user sign in again. Data on the server stays changed,
   so ask the user to reset it if the flow needs that.

The rehearsal is **not a test result**: input through the Playwright CLI proves nothing about keyboard or screen
reader use. Odd things in the DOM (a button without a name) are suspicions to verify in the test, not
findings.
