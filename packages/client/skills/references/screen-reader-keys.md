# Screen reader keys

Chords as `press` takes them, for the **desktop** keyboard layout with `Insert` as the screen
reader key. A laptop layout or changed key settings differ: ask the user. Taken from the
[NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html) and the
[JAWS keystroke list](https://support.freedomscientific.com/Content/Documents/Manuals/JAWS/Keystrokes.txt).
`CapsLock` as a held modifier is not yet tried on a real VM. Tried with JAWS in English and German in
December 2026: `Insert+T`, `Insert+Tab`, `h`, `r`, `f`, `b`, `u`, `l`, `t`, `g`, `Control+Home` and
the mode keys below; the other JAWS keys are from the keystroke list. What each screen
reader says is in [screen reader phrasing](screen-reader-phrasing.md).

| Command | NVDA | JAWS |
|---|---|---|
| Read the window title | `Insert+T` | `Insert+T` |
| Report the focused element | `Insert+Tab` | `Insert+Tab` |
| Read on from here (say all) | `Insert+Down` | `Insert+Down` |
| Next heading | `h` | `h` |
| Previous heading (likewise for the other letters) | `Shift+h` | `Shift+h` |
| Next landmark | `d` | `r` (next region) |
| Next link | `k` | No key: `u` unvisited, `v` visited, or `Tab` |
| Next form field | `f` | `f` |
| Next button | `b` | `b` |
| Next text field | `e` | `e` |
| Next checkbox | `x` | `x` |
| Next combo box | `c` | `c` (also list boxes and tree views) |
| Next radio button | `r` | `a` |
| Next heading of a level | `1` to `6` | `1` to `6` |
| Lists of elements | `Insert+F7` (one dialog for all kinds) | `Insert+F7` links, `Insert+F6` headings, `Insert+F5` form fields |
| Top / end of the page | `Control+Home` / `Control+End` | `Control+Home` / `Control+End` |
| Stop speaking | `Control` | `Control` |
| Back to the previous page (the browser's) | `Alt+Left` | `Alt+Left` |

`Insert+Tab` reports the focused element in both: name, role, state and description.

Say all can talk for a long time: raise `--timeout`, or expect `"status": "timeout"`. A list of
elements is a dialog of its own; close it with `Escape` before the next step.

After the last match, NVDA says "no next heading" and stays; JAWS says "wrapping to top" and moves
to the first one. A walk with a letter key ends at a known name or a count, not at the end
message.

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
| Enter it | `Tab` to a field (switches by itself), `Enter` on a field, or `Insert+Space` (toggles) | `Tab` to a field (switches by itself); `Enter` on a field (not tried) |
| Leave it | `Escape`, or `Insert+Space` (toggles) | `Escape` (says "virtual PC Cursor", German "Virtueller PC Cursor") |
| Leave it by moving | `Tab` to a control that isn't a field (a checkbox, a button) | The same |

- `Enter` also activates or submits, and `Escape` can close a dialog of the page: check what has
  focus before, and what happened after.
- A toggle switches the wrong way if you guessed the mode wrong. Use it only on a sign above, then
  check with one harmless command.
- JAWS has no toggle like NVDA's `Insert+Space`. Don't send `Insert+Space` to JAWS: it starts a
  layered command there. Don't use `Insert+Z` to leave forms mode either: in English JAWS it turns
  the virtual cursor off altogether ("use virtual PC cursor off", letters still reach the page, press
  it again to turn it back on), and in German JAWS it did nothing but type a "z".
- If a letter went into a field, say so, and restore the field or the start state before you go on.
  In a quick check, stop: it must not change anything.
