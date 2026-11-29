# Judging a step

Judge each step immediately against the agreed plan:

- **Name, role, state/value** are all announced (e.g. "Email, edit, required"), not just one of them.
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
