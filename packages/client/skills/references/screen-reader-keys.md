# Screen reader keys

Chords as `press` (and `walk`) takes them, for the **desktop** keyboard layout with `Insert` as the screen
reader key. A laptop layout or changed key settings differ: ask the user. Taken from the
[NVDA user guide](https://download.nvaccess.org/documentation/userGuide.html) and the
[JAWS keystroke list](https://support.freedomscientific.com/Content/Documents/Manuals/JAWS/Keystrokes.txt).
`CapsLock` also works as the screen reader key if it is set as one in NVDA (not tried
with JAWS). What each screen reader says is in [screen reader phrasing](screen-reader-phrasing.md).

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
| Next table | `t` | `t` |
| Next cell in the row / the column (in a table) | `Control+Alt+Right` / `Control+Alt+Down` | `Control+Alt+Right` / `Control+Alt+Down` |
| Next list | `l` | `l` |
| Next list item | `i` | `i` |
| Find text on the page | `Insert+Control+F` (a dialog: type, `Enter`) | `Insert+Control+F` (the same; many users press `Control+F`, which may open the browser's find instead) |
| Find the next / previous match | `Insert+F3` / `Insert+Shift+F3` | `F3` / `Shift+F3` |
| Main region | No key: `d` to the landmark | `q` |
| Lists of elements | `Insert+F7` (one dialog for all kinds) | `Insert+F7` links, `Insert+F6` headings, `Insert+F5` form fields |
| Top / end of the page | `Control+Home` / `Control+End` | `Control+Home` / `Control+End` |
| Stop speaking | `Control` | `Control` |
| Back to the previous page (the browser's) | `Alt+Left` | `Alt+Left` |

Tried with NVDA in December 2026: `Insert+Control+F`, `l`, `i`, `k` and `2` (German program), `t`, the
table keys and the next-match keys (English program). NVDA's `,` (past the end of a list or table) can't be sent: `press`
has no comma key.

Tried with JAWS in December 2026: all keys of the table in English, except the levels `4` to `6`, and in German
`Insert+T`, `Insert+Tab`, `h`, `r`, `f`, `b`, `u`, `l`, `t`, `g` and `Control+Home`. `v` only answered
"There are no visited links on this page", also after following one in the test browser.

The table keys work only from inside a cell. In a table with a caption, NVDA's `t` stops on the caption,
where they say "Not in a table cell": press `Down` first. JAWS's `t` goes
straight to the first cell.

`Insert+Tab` reports the focused element in both: name, role, state and description.

Say all can talk for a long time: raise `--timeout`, or expect `"status": "timeout"`. A list of
elements is a dialog of its own; close it with `Escape` before the next step.

After the last match, NVDA says "no next heading" and stays; JAWS says "wrapping to top" and moves
to the first one, but says "No more headings at level 1" after a level key and stays if there is only
one heading of that level. A walk with a letter key ends at a known name or a count, not at the end
message.

## Moves

A dossier names how a person gets somewhere as a **move** (`route: …`), never as keys. Turn each move
into the keys above:

| Move | Keys |
|---|---|
| next heading, heading of level n | next heading, or `1` to `6` |
| landmark, region (by name) | next landmark (NVDA `d`, JAWS `r`) until its name; `main` also JAWS `q` |
| table | next table (NVDA: `Down` if it stops on the caption), then table navigation |
| table navigation down a column / along a row | next cell in the column / the row |
| list, list item | next list, next list item. An item that is a link: in NVDA the item key stops on the bullet before it, where `Enter` does nothing; next link (`k`) reaches the link |
| find "text" | find text on the page; in its dialog, type the text one key per `press` call, then `Enter`; next match as needed. See [typing into the find dialog](#typing-into-the-find-dialog) |
| element list (headings, links, form fields) | the list of elements, type the first letters, `Enter` |
| skip link | after the load, `Control` and `Control+Home`, then `Tab`. The reading position may already be on the skip link, so `Tab` can skip it: if it names another link, `Shift+Tab`. Then `Enter` |
| first letter (in a list box, select or combobox) | type the letter with focus in it |
| read on (line by line, or say all) | `Down`, or say all |
| next / previous control (Tab) | `Tab` / `Shift+Tab` |

A move "to the heading 'X'" is done with the next-heading or level key until X is read, counting the
presses; the report gives the count. That is one [`walk`](speech.md) with `--until 'X'`: its `steps`
are the count.

### Typing into the find dialog

The find dialog is the screen reader's own window ("Find", NVDA German "Suchen"), so `fill`
can't reach it, and `press --expect playwright` refuses to send keys to it. Type there only with the user's
yes for this move, given with the plan:

1. Open it with `press … --capture` (no `--expect`) and check that the speech and `window` name the
   find dialog, with its field empty.
2. Type the search text with one `press` call per key (`press p`, `press a`, …; `Space` for a space),
   each without `--expect`, and check after each that `window` is still the find dialog. If it isn't,
   stop: the letters would go to the page as quick keys or text.
3. `press Enter`, then check that the next answer's `window` is the browser again.

It is the one place where a skill types with `press`: it searches, it doesn't enter data.

## Browse mode and focus mode

The single letters above work only in browse mode (JAWS: virtual cursor). In focus mode (JAWS:
forms mode) the keys go to the page: a letter is typed or picks an option, and arrows can change a
value. The screen reader switches by itself when focus reaches a field, and often signals it with a
sound only, which the bridge doesn't capture.

**Signs of focus mode:** `document.activeElement` is a text field, `select`, editable area or a
widget that handles keys itself (combobox, grid, application); a letter appears in the
field or changes a selection instead of moving.

| To | NVDA | JAWS |
|---|---|---|
| Enter it | `Tab` to a field (switches by itself), `Enter` on a field, or `Insert+Space` (toggles) | `Tab` to a field (switches by itself); `Enter` on a field |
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
