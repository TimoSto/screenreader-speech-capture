# Writing the specs

## Structure

- **One test per workflow**, from its start state to its end, with the steps as they were audited. A
  narrow check (one control, one message) may be a test of its own. Each test starts with its own page
  load and needs no other test to have run.
- Title it as the outcome for the person: "a member extends a loan and hears the new date".
- Each step is one key or one walk, recorded, and asserted before the next one.
- Put what several specs need into the fixtures file or the suite's helpers.
- A comment says why, where a step isn't obvious: a workaround from the report, or where a pattern was
  recorded. No report path, `seq` or session id: they mean nothing to the next reader.

## From audit step to code

| The audit did | The test does |
|---|---|
| Load the page | `openPage(…)` of the [fixtures](../assets/fixtures.sr.ts) |
| `Control+Home` | `recordKeys(keys.top)` |
| `Tab` × 8 to a control | `walkTo('Tab', { words: 'Extend' })`: to the name, never a number of presses |
| `h`, `d`, `k`, `b`, `1`–`6` | `walkTo(keys.nextHeading, …)`, `nextLandmark`, `nextLink`, `nextButton`, `nextHeadingAt(2)` |
| A few `Tab` stops whose order matters | `expectWalk('Tab', [{ say, sayNot, check }, …])`, with the stops from the design; a stop's `key` for an `Enter` or `Shift+Tab` in between |
| `Enter`, `Space`, `Escape`, arrows | `recordKeys('Enter')`, never `click()` or `page.keyboard`: the test is about the keyboard, and Playwright's keys don't reach the screen reader |
| Typing into a field | reach it by key, then `speech.record(() => field.fill('…'))` |
| Wait for a late message | `speech.record(async () => { await recordKeys('Enter'); await expect(message).toBeVisible(); }, ANNOUNCEMENT)` |
| "Nothing is said" | first wait until the page shows the change, then expect `(await speech.record(() => {}, { firstWithin: 3000 })).text` to be `''` |

Leave a walk's `max` out (default 20): a report may shorten "`Down` until the date" to "`Down`". Set it only
where a longer way would itself be a defect, such as `max: 1` for the next heading.

Keep a workaround the report names, such as reaching a link with `Tab` because `Enter` did nothing from
the list bullet.

**Modes.** A loaded page is in browse mode, where letters are commands. After `Tab` into a field, a list
or a dialog, the screen reader is in focus mode: use `Tab`, or leave the mode as
[the keys reference](../../references/screen-reader-keys.md#browse-mode-and-focus-mode) says, before the
next letter.

**Keys** come from `screenReader.keys`, so the test doesn't hard-code one screen reader. Only write for
the screen reader of the audit. JAWS moves and speaks differently, so a test written from an NVDA run is
untested there: say so. A word of the screen reader's own (a role, a state, the end of a list) comes
from [screen reader phrasing](../../references/screen-reader-phrasing.md) for that screen reader and
program language; a pattern that must hold for both lists both words (`/half checked|partially checked/`).

## What to assert

Ask of every assertion: *which defect makes it fail?* and *which harmless change makes it fail?* It needs
an answer to the first and none to the second.

| What was heard | Assert |
|---|---|
| A name or text the page sets | `{ words: 'Extend' }`, in the UI language the report was run in (its header): from the dossier's glossary of that language (`apps/<app>/labels/<lang>.md`), never your own translation. If the suite reads its texts from a message catalog, use that |
| A role ("button", "heading level 2") | never the word. Reaching it with the key for its kind proves the role: `walkTo(keys.nextHeadingAt(2), …)` |
| A state ("expanded", "unavailable") | its word from one `STATE` table in the fixtures file, with a comment saying which screen reader and language it was recorded with; and the state in the page (`toHaveAttribute('aria-expanded', 'true')`) |
| A date, price, count, user name or id | the fixed words around it, and the value from where the test knows it: its own test data, or the response (`page.waitForResponse`). If neither is known, its shape: `/Extended until \d{1,2} \w+ \d{4}/` |
| Where focus is | `await expect(locator).toBeFocused()`, next to the speech |
| A new page | its title, and `toHaveURL` |
| "list with 8 items", "out of list", "same page", punctuation, icons read out | nothing |

- `{ words }` is the default: it ignores case and spacing, and "Listen" doesn't match "Listening". Use a
  regular expression for a shape, or an anchor for a place. Don't use `toBe` or a plain string for speech.
- **A control's name is written by hand**, from the dossier or the visible label. Reading it from the page
  (`textContent`, an ARIA snapshot) compares the page with itself.
- **Speech and page check different things.** `toBeFocused` or `aria-expanded` shows that the state is
  set, not that it is said. A step with only page checks is no screen reader test;
  the one exception is a [possible support difference](#possible-support-differences).
- The locator finds elements for page checks: the suite's own locators first, then role and name, then the
  dossier's locator.

## Content nobody controls

On a page whose content changes and that the test can't seed, assert what holds for any content: the
page's structure, the controls' names, that a jump lands on the heading it names. Leave dates and lists
out, and say so in the report to the user.

## Known bugs

A test of its own states what should happen, and marks the failure right before the assertion that fails:

```ts
test('the message after extending is announced', async ({ … }) => {
  // … the steps up to it, which must pass
  // https://github.com/acme/library/issues/12: the message isn't in a live region.
  test.fail(true, 'the message is not announced (issue 12)');
  expect(extended).toSay({ words: 'Extended until' });
});
```

Placed there, an earlier step that breaks still fails the test. Once the bug is fixed, Playwright reports
"Expected to fail, but passed", and the line can go. Until then the list shows the test with a ✘ and still counts
it as passed: tell the user. Link the issue if there is one; otherwise describe the
bug and offer to note the link later. Don't create issues.

The workflow's own test goes around the bug if the workflow can still be completed.

## Possible support differences

The audit found the markup correct, but the announcement didn't come. In that step, assert the state in
the page (the dialog is visible and has the focus, the message is in its live region) and say in a comment
which announcement is missing with which screen reader. Don't assert the speech, and don't use
`test.fail()`: such a silence can come and go, so either would make the test flaky. List the announcement as not covered.

## Side effects

A workflow that changes data needs its start state before every run: create it through the suite's own
helpers or API, and remove it in a fixture's teardown, which also runs after a failure. The dossier's
`## Setup and reset` says what is needed and how to get
there and back. Where it says the run needs the system for itself, the fixture checks that first and fails
rather than end or delete what isn't its own. The teardown removes only records the test created, by their
id. If there is no way to reset it, propose a test that stops before the change.

A new browser context is empty, so what the page keeps in cookies or `localStorage` needs no clean-up.

## Before you finish

None of these is in a spec: `waitForTimeout`, a counted number of `Tab`s, `page.keyboard` or `click()` for a
step under test, a role word, a copied sentence of the transcript, a hard-coded address, credentials, real
names or record ids, `test.only`, an assertion on speech nobody recorded for that step (a bare
`waitForOutput`).
