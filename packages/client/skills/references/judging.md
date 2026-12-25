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
  speech from the bridge console are not page bugs; mention them as noise, not findings.
- **Silence**, or a missing part of an announcement, isn't a page finding yet: go through
  [when expected speech is missing](#when-expected-speech-is-missing).

Cross-check: after a Tab, compare the announcement with the focused element's accessible name and
role from a `snapshot` (`document.activeElement` shows *where* focus is). A mismatch between DOM
and speech deserves the most attention: find out [which kind it is](#when-expected-speech-is-missing).

Interrupted speech is recorded too, so treat very short, quickly replaced announcements with care.
`"truncated": true` means the transcript has a gap, so don't trust it: the bridge restarted
(`status` shows a new `startedAt`; start a new session), or its full buffer dropped entries (ask the
user to raise `buffer.maxEntries`). Re-run the step if that is harmless.

## When expected speech is missing

First check that the outcome happened: the dialog is open, the message is on the page. If it isn't, speech
isn't what is missing. Rule out that the key went elsewhere or the page wasn't ready
([when a step fails](when-a-step-fails.md)). A control that then still doesn't react to its key is a page
finding of its own, and the step is `FAIL`; if you can't tell, it is `UNCLEAR`.

If it happened, the page still isn't always the cause: a screen reader can stay silent on correct markup.
Take the first that fits:

1. Late speech or the environment isn't ruled out ([when a step fails](when-a-step-fails.md)):
   **environment doubt**, the step is `UNCLEAR`.
2. The markup is wrong and explains what is missing: **page finding**, the step is `FAIL`.
3. The markup passed the check below, and other speech about the page arrived in this step or the next (a
   key echo such as "Enter" doesn't count): **possible support difference**, the step is `FAIL`. Quote the
   check. The cause stays open: don't blame the screen reader or the browser. After the last step, one
   extra harmless key, such as `Tab`, may stand in for the next step: say so in the report.
4. Anything else, also a check you couldn't make: the step is `UNCLEAR`. "The markup looks fine" is no
   check.

The check, by what is missing:

- **A control's name, role or state:** the `snapshot` has it, with the new state after a change.
- **A dialog:** the `snapshot` has the role `dialog` or `alertdialog` with a name, and
  `document.activeElement` is inside it.
- **A status message:** the live region was there before the message, and its text changed. Read the
  regions with `eval` right before the key and again after it, in every step that expects a message:
  afterwards it is too late. An inserted `role="alert"` needn't have been there before. A region that was
  inserted together with its text is wrong markup (2).

Repeat a step only if that is harmless, and say how often it was silent ("silent in 2 of 3"): speech that
comes only sometimes is still a possible support difference. Some silences are
[already recorded](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/nvda-and-jaws.md):
an entry there supports the third case but doesn't replace the check.
