# Running the tests

Check first: `client status --json` must show `playwright.state: "running"`,
`input.native.available: true` and no `session.current`. If someone has a session, ask; don't end it.
Tell the user to leave the VM's desktop alone until the run ends.

Run only the new files: `npx playwright test -c <config> <file>`. A workflow takes a minute or more.

## When a test fails

The error lists what was said. The report has the test's whole transcript. Decide which it is **before**
you change anything:

| Sign | It is | Do |
|---|---|---|
| The speech is right, the pattern isn't (a word in between, another order, NVDA says "number" for "#") | the test | Correct the pattern, still from the outcome. Check that it would fail on the defect. |
| The speech of a step shows up in the next one | timing | Give that step `ANNOUNCEMENT` times, or record it with `recordNavigation` if it loads a page. No fixed pause. |
| The walk ends elsewhere or says nothing | mode, start or order | Start from `keys.top` or a landmark; check the mode. |
| The walk loses its place while the page loads or re-renders | timing | Before the first key press, `await expect(…)` what shows the app is ready: the last content, then no loader. |
| `WRONG_WINDOW`, no speech at all, `PlaywrightVersionError`, the page doesn't load | the setup | Fix nothing in the test. See [when a step fails](../../references/when-a-step-fails.md), and tell the user. |
| The name, state or message really is missing | not the test ([whose fault it is stays open](../../references/judging.md#when-expected-speech-is-missing)) | The test found something. Keep the assertion and tell the user, with the speech. It differs from the audit: a regression, changed content or a chance result. |
| It passes on one run and fails on the next | unknown | Compare both transcripts and find the cause. No `retries`. |

**Never make a test pass by asserting less.** If you loosen a pattern, say which defect it no longer
catches. Only the user decides that a failure is a known bug and gets `test.fail`.

After three tries at the same test, stop and show what you know.
