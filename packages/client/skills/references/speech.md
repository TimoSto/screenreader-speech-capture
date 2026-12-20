# Pressing keys and reading speech

Read this before the first step. `client` is short for `screenreader-speech-capture-client`.

Pick the pattern by what the step does, and give each marker a new label. The report cites each
entry's `seq`.

**Move or read** (`Tab`, `Shift+Tab`, arrows, screen reader commands):

```bash
screenreader-speech-capture-client press Tab --expect playwright --capture --json
# → {"status": "silent", "entries": [{"seq": 4712, "text": "Email, edit, required", …}],
#    "window": {"title": "Sign up - Google Chrome", "pid": 4242}, …}
```

One call presses the keys and returns the speech they caused, without earlier speech. `status` is
`silent` (spoke, then paused; exit `0`), `no-speech` (nothing within `--first-within`, default
2000 ms; `entries` is empty; **also exit `0`**) or `timeout` (speech didn't pause before
`--timeout`, default 10000 ms; exit `1`; `entries` holds what was said). Several arguments are a
sequence (`press h h Insert+Down`), one argument with `+` a chord.
[Check the window](focus.md#check-the-window) before you judge the speech.

**Walk** (one movement key again and again: to a heading, through the landmarks, `Tab` to a
control). One call instead of a `press` per key:

```bash
screenreader-speech-capture-client walk h --until 'Payment' --words --max 15 --expect playwright --json
# → {"walked": true, "steps": [{"text": "Delivery, heading, level 2", "startSeq": 4730, …},
#    {"text": "Payment, heading, level 2", "startSeq": 4733, …}]}
```

Each step is one press with its speech: judge and cite it like a `press` capture. The walk ends at
the first step that says `--until` (case ignored; `--words` for whole words, `--regex`), or after
`--max` presses. `"walked": false` with exit `1` means it stopped before that: `failure` is `silent`,
`timeout` or `end-not-reached`, and `steps` holds what was heard until then
([when a step fails](when-a-step-fails.md)).

- **Movement keys only.** Never walk `Enter`, `Space`, `Escape`, a key that deletes or pastes, or
  anything else that acts: those are one `press` each, with a marker.
- **Letter keys only in browse mode** (JAWS: virtual cursor). In focus mode a walk types its letter
  again and again: [browse mode and focus mode](screen-reader-keys.md#browse-mode-and-focus-mode).
- **Always `--expect playwright`**: it checks the window before every key.
- A walk can't tell that it wrapped around or left the page for the browser's own controls: read the
  steps before you go on, and keep `--max` small near a control that must not be reached.

**Activate** (`Enter`, `Space`, `Escape`), or any key whose announcement may come late (a server
error, a toast, a page load). Mark first, so you can read again without pressing again:

```bash
screenreader-speech-capture-client mark step-4
screenreader-speech-capture-client press Enter --expect playwright --capture --json   # the immediate speech
screenreader-speech-capture-client wait 'saved' --since mark:step-4 --normalize --timeout 15000 --json   # the expected announcement
screenreader-speech-capture-client wait-silence --json                     # let the rest finish; exit 1 = speech didn't pause
screenreader-speech-capture-client speech --since mark:step-4 --json       # everything the step said: judge this
```

Before `Enter` or `Space`, make sure the last capture or `document.activeElement` shows the
control you mean, above all near an action that must never be triggered. In browse mode they can
disagree: quick keys move the screen reader's reading position, which `Enter` acts on, but not always
the page's focus, which `Tab` goes on from. Near such an action, reach the control with `Tab` so both
name it.

**Type text** (the Playwright CLI; also for setting up a state). Reach the field with `press Tab`,
then `fill <ref> '<text>'` that same field ([using the browser](browser.md)), without `--submit`:
`Enter` is a step of its own.

```bash
screenreader-speech-capture-client mark step-3                             # before the action: fill doesn't go through the client
# … fill …
screenreader-speech-capture-client wait-silence --since mark:step-3 --first-within 5000 --json
screenreader-speech-capture-client speech --since mark:step-3 --json
```

**Late speech is not silence.** A capture ends at the first pause (500 ms), so missing speech
right after an action proves nothing yet. Before you call anything missing:

- **You know the text:** `wait '<text>' --since mark:<label> --timeout <ms>`. It returns only the
  matching entry, so judge the step from `speech --since`. Without `--since` it can match an earlier
  step's speech: always pass it.
- **You don't know the text:** `wait-silence --since mark:<label>` (or the capture's `startSeq`)
  with a `--first-within` longer than the delay seen in the rehearsal, so it waits for speech first;
  then `speech --since`. Check `status`: `no-speech` exits `0`.
- **A second announcement after an early one:** any speech counts as the first (typing echo, a
  button's name), so also raise `--quiet-for`.
- **A slow step:** raise `--first-within` / `--quiet-for` on its capture too.
- **Never proof of silence:** a bare `wait-silence` (it returns after 500 ms of quiet from its call,
  even if nothing was spoken), or a wait that exits `2` (it couldn't reach the bridge).

**After a page load**, the screen reader may read the whole page, which can leave the browse mode
position at its end: the next letter or arrow then finds nothing or repeats the last line. Judge the
load first, then press `Control` to stop the speech and `Control+Home` to start from the top.

**Speech starting with "Claude needs you"** is this plugin's desktop notification, if you run on the same
machine as the screen reader. It isn't the page's speech: don't judge it.

**The keyboard is part of the test.** Don't operate a control under test with the Playwright CLI's
`click` or `press`: a `div` with only a click handler works that way and fails every keyboard
user. If the keyboard can't reach or activate a control, the step fails. You may then click it to
reach the next step; say so in the report.
