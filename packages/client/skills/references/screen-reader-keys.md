# Screen reader keys

Chords as `press` takes them, for the **desktop** keyboard layout with `Insert` as the screen
reader key. A laptop layout or changed key settings differ: ask the user. Taken from the
[NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html) and the
[JAWS keystroke list](https://support.freedomscientific.com/Content/Documents/Manuals/JAWS/Keystrokes.txt).
`CapsLock` as a held modifier is not yet tried on a real VM.

| Command | NVDA | JAWS |
|---|---|---|
| Read the window title | `Insert+T` | `Insert+T` |
| Report the focused element | `Insert+Tab` | `Insert+Tab` |
| Read on from here (say all) | `Insert+Down` | `Insert+Down` |
| Next heading | `h` | `h` |
| Next landmark | `d` | `r` (next region) |
| Next link | `k` | `Tab`; `u` unvisited, `v` visited |
| Next form field | `f` | `f` |
| Next button | `b` | `b` |
| Next text field | `e` | `e` |
| Next checkbox | `x` | `x` |
| Next combo box | `c` | `c` (also list boxes and tree views) |
| Next radio button | `r` | `a` |
| Next heading of a level | `1` to `6` | `1` to `6` |
| Lists of elements | `Insert+F7` (one dialog for all kinds) | `Insert+F7` links, `Insert+F6` headings, `Insert+F5` form fields |

JAWS lists `Insert+Tab` as "Say Window Prompt and Text" (in a dialog box also for a progress bar's
status), so whether it tells where focus is, as the focus check needs, is not verified.

Say all can talk for a long time: raise `--timeout`, or expect `"status": "timeout"`. A list of
elements is a dialog of its own; close it with `Escape` before the next step.

## Browse mode and focus mode

The single letters above work only in browse mode (JAWS: virtual cursor). In focus mode (JAWS:
forms mode) the keys go to the page: a letter is typed or picks an option, and arrows can change a
value. The screen reader switches by itself when focus reaches a field, and often signals it with a
sound only, which the bridge doesn't capture.

**Signs of focus mode:** `document.activeElement` is a text field, `select`, editable area or a
widget that handles keys itself (combobox, grid, application); a letter is echoed, appears in the
field or changes a selection instead of moving.

| To | NVDA | JAWS |
|---|---|---|
| Enter it on a field | `Enter` or `Insert+Space` (toggles) | `Enter` |
| Leave it | `Escape` if NVDA switched by itself, else `Insert+Space` | try `Tab` off the field (not verified), then check |

- `Enter` also activates or submits, and `Escape` can close a dialog of the page: check what has
  focus before, and what happened after.
- A toggle switches the wrong way if you guessed the mode wrong. Use it only on a sign above, then
  check with one harmless command.
- JAWS leaves forms mode with the number pad's `+`, which `press` can't send. Other sources name
  `Insert+Z` (virtual cursor on/off); the JAWS keystroke list doesn't, so treat it as unverified.
  Don't use `Insert+Space` in JAWS: it starts a layered command there.
- If a letter went into a field, say so, and restore the field or the start state before you go on.
  In a quick check, stop: it must not change anything.
