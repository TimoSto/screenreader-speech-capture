# Judging a step

## From outcome to announcement

Do this for the plan, before you listen: what you hear first tends to look right. Take each step's
outcome (what happens, from the visible UI, a spec, a dossier or the user) and derive what must be
announced. Put it in the words of the screen reader and its program language from
[screen reader phrasing](screen-reader-phrasing.md), otherwise by meaning.

| Outcome | Must be announced |
|---|---|
| Arriving at a control | its visible label, its role, its state or value; for a field also that it is required, and its hint or error |
| A jump within the page | the target, usually a heading with its level; reading continues there |
| A move by the route (a heading, region, table, list, find) | the target, with what the move gives: a heading's level, a region's name, a table's caption and size, a list's length |
| A cell reached by table navigation | its content, and its column header when the column changes, its row header (the column that names a row) when the row changes |
| A new page | its title |
| A part of the page opens or closes | the new state (expanded, collapsed), also if the label changes too, with focus still on the control |
| A dialog opens | its title and that it is a dialog, with focus in it; after closing, the control that opened it |
| A status message appears: an action's result (also a new count), waiting, progress, an error | the message or the new number, without moving focus |
| A form is rejected | the error, and which field it belongs to; where focus doesn't go to it, the person finds each error by the way the dossier names (a summary, the field) |
| The focused element disappears | the place where focus lands, which is a sensible one, never the top of the page |
| Text in another language | the text; that the voice switches language can only be checked by a person listening |

Any other change of a text, number or list is expected only if the user, a spec or the dossier says
nobody must miss it.

An announcement that the user, a spec or a dossier demands wins over the table. Ask only where the table
leaves a decision open, for example where focus should go after a row is removed and nobody has said.
A control whose visible label is missing (an icon) gets its name from the dossier or the user.

## Judging

Judge each step immediately against the agreed plan:

- **Name, role, state/value** are all announced (e.g. "Email, edit, required"), not just one of them.
  JAWS's help texts ("To activate press Enter.") and key echoes ("Enter") are the screen reader's,
  not the page's ([phrasing](screen-reader-phrasing.md)).
- **Order** follows the visual/logical order, with no skipped or trapped elements.
- **The route works**: the move reaches the target. A target the move can't reach (a heading that
  isn't one, a table without headers, a region without a name) is a finding even if `Tab` gets there.
  A control that the route reaches but `Tab` doesn't is a finding too; text and headings needn't be
  reachable by `Tab`. Count the presses against the outline in the page's `## Structure`: more than it
  promises is evidence to look at (extra headings may be the site's), not a finding by itself.
- **Changes** the plan expects (errors, status, dialog open/close) are announced without needing focus.
- **Noise**: duplicate, missing or misleading speech, unlabeled controls ("button", "link" only), raw
  file names or ids. Window and tab titles (also `sr-focus-…` titles from the Playwright fixture) and
  speech from the bridge console are not the page's; mention them as noise, not findings.
- **Silence**, or a missing part of an announcement: go through
  [when expected speech is missing](#when-expected-speech-is-missing).

Cross-check: after a Tab, compare the announcement with the focused element's accessible name and
role from a `snapshot` (`document.activeElement` shows *where* focus is). A mismatch
deserves the most attention, but the speech decides: a correct DOM never turns missing speech into a pass.

**Before you write `FAIL`**, check that you have all of these. If one is missing, the step is `UNCLEAR`:

1. The speech of this step, quoted with its `seq`, or a silence you can trust
   ([below](#when-expected-speech-is-missing)).
2. The key went to the page: the answer's `window` was the browser with the page
   ([the check](focus.md#check-the-window)).
3. You checked on the page whether the outcome happened.
4. The expectation comes from the agreed plan, not from the DOM or from what you heard.

Interrupted speech is recorded too, so treat very short, quickly replaced announcements with care.
`"truncated": true` means the transcript has a gap, so don't trust it: the bridge restarted
(`status` shows a new `startedAt`; start a new session), or its full buffer dropped entries (ask the
user to raise `buffer.maxEntries`). Re-run the step if that is harmless.

## When expected speech is missing

The speech decides the verdict. Rule out what isn't about the announcement, in this order:

1. **Did the outcome happen?** The dialog is open, the message is on the page. If not, speech isn't what is
   missing. Rule out that the key went elsewhere or the page wasn't ready
   ([when a step fails](when-a-step-fails.md)). A control that then still doesn't react to its key is a
   finding of its own, and the step is `FAIL`; if you can't tell, it is `UNCLEAR`.
2. **Can you trust the silence?** Late speech is ruled out, and other speech about the page arrived in this
   step or the next (a key echo such as "Enter" doesn't count). After the last step, one extra harmless
   key, such as `Tab`, may stand in for the next step: say so in the report. If you can't trust it, it is an
   environment doubt and the step is `UNCLEAR`.
3. Otherwise the step is `FAIL` with a finding, whatever the DOM says.

If it is harmless, repeat the step twice and write how often it was silent ("silent in 2 of 3"). Speech that
comes only sometimes is still a finding.

**Don't decide whose fault it is.** From speech and a DOM you can't tell whether the page, the browser or the
screen reader is the cause, and correct markup doesn't show that the screen reader is. Look at the DOM only
to help with the fix, and write what you saw as the finding's cause: "the button has no name", "the
live region was inserted together with its text" (compare the regions with `eval` before and after the key when
you repeat the step). If the markup explains nothing, the cause is "unknown".
