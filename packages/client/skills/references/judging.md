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
| A new page | its title |
| A part of the page opens or closes | the new state (expanded, collapsed), also if the label changes too, with focus still on the control |
| A dialog opens | its title and that it is a dialog, with focus in it; after closing, the control that opened it |
| A message appears, a number or a list changes | the message or the new number, without moving focus |
| A form is rejected | the error, and which field it belongs to |
| Moving through a table | the cell with its column header and, across rows, its row header |
| The focused element disappears | the place where focus lands, which is a sensible one, never the top of the page |
| Text in another language | the text; that the voice switches language can only be checked by a person listening |

An announcement that the user, a spec or a dossier demands wins over the table. Ask only where the table
leaves a decision open, for example where focus should go after a row is removed and nobody has said.
A control whose visible label is missing (an icon) gets its name from the dossier or the user.

## Judging

Judge each step immediately against the agreed plan:

- **Name, role, state/value** are all announced (e.g. "Email, edit, required"), not just one of them.
  JAWS's help texts ("To activate press Enter.") and key echoes ("Enter") are the screen reader's,
  not the page's ([phrasing](screen-reader-phrasing.md#speech-that-is-not-the-page)).
- **Order** follows the visual/logical order, with no skipped or trapped elements.
- **Changes** (errors, status, dialog open/close, live regions) are announced without needing focus.
- **Noise**: duplicate, missing or misleading speech, unlabeled controls ("button", "link" only), raw
  file names or ids. Window and tab titles (also `sr-focus-…` titles from the Playwright fixture) and
  speech from the bridge console are not page bugs; mention them as noise, not findings.
- **Silence** after an action that should announce something is a finding only once late speech and
  the environment are ruled out.

Cross-check: after a Tab, compare the announcement with the focused element's accessible name and
role from an MCP snapshot (`document.activeElement` shows *where* focus is). A mismatch between DOM
and speech is the most valuable kind of finding.

Interrupted speech is recorded too, so treat very short, quickly replaced announcements with care.
`"truncated": true` means the transcript has a gap, so don't trust it: the bridge restarted
(`status` shows a new `startedAt`; start a new session), or its full buffer dropped entries (ask the
user to raise `buffer.maxEntries`). Re-run the step if that is harmless.
