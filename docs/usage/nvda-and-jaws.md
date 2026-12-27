# NVDA and JAWS: what differs in tests

Where JAWS speaks, moves or waits differently from NVDA, as the bridge recorded it. Most of it is
why a test that passes with one fails with the other, and what the project's own
[screen reader tests](../../e2e/README.md) do about it. The keys are in
[Screen reader keys](client.md#screen-reader-keys); what a test may assert is in
[Writing robust tests](writing-tests.md); their words are in [What they say](#what-they-say).

**Recorded with:** JAWS 2027 (`2027.2610.428`) and NVDA 2026.3.3 (`2026.3.3.58941`) with their default
settings, the desktop layout, in Chrome 159 (`159.0.8154.109`). The NVDA column is what the project's tests have relied on since they were
written with NVDA; "Not seen" is something no NVDA recording of the project showed. Rows marked *not verified* are expectations from the documentation, not
recordings: record the speech before you rely on them. Other versions, languages and verbosity
settings can differ.

## Why one test rarely passes with both

A simple test can: press `Tab`, then check the name your page sets. The more a test checks beyond that,
the less likely the same steps and expectations hold for both. No setting or pattern removes these reasons:

- **There is no common standard for speech.** The page gives both the same names, roles and states. Each
  screen reader decides what it says of them, in which words and order, and when. So two different
  announcements can both be right.
- **The same step can end in another place.** After the last heading, `h` stays there in NVDA and wraps to
  the first in JAWS. The table key reaches the table in NVDA and its first cell in JAWS. Every later step
  then starts from somewhere else, so a looser text pattern doesn't help ([Keys and moving](#keys-and-moving),
  [Tables](#tables)).
- **Some steps exist in only one of them.** JAWS has no key to switch to forms mode and back, and none for the
  next link.
- **Something said by one can be missing in the other.** JAWS leaves out a group's name in some cases, and NVDA
  doesn't name a landmark in say all. A test that requires it fails with one, and a test that doesn't
  misses a real mistake with the other.
- **They need different waits.** JAWS says its page summary a second time after about 3 s
  ([After a page loads](#after-a-page-loads)).

Patterns loose enough for both also let more mistakes through. So share what is the same and separate the rest:

- **Share** the workflow, the names and texts your page sets, and the checks in the page (focus, `aria-*`,
  the result of an action). Take the keys from [`keys`](client.md#screen-reader-keys).
- **Separate** wording, order, positions and the number of presses: ask `keys.name` and keep one expectation per
  screen reader. Skip a step one of them can't do, and say so in the report.
- **Run the suite once per screen reader**, not with both at the same time: they would both speak and both
  take the keys. A test counts for a screen reader only once it has passed with it.

The sections below list the differences recorded so far.

## What they say

The words each one adds to a page's text (roles, states, containers, positions, help texts), recorded
in Chrome with default verbosity in December 2026. The program language picks them, not the voice or
the page's `lang`. The agent skills read the same files:

| | English | German |
|---|---|---|
| NVDA | [nvda-en.md](../../packages/client/skills/references/phrasing/nvda-en.md) | [nvda-de.md](../../packages/client/skills/references/phrasing/nvda-de.md) |
| JAWS | [jaws-en.md](../../packages/client/skills/references/phrasing/jaws-en.md) | [jaws-de.md](../../packages/client/skills/references/phrasing/jaws-de.md) |

## After a page loads

| | NVDA | JAWS |
|---|---|---|
| Reads the page by itself | Yes, with *Automatic Say All on page load* | No: the title and a page summary ("Page has 4 Regions, 3 headings and 3 links"), then silence |
| Says the summary again | No | **Yes, once more about 2.6 to 3.1 s after the first**, when it has built the page |
| Moves to an element a script focuses right then | Says the element | Says the title (twice) and **not the element**, if it comes before that second summary |

So a test that needs the page's text starts say all itself, and a test that moves on after a load
waits longer than JAWS needs. A pause of 3 s ended right at the edge and made the first control's
test pass or fail from one run to the next, so a page load with JAWS needs a `quietFor` of 4.5 s.
[`gotoAndListen` and `recordNavigation`](client.md#recording-a-page-load) use it when
`speechCaptureScreenReader` is `'jaws'`. Press `Control+Home` and `Tab` to reach the first
control instead of focusing it from a script.

## A link to the current page that a script focuses

NVDA says it like a link reached by `Tab`. JAWS doesn't: it says the title and then not the link,
also well after the second page summary. Recorded on the web UI, 4.6 to 4.8 s after the last
summary:

| Focused | JAWS said after the title |
|---|---|
| "Monitor" in the rail, on the Monitor | Nothing (the title twice) |
| "Settings" in the rail, on Settings | "Link Setup", the next link |
| The "Check" tab, on Setup | "heading level 1 Setup" |
| "Settings" in the rail, on the Monitor (not current) | "Link Settings" |

The cause is unknown. A name check can still pass, as the title holds the page's name. Reach such a
link with keys: `Control+Home`, then `Tab`.

## Asking for the focused link (`Insert+Tab`)

On a link to the current page, JAWS says only its name and role ("Instructions Link"), not "current
page"; recorded right after `Enter` on the link had made it the current one. `Tab` onto a current
link does say it ("Check Current Page Link"). To hear the state, leave the link and come back:
`Shift+Tab`, then `Tab`.

## Reading the page (say all)

| | NVDA | JAWS |
|---|---|---|
| The title | Not seen | Read first ("Monitor Screenreader Speech Capture") |
| The end of a container | "out of list", "out of region" | "list end", "Pages navigation region end", "tool bar end", and a lone "end" at the page's end |
| A landmark's name | Not seen on entering and leaving | On entering ("Sessions region") and on leaving |
| A list's size | "list with 3 items" | "list of 3 items" |
| Parentheses in the text | Spoken | Not spoken |
| A hyphen ("windows-1252") | Spoken | A space: "windows 1252" |
| A long number (a session's id, "10000") | As a number: "number 7" | Digit by digit: "number 1 7 9 7 0 1 5 0 5 1 7 0 3" |
| The word "id" | Not seen | Two letters: "run i D per test run" |
| "login" | Not seen | Two words: "log in test" |
| A comma or full stop | Not seen | Sometimes a space before it: "not reachable , so its settings" |
| A number with its unit ("2px") | Not seen | Apart: "2 px" |
| An option ("--tcp-port") | With its dashes | Without them: "tcp port" |
| "→" | "right arrow" | "rightwards arrow" |
| The end of a named group | Not seen | The name again: "group end Color theme" |

`reviewReading` (`e2e/screenreader/harness/reading.ts`) leaves out the title, the ends of
containers and a landmark's name on entering. The tests' `spoken` pattern
(`e2e/screenreader/harness/patterns.ts`) matches a text with or without its parentheses, a
hyphen as a hyphen or a space, and a number of five or more digits also digit by digit, and allows for the
spaces and dashes above; the
client's `{ words }` needs them as written.

## Keys and moving

| | NVDA | JAWS |
|---|---|---|
| The button key (`b`) and an unavailable button | Lists it ("unavailable") | **Skips it**: with the log empty it went round the three available buttons and never reached "Clear speech". `Tab` reaches it, as it stays in the tab order |
| The first landmark from the top | The second one: at the top NVDA is already in the banner | The banner |
| The main area, reached by the landmark key | With its heading | "main region" alone |
| After the last heading or landmark | Says no name and stays | "wrapping to top", then the first one (backwards "wrapping to bottom", then the last). A level's number key on a page with one heading of that level: "No more headings at level 1." |
| A list box, line by line with `Down` | One line: its name and the selected option | Its name is a line of its own |
| A key for the next link | `k` | None: `u` for an unvisited, `v` for a visited one |
| Switching modes | `Insert+Space` toggles; `Escape` leaves focus mode | No toggle: `Insert+Space` starts a layered command, so never send it. `Insert+Z` turns the virtual cursor off altogether in English JAWS ("use virtual PC cursor off": letters still reach the page) and typed a "z" in German JAWS. `Escape` leaves forms mode ("virtual PC Cursor"), so does `Tab` to a control that isn't a field. The client's `keys` has no `toggleMode` for JAWS |
| `Tab` into a toolbar | Switches to focus mode: `Control+Home` and say all then say nothing. `Escape` leaves it | Switches to forms mode after a press of its button: `Control+Home` says nothing and say all only the button, until `Escape` |
| `Tab` into a group | Says the group's name first | Says it when focus comes **from a control of the page** ("Log actions Tool bar" from the sessions list). From a heading the virtual cursor is on, where nothing has the focus, only the title and the button ("Add marker Button"), and from the "Appearance" landmark only the checked radio button, not "Color theme" |

## The lists of elements

| | NVDA | JAWS |
|---|---|---|
| Open | `Insert+F7`, one dialog for every kind (`Alt+K`, `Alt+B`) | `Insert+F7` links, `Insert+F5` form fields (the buttons among them) |
| An item | "Stop; unavailable  4 of 4  level 0" | "Current Page Monitor", then "1 of 3"; the form fields list says "Collapse sessions Button", "1 of 6" |
| States | After the name | The current page's link says "Current Page" first. In the form fields list they come after the name: "News check box checked", "Bold Button Pressed", "Stop Button Unavailable". Neither list says "collapsed" |
| After the last item | | Silent |

The project's tests name the links in order, none more, and the buttons among the form fields, and
leave the states unasserted under JAWS.

## Dialogs

JAWS announces a dialog that opens with its title and "Modal dialog", then the focused element ("Add a
marker Modal dialog", "Label Edit"). Recorded in December 2026 in 100 of 100 openings: 20 each of a native
`<dialog>` and an `md-dialog`, both with a field and with only buttons, and 20 of "Add a marker" in the web
UI. The help texts and states after the title came in a changing order, so don't assert their order.

The web UI's questions are alert dialogs. JAWS announced them in 40 of 40 openings, and after confirming it said
the new focus and then the message that the action is done ("Speech cleared.") in 40 of 40. That was
[without a Playwright trace](writing-tests.md#avoid-flaky-runs). With one, "Clear speech?" sometimes opened
silently, and after confirming JAWS sometimes named the dialog's button, which was gone. Older recordings of
both ([#1022](https://github.com/TimoSto/screenreader-speech-capture/issues/1022),
[#1062](https://github.com/TimoSto/screenreader-speech-capture/issues/1062)) don't say whether a trace was
recorded. NVDA said the new focus and then "Speech cleared." in 10 of 10 confirmed "Clear speech?" dialogs,
without a trace.

## Choosing an option

After `Enter` on an option of a list box, NVDA says "selected". JAWS says only the key ("Enter"),
although it said "Not Selected" when the arrow reached the option, so a JAWS user hears no
confirmation. The project's tests assert the word for NVDA only (`e2e/screenreader/harness/chosen.ts`)
and the state in the page for both.

## Tables

NVDA says "Speech table" and then the table's description (`aria-describedby`). JAWS says "table
with N columns and M rows", the name and the description. Its table key lands on the first cell and says
that too ("Column 1, Row 1", "RECEIVED"); with NVDA the description and the cells come with the next presses
of `Down`. In say all, JAWS says the description twice: before the table ("Summary") and in it.

## Adding to this page

A new difference needs a recording, not a guess: the speech of the step on the bridge (the
transcript the fixture attaches, or `GET /api/v1/speech?session=<id>`), with the version of the
screen reader. Link a test or helper that handles it, so the page stays the one home of the fact.
