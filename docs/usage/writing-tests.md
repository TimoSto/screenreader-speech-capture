# Writing robust screen reader tests

What makes a test that checks real screen reader speech pass for the right reason, and keep
passing. The API is in the [Test client](client.md) guide and the [library reference](client-api.md);
this page is about how to use it. The [example tests](../../examples/playwright) and the project's
own [screen reader tests](../../e2e/README.md) follow these rules.

## Record each step

Speech has no end sign: the screen reader just stops talking. So don't wait a fixed time, and
don't search the whole transcript for a phrase. Record each step and assert on what that step said:

```ts
const step = await speech.record(() => page.getByLabel('Email').focus());
expect(step).toSay({ words: 'Email' });
```

`record` waits for the first speech, then until it pauses, and moves the [cursor](client.md#the-cursor)
past it, so the next step can't match it. [Which call to use](client.md#which-call-to-use) lists
the other cases: screen reader commands (`recordKeys`), announcements that come late (`mark` and
`since`), and checking that nothing more is said.

A recording's `text` is its entries' texts joined with a space, so a pattern can span entries.
[`toSay`](client.md#asserting-what-was-said) checks it and, when it fails, lists what the step
said; `{ words }` keeps "Listen" from matching "Listening".

A step that stayed silent or was cut off can be checked without pressing its key again:
[`sayAtFocus`](client.md#asking-for-the-focus) asks the screen reader what has the focus.

### Don't assert how speech is split

One announcement can arrive as one utterance or as several, and that isn't stable: it depends on
the punctuation and verbosity settings, German NVDA may send a name and its role separately, NVDA
breaks lines where a narrower window wraps them, and JAWS splits other places than NVDA. A test that
pins the split fails without a bug in the page.

So use `toSay`, whose patterns span utterances. Use a recording's
[`utterances`](client.md#single-utterances) only when the boundary is what you test: the page's title
apart from a heading with the same words, or a line that says nothing else. Look for one utterance
in the list, not for the whole list, its length or a position.

## Let the page finish loading

By default NVDA reads a page aloud once it has loaded (its browse mode setting *Automatic Say All on
page load*). JAWS doesn't: it says the title and a page summary and waits, so start say all
yourself when you need the page's text ([NVDA and JAWS](nvda-and-jaws.md) has the other
differences, among them JAWS's second page summary a few seconds later). The loading speech arrives after `page.goto` returns and can take
several seconds. Record the load itself, with a function that gives it more time than a key gets
([Recording a page load](client.md#recording-a-page-load)):

```ts
const load = await gotoAndListen(url);
```

The recording then holds the title and everything on the page, so an assertion on it needs a
pattern that the rest of the page doesn't match. Leave the setting on: your tests hear what a user
with the defaults hears. A test about reading the page starts it itself (`Insert+Down`, say all), so
it doesn't depend on the setting.

An app may still be rendering after `page.goto` returns: skeleton loaders, widgets that fetch their
content. A re-render under the screen reader's position can lose it, and a walk then lands somewhere
else. Before the first key press, wait with Playwright for what says your app is ready, such as the
content that comes last and then no loader left (in an iframe, through `page.frameLocator`):

```ts
await expect(page.getByRole('link', { name: 'Reports' })).toBeVisible();
await expect(page.locator('.skeleton')).toHaveCount(0); // your app's loading markup
```

A page that has merely stopped changing may not be ready, so the package has
[no wait for that](../implementation/decisions.md#no-wait-for-a-quiet-dom).

## Know which mode the screen reader is in

On web pages, NVDA and JAWS have two modes:

- **Browse mode** (JAWS: virtual cursor): the screen reader reads the page with its own cursor.
  Single letters are commands: `h` next heading, `d` (JAWS: `r`) next landmark (`keys.nextLandmark`), `f` next field.
- **Focus mode** (JAWS: forms mode): keys go to the page. A letter is typed into the field or picks
  an option.

The screen reader switches by itself when focus reaches a field or a widget that handles keys, and
often signals it with a sound only, which the bridge doesn't capture. The buttons of a
toolbar count as such a widget too. So a test that presses `h` after focusing a text field types an
"h" instead of moving to the next heading, and the recording shows no heading.

- Send screen reader commands as [native keys](native-input.md) (`recordKeys`, `pressKeys`):
  Playwright's keyboard input goes to the page and never reaches the screen reader.
- Before a letter command, make sure focus isn't on a field. Start from a known place, for example
  `recordKeys('Control+Home')` (top of the page) in browse mode, as the example tests do.
- To leave focus mode in NVDA, `Escape` works when NVDA switched by itself; `Insert+Space` toggles.
  `screenReader.keys` has the keys of the screen reader the test runs with
  ([Screen reader keys](client.md#screen-reader-keys)); the agent skill's
  [screen reader keys](../../packages/client/skills/references/screen-reader-keys.md).

## Leave the screen reader as you found it

A dialog of the screen reader or a switched mode outlives the test that caused it. Don't count on
the next test to reset it: the fixture reloads the page only where the bridge can't bring the window
to the front, and a reload wouldn't close the screen reader's own dialog. Undo it in the test, in a
`finally`, so it also happens when an assertion fails:

```ts
const inDialog = { expectedTarget: 'any' } as const; // NVDA's window is in front, not the browser
try {
  const opened = await recordKeys(keys.elementsList, inDialog);
  expect(opened).toSay('Elements List'); // as an English NVDA says it
} finally {
  await pressKeys('Escape', inDialog);
}
```

- **Open inside the `try`.** `recordKeys` can fail after its keys were sent, for example when the
  speech doesn't pause in time, and the dialog is open then too.
- **Pass `expectedTarget: 'any'` only to the calls made while the dialog is in front**, instead of
  turning off `speechCaptureGuard` for the file: with `'any'` a key goes to
  [whatever window is in front](client.md#keys-and-the-target-window).
- **`keys.toggleMode` is a toggle**: press it again only if the test pressed it, never as a general
  cleanup, or it causes the state it should undo. Where NVDA switched to focus mode by itself,
  `Escape` leaves it.
- An error in the `finally` replaces the one from the test, so keep it to the one key.

## Assert on what the page controls

The wording around a name depends on the screen reader, its version, its language and its
verbosity: NVDA and JAWS say a role differently, and for an empty text field a German NVDA says
`Name Eingabefeld Leer` where these docs show `Name, edit, blank`
([Limitations](limitations.md#screen-readers-and-platforms)). The phrases like
`"Submit, button"` in these docs are examples, not verified output; the recorded words of NVDA and
JAWS in English and German are in [NVDA and JAWS](nvda-and-jaws.md#what-they-say).

- **Assert on the accessible names, states and texts your page sets**, such as `/Send order/` or
  `/required/` in the right language, not on role words or punctuation. The same assertion then
  holds across screen readers and settings, and it checks what you control.
- **Check a role with its navigation key, not its word.** In browse mode, `h` only reaches headings
  (`1` to `6`: of that level), `b` buttons, `e` text fields and `x` checkboxes
  ([screen reader keys](../../packages/client/skills/references/screen-reader-keys.md)
  has more, and where JAWS differs). Hearing the name in that step shows the role in any language.
  Hearing it on `Tab` shows that the control can be reached and is named, not what it is:
  `/Submit/` also passes for a focusable `div`. `f` doesn't tell the kind of form field, and a key
  goes to the **next** match, so with several, walk to the one you mean. States such as required,
  invalid or checked have no key: assert on their word in the screen reader's language.
- Use a `RegExp`, `{ words }` or, in a wait, `normalize: true` (ignores case and extra whitespace), not
  exact strings.
- Where the exact wording matters (a role, the order of name and state), record the real output
  once on your VM and assert on that. Keep one set of such expectations per screen reader and
  language, and expect to update it after a screen reader update
  ([why one test rarely passes with both](nvda-and-jaws.md#why-one-test-rarely-passes-with-both)).
- The [example tests](../../examples/playwright) follow this: they assert only on the names their
  pages set.

## Write the expected Tab stops yourself

A test that walks with `Tab` needs the stops it should meet. Write them by hand, from the design or
the spec, for the task the test covers: signing in is Email, Password, Sign in. Don't collect them
from the page. A list taken from the DOM repeats the page's mistakes: a custom button without
`tabindex` is missing from the list and from the walk, a wrong label is in both, and the test
passes.

If the content changes, such as search results or a news list, fix the data first: serve it with
`page.route` or a seeded backend, and the stops are known again. Where you can't, take the expected
stops from the data the page received (`page.waitForResponse`), not from what it rendered: one stop
per item, in that order, with the item's title, between a known start and a known end. The data is
independent of the page, so a missing, extra or badly named link still fails. Where even the data is
unknown, check only what holds for any content, without the screen reader: every stop has a name
(`toHaveAccessibleName(/\S/)` on the focused element), and the walk gets from a known start to a
known end within a set number of presses. Don't assert exact stops on content you neither control
nor read from its source.

Keep each walk short: one task, a few stops. Start from a known element (`focus()` on the first
field), not from the top of the page. The fixture's
[`expectWalk`](client.md#asserting-a-walk) takes your stops, presses once per stop and fails at the
first stop whose speech (`say`, `sayNot`) or `check` doesn't match; [`walkKeys`](client.md#walking-with-a-key) does
only the presses, up to a known end or a set number, for a walk you review rather than assert.
Both fail at the first press that says nothing. Every step can time out, and in a long walk one extra stop
shifts every stop after it. A toolbar, tab list or radio group is one Tab stop: test the moves
inside it with the arrow keys, as a step of their own.

Check the order without the screen reader. Playwright alone can press `Tab` and check `toBeFocused`
against the same list: that is fast, needs no VM and can cover every page. Keep the screen reader
tests for what only speech shows: that each stop is announced with its name and state.

To look at every stop of a page, run an audit with the
[screenreader-audit skill](../../packages/client/skills/screenreader-audit/SKILL.md), or record a
walk once and review the transcript. A difference between the DOM and the speech there is a finding
to check, not an expectation.

## Keep the screen reader's settings fixed

Settings change what is said: verbosity, punctuation level, typing echo (*Speak typed characters*),
and in JAWS the voice per language ([JAWS language detection](vm-setup.md#jaws-language-detection)).
Set them once on the VM ([Screen reader setup](vm-setup.md#screen-reader-setup)), save them in a
profile, and reset the VM to a snapshot before each CI run, so every run starts from the same
settings and the same screen reader state.

## Avoid flaky runs

- **Run serially** (`workers: 1`): one screen reader, one foreground window.
- **Keep other windows away.** A notification, an update dialog or a terminal in front gets the
  focus and is read into the recording ([Prepare the VM](vm-setup.md#prepare-the-vm)). The fixture
  only sends native keys while its browser is in front (`speechCaptureGuard`), so a stolen focus
  fails the step with `WRONG_WINDOW` instead of typing somewhere else.
- **Give slow announcements time.** A step that triggers a page load, a dialog or a server call
  may take longer than 2 seconds to start talking: raise `firstWithin`, or `mark` before the step
  and `waitForOutput` the announcement with `since`.
- **Expect a slow screen reader on a page that keeps changing.** Something that changes every
  second, such as a running clock or a duration (even in an `aria-hidden` element), makes the screen
  reader update its copy of the page each time. A key pressed meanwhile, even a quick navigation
  key such as NVDA's `d`, can then take more than 2 seconds to be answered: the step reports that
  nothing was said (a `KeyWalkError` that "said nothing"), while the transcript shows the words came
  later. Raise `firstWithin` for all key steps with the fixture option `speechCaptureRecordDefaults`
  ([Default timings](client.md#default-timings)), and consider whether the page needs to change
  that often: the delay hits the screen reader's users too.
- **Don't record a trace with JAWS** (`trace: 'off'`, also not `retain-on-failure`, which records every test).
  In the project's tests with JAWS 2027 in Chrome, December 2026, only runs with a trace went wrong:

  | | With a trace | Without |
  |---|---|---|
  | The button of a dialog that has closed was named instead of the new focus | 7 of 23 | 0 of 40 |
  | The question "Clear speech?" opened silently | 4 of 6 | 0 of 9 |

  How the trace does that isn't known; its snapshots of the page may delay the browser's answers to the screen
  reader. NVDA hasn't been compared. Playwright's UI mode always records a trace.
- **Check the bridge first.** In CI, `status --wait-ready` before the run, and look at its
  `playwright` and `input` lines ([Running in CI](client.md#running-in-ci)).
- **Read the transcript of a failure.** The fixture attaches each test's speech to the report, and a
  `SpeechTimeoutError` lists what was said instead, which usually shows whether the wording, the
  focus or the mode was wrong. A `KeyWalkError` lists every step of the walk so far, and for
  `expectWalk` which stop failed and whether its speech, its `check` or both.
