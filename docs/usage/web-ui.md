# Web UI

The web UI served by the bridge, for people watching what the screen reader says and configuring the bridge.

What you can do with it today:

- **[Monitor](#live-log):** read the speech live, with markers for keys and clicks, in
  [sessions](#context-pane) you start, end and look at again; clear or delete what was recorded
- **[Settings](#settings):** the color theme, the TCP port, the text encoding, the speech buffer size, the
  Playwright server and its version, and the log level
- **[Setup](#setup):** the status of the setup, a speech test and the setup instructions

Parts marked *(planned)*, such as the status panel and [Actions](#actions), don't exist yet.

The bridge serves the web UI at `http://<vm>:5151/ui/` (`/` leads there), with three pages:
**Monitor** (`/ui/`), **Settings** (`/ui/settings`) and **Setup** (`/ui/setup`). It is for
**people**: watching what the screen reader says while a test or an agent runs, exploring a page by
hand, and setting up the VM. Tests and agents use the API, the client or the CLI instead. The UI uses
only the public HTTP API (see [the web UI](../implementation/architecture.md#the-web-ui-a-sveltekit-bff)),
so it can do nothing a client can't.

## Layout

The **Monitor** page has four areas:

- **Header**, across the top: the name "Screenreader Speech Capture" with the bridge's version at the
  left (left out while the bridge hasn't answered yet), the [status chips](#status) at the right.
- **Navigation rail**, down the left edge below the header: the links to the three pages and, at the
  bottom, to the accessibility statement.
- **[Context pane](#context-pane)**, next to the rail: the sessions.
- **[Live log](#live-log)**, to the right of the pane: the speech of the selected session. It takes
  the rest of the width.

In a small window, or with high browser zoom (less than 800 CSS pixels wide or 500 high), the areas
stack in the same order and the page scrolls: the navigation is a bar under the header, the sessions
are above the log, and the log still scrolls by itself.

The header and the navigation rail are on every page. Settings and Setup are separate pages. An
address no page has shows **Page not found** (HTTP 404) with a link back to Monitor; any other error
shows its message there the same way. An
actions panel below the live log, and a context pane on every page that collapses into a toggle on
narrow screens, are *(planned, [Later](../ROADMAP.md#later))*.

## Status

**Status chips** in the header of every page show the Playwright server with
their versions. An icon shows the state: a check mark in a circle for `running`, an empty circle for
`starting`, a warning triangle for `crashed` or `failed`, which also turn the chip amber. A service that is
disabled has no chip. In a [small window](#layout) a chip is only its icon, with the text as its
tooltip. When the bridge doesn't answer, a red **Bridge unreachable** chip with a crossed-out cloud and a
refresh button take their place. A screen reader reads the state with the chips; after a refresh
it hears the result ("Bridge still unreachable." or "Bridge connected."), and the focus stays in the
status when the button goes away. The TCP state, native input and the current session in the header
are *(planned, [Later](../ROADMAP.md#later))*.

Selecting the status chips opens the **status panel** *(planned, [Later](../ROADMAP.md#later))* with everything from
[`GET /api/v1/status`](http-api.md#endpoints):

- bridge version, API version and state,
- TCP listener (host, port, encoding) and each open connection with its voice and connect time,
- buffer fill (`size` / `maxEntries`, `firstSeq`–`lastSeq`),
- Playwright server: state, version, port, restarts, last exit code,
- native input: whether the last action was refused with `INPUT_DISABLED`,
- the current session and the number of sessions.

The UI reads `GET /api/v1/status` once on load, and again when you click the refresh button shown
while the bridge is unreachable; it does not poll. It needs no endpoint of its own.

## Context pane

Lists the [sessions](speech-capture.md#sessions) still in the buffer, so you can tell test runs
and agent tasks apart.

- Sessions are listed newest first (grouping by `run` is *(planned, [Later](../ROADMAP.md#later))*). Each shows its name, then
  run, duration, number of entries and, last, its number (the `id`, which is long). The current
  session has a "live" badge. A session with an [error marker](#live-log) (a failed test) shows an
  error icon and "failed" in that line, and a screen reader hears "failed" after its name. A screen reader
  doesn't hear its duration and number of entries, nor the number of **Records outside sessions**
  while no session is running: they keep changing, and it would read the focused row again each time
  (and record that, too).
- **Records outside sessions** lists the entries with `sessionId: null`. An **All** entry (the whole
  buffer) is *(planned, [Later](../ROADMAP.md#later))*.
- **Selecting** a session shows only its entries in the live log, and the URL keeps the selection
  (`?session=7`), so it can be shared or bookmarked.
- **Following:** while nothing is selected, the pane follows the current session, also one another
  client starts (it reads the list every 3 s), and shows **Records outside sessions** while none is
  current. Selecting a row, the current session's too, keeps it, as does starting a session here.
  The **Monitor** link of the navigation rail follows again.
- **Start a session** (the play button) starts a session with a name you enter
  (`POST /api/v1/sessions`), for exploring a page by hand. **End session** asks about the current one and ends only that session: if another
  one becomes current meanwhile, or it ends elsewhere, the dialog closes.
  Starting here never ends a session: if another client starts one while the start dialog is open,
  the dialog says so and keeps what you typed, and **Start** works again once the list shows that the session has ended.
  The bridge refuses a start that comes before the list shows the other session
  (`"replace": false`).
- **Clear all speech** (the sweep icon) asks first, then wipes all speech and all ended sessions
  (`DELETE /api/v1/speech`); the current session keeps running, empty. It is disabled while the
  buffer holds no speech, in a session or outside any. Tests and agents don't need it: they start
  sessions.
- The **collapse** button shrinks the pane to a narrow strip (in a small window, a low bar) with only the start/end button (the
  clear button is hidden then), and gives the room to the log. The browser remembers the choice.
- The list is one Tab stop: the arrow keys move through it, **Home** and **End** go to its first and
  last row, and Space or Enter selects.
- A session whose entries all left the capped buffer disappears from the list.
- While the list can't be read, the pane says "The bridge is not reachable." and keeps the last
  list it read.

## Live log

The main area. It shows the entries of the selected session, oldest first, newest at the bottom.

- The heading is `<session name> #<session id>`, or "Records outside sessions" for the speech
  outside any session.
- Each row shows when it arrived (`receivedAt`, `hh:mm:ss.mmm`), the text, and its `seq`. A marker
  entry (added through the API) is a row with a bookmark pill. An error marker (`level: "error"`,
  such as the one the Playwright fixture puts after a [failed test](client.md#sessions-and-the-transcript))
  has a red pill with an error icon, and a screen reader hears "Error marker:" instead of "Marker:". A row that just arrived is tinted
  briefly. The `seq` column is out of sight when the log is narrow; a screen reader still
  reads it. Hovering the "?" in its header
  explains the number (see the [data model](http-api.md#data-model)); a screen reader reads the
  same text as the table's description.
- **The current session and "Records outside sessions"** show what is in the buffer, then follow new
  speech over SSE (`GET /api/v1/speech/stream`, through the UI's own relay). A dropped connection
  shows "Connection lost, reconnecting…", which a screen reader announces, and the browser resumes with `Last-Event-ID`, so nothing
  is missed or shown twice. A clear by another client during the drop is not replayed, so its rows
  stay until the log is opened again. Once it is back, "Connected again." is announced, and goes away after a
  few seconds. If the stream is refused with an error, the browser doesn't try again:
  the log says "The speech could not be loaded." **Try again** loads it anew.
- **While the log loads**, an empty one says "Loading the speech…".
- **An ended session** can't get new entries, so it is read once with `GET /api/v1/speech?session=<id>`
  (in pages of 1000) and no stream is opened. If its entries all left the buffer, the log says so.
  A session that ends while it is shown keeps its rows: its last entries are read the same way, and
  the stream is closed.
- **Follow** scrolls to new entries automatically. Scrolling up pauses it, and a "Jump to latest"
  button resumes it; the button then goes away, and the focus goes to the log.
- **Pause log** (the pause button in the log's header, while speech can still arrive) keeps the rows as they
  are, to read them in peace. The button becomes **Resume log**, with a play icon, and the footer counts the
  entries that arrive meanwhile; resuming shows them. A session that starts doesn't replace a paused log.
  Choosing another session, clearing the speech or loading the page again ends the pause. When the button
  goes away while it has the focus, because the session has ended, the focus goes to the log's heading.
- The log keeps the newest 5000 rows of the selected scope, and says above them when older ones are
  left out.
- **Add marker** (the bookmark button in the log's header) asks for a label and inserts a marker row
  (`POST /api/v1/markers`). The bridge files a marker under the current session, or outside any
  session when none is current, so the button is only shown in the current session and in "Records
  outside sessions" while no session is current. It is hidden in an ended session, and in "Records
  outside sessions" while a session is live.
- **Clear speech** (the sweep button next to it, in the current session and in "Records outside
  sessions") asks to confirm, then removes that scope's entries and markers from the bridge
  (`DELETE /api/v1/speech?session=<id|none>`, see [Sessions](speech-capture.md#sessions)). The
  session keeps running, now empty, and the table follows the bridge's `clear` event. The button is disabled while
  the log is empty, and is not shown in an ended session (delete it instead).
- **Delete session** (the bin button in the log's header, only in an ended session) asks to confirm,
  then removes the session and its speech from the bridge (`DELETE /api/v1/sessions?session=<id>`,
  see [Sessions](speech-capture.md#sessions)) and selects the next older session, or the next newer
  one. With none left, the pane follows the current session, or shows "Records outside sessions".
  The current session and "Records outside sessions" have no delete button.
- An open dialog closes without doing anything when its button disappears from the log. **Clear
  speech** and **Delete session** also close when the log switches to another scope, for example
  while following the current session, so a confirmation never hits another one.
- When **Clear speech** leaves its button disabled, or **Delete session** takes its button away
  with the session, the focus goes to the log's heading, which says which log is shown, instead of
  falling to the page. After **Cancel** it goes back to the button. **Clear all speech** does the
  same with the "Sessions" heading.
- About half a second after such a dialog has closed, a screen reader hears that it is done: "Speech cleared.",
  "All speech cleared.", "Session deleted." or "Session ended."
  ([why](../implementation/decisions.md#a-confirmed-question-says-that-it-is-done)). The message isn't
  shown, and is gone after five seconds. On the bridge's own machine it is recorded once, like the rest of what
  the screen reader says there, so a log that was just cleared then holds it.
- A dialog's last button is **Cancel**, after the confirm button. A dialog that only asks a question
  opens with the focus on it ([why](../implementation/decisions.md#cancel-is-a-dialogs-last-button)).
- While a confirmed action runs (its buttons look unavailable after half a second), **Cancel**, Escape and a click outside don't close its dialog,
  since the action can't be called off. It still closes when its question no longer applies. A
  request that gets no answer is given up after 30 seconds, and the dialog says so; the action may
  still have happened.
- A confirmed dialog closes with an animation and still takes keys meanwhile. It keeps its text until it is
  gone and ignores a second confirmation, which would otherwise hit what the page shows by then, such as the
  session next to a deleted one.

Planned, not implemented yet *(planned, [Later](../ROADMAP.md#later))*:

- **Search / filter** by text (substring or regex) and by voice. Markers can be hidden.
- **Copy** the visible text, or **export** it (the selected session, or all) as JSON / JSONL /
  plain text.
- The gap to the previous entry and a `voice` / `connectionId` badge when there are several voices.

A log shows a dashed **gap row** ("Entries missing here") where the bridge reported
`truncated`: entries dropped from a full buffer, or lost to a bridge restart while the
connection was down. It stands above the first row when the log's first entries are gone. The rows
above it stay; the ones the bridge no longer has are not shown.

## Settings

The page is one pane, like the speech log, with a section per topic (its "Settings" heading is for
screen readers only). Appearance is kept in the browser and applies at once; every other setting is
saved on the bridge and applies when the bridge is restarted.

### Bridge settings

Each section is a form of its own: **Save** (or Enter in a field) saves what changed in that
section with one `PUT /api/v1/config`, **Revert** puts the saved values back. Nothing is saved by
itself. If one value is refused in the browser, nothing is saved and the focus moves to its field,
which a screen reader reads with the error.
An error from the bridge is shown under the form, and what was typed stays.

- After a save the form says "Saved." and, if something waits, to restart the bridge. What was typed
  while the save ran stays in its field, still to be saved.
- A saved setting that isn't in use yet is marked on its field: "Restart pending, in use: …".
- While anything waits, a box at the top lists every such change with what to know before the
  restart, also settings saved through the API that have no field here (shown by their dotted path).
  A restart empties the recorded speech and sessions ([Operations](operations.md#restarting-the-bridge)).
  **Check again** reads the settings and the status again after the restart; the page doesn't poll.
  All of this survives a reload: the page compares `GET /config` with `GET /config?view=saved`.
- A setting a flag or variable sets (`--tcp-port`, `GET /config/overrides`) wins over the config file
  on every start, so the page shows it as text: the value **in use** and what sets it. A value saved
  through the API meanwhile isn't shown, and no restart is asked for.
- If the settings can't be read, one message with **Try again** takes the place of these sections.
  When they can be read again, the focus goes to the first section's heading; when not, it stays on
  **Try again**.

### Appearance

The **Color theme** is a radio group: light, dark, high contrast and dark high contrast (black text on
white, or white on black, with 2px outlines and a thicker focus ring). The choice applies at once and is
kept in this browser's `localStorage`; the bridge doesn't know about it. The UI starts light and ignores
the system's `prefers-color-scheme`.

A Windows contrast theme replaces the colors of all four: areas then have outlines, and the current page
and tab are filled with the contrast theme's highlight color.

### Speech capture

- **TCP port:** the port the [socket voice](vm-setup.md#socket-voice-setup) sends to (default 4449), a
  whole number from 1 to 65535. The voice on the VM has its port built in, so after a change add a
  voice for the new port (`text-to-socket-engine-add-voice`) and select it.
- **Text encoding:** the code page the voice sends, the VM's ANSI code page
  ([Wire format](speech-capture.md#wire-format)): a list of the Windows code pages and UTF-8. Another
  label saved elsewhere (such as `cp1252`) is shown and kept.
- **Speech buffer size:** how many entries the [buffer](speech-capture.md#buffer) keeps (default
  10 000), a whole number from 1 to 1 000 000.

### Playwright

- **Playwright server:** a checkbox for [the server](playwright-server.md) tests connect to
  (`playwright.enabled`, on by default). While it is off, tests can't use a browser on the VM.
- **Playwright version** of the [Playwright server](playwright-server.md#version): an exact version like
  `1.66.1`, or empty for the bundled one (`null`). Its number is under the field while the bundled one
  runs. Whether the version exists is only found out on the next start: the service then fails.

### Bridge log

- **Log level** of the [bridge log](operations.md#logging) (`log.level`, default `info`). At `debug`
  the file also gets everything the screen reader says.

### Settings without a field

The rest of the [configuration](configuration.md) is set with a flag, a variable or the config file.
`http.host`, `http.port`, `http.allowedHosts` and `tcp.host` could cut people off from the UI or
weaken its protection ([why](../implementation/decisions.md#the-settings-page-saves-by-section-and-leaves-access-settings-out));
`log.consoleSpeech` can start a speech feedback loop; the port of the Playwright server,
`log.file` and `tcp.maxLineBytes` are rarely needed.

### Service state *(planned, [Later](../ROADMAP.md#later))*

The state and version of the Playwright server (from `status`) in its section. It is
turned on and off with its checkbox; there are no start / stop buttons.

## Setup

Two tabs, each a page of its own:

- **Check** (`/ui/setup`): is the VM set up? The [status](#status-1) the bridge knows and a
  [speech test](#speech-test).
- **Instructions** (`/ui/setup/instructions`): the [steps](#instructions) to get there.

Links to these docs open them on GitHub, as of the bridge's release (`main` for a preview or a
development build). Leaving the Check tab stops a running speech test.

### Status

One row each, read when the page opens and again with **Check again** (the page doesn't poll):

| Row | Warning when |
|---|---|
| Speech listener, with the port and encoding | the bridge doesn't listen |
| Voice connected, with the number of connections and the voices | never: the voice only [connects with its first words](speech-capture.md#wire-format) |
| Native input and Window focus | not available, with the reason |
| Playwright server | crashed or failed (starting and off are not warnings) |

A row that isn't fine links to what helps: the screen reader steps under [Instructions](#instructions),
or the docs. The library behind native input
([robotjs](https://github.com/jitsi/robotjs)) and window focus
([koffi](https://github.com/Koromix/koffi)) is named with a link to its repository.

### Speech test

- **Listen** waits 30 s for new speech, in any session or outside one. Make the screen reader speak,
  for example with a key press. It adds nothing to the recording.
- **Send Insert+T** (read the window title) sends the keys to the foreground window of the VM with
  [native input](native-input.md) and
  [captures the speech they cause](native-input.md#capturing-the-speech-an-input-causes): it waits
  5 s for the first words and shows them once a second passes without speech (after 10 s at the
  latest). While a session is running it asks first, because the speech lands in that session. It also asks
  when the bridge doesn't answer whether one is.
  The button is off when native input isn't available.
- **Stop** ends the test and drops what it collected.

When speech arrives, the test collects up to five entries, until a second passes without speech. Only
then, when it no longer listens, does the page say that speech arrived and list the entries. Wrong characters mean the wrong [text encoding](#speech-capture). When nothing
arrives after **Listen**, check the [selected voice](#instructions), its port and, with JAWS,
[language detection](vm-setup.md#jaws-language-detection). When nothing arrives after
**Send Insert+T** but **Listen** works, the keys don't reach the screen reader.

Keys still waiting for the session check are not sent once you leave the page or choose **Listen**.

Opened on the VM itself, the screen reader reads this page too, and that speech can pass the test. The
progress ("Listening…", a lost connection) is therefore shown but not announced there. The
list can be read with the screen reader, and reading it adds nothing to it, though the bridge still
records that speech. With the socket voice selected you hear nothing: use braille, or
[get an audible voice back](vm-setup.md#getting-an-audible-voice-back). The result stays until you leave
the page or start another test.

### Instructions

The short steps of [VM setup](vm-setup.md), filled with the bridge's values. Each command has a
**Copy** button, which says "Copied." (or how to copy by hand) every time it is used. Long, rare and
one-off topics are links to the docs.

- **Socket voice:** installing and registering it. If the bridge listens somewhere the default voice
  doesn't send to (`tcp.port`, `tcp.host`), also the command that adds a voice for it.
- **Screen reader:** selecting that voice in NVDA or JAWS, which makes the screen reader silent.
- **Test machine:** the [client's bridge URL](client.md#bridge-url), the test packages with the
  bridge's [Playwright version](playwright-server.md#version), the agent's global CLI install, the
  agent's Playwright install and the [skills](agents.md#agent-skills) plugin commands. A service that is off points to
  [Settings](#playwright) instead. The URL is the page's own address. Opened as `localhost`
  or another loopback address, it is the bridge's own host (the address `http.host` names, or the
  machine's first external IPv4 address for a wildcard, `localhost` if there is none) and HTTP port;
  `<vm-ip>` to fill in only remains while the host is unknown. Opened on
  the VM, the page also shows the [firewall](vm-setup.md#firewall) command, with the test machine's
  address to fill in, and it warns when `http.host` keeps other machines out.
- **Update the bridge:** the command that [updates it](vm-setup.md#updating-the-bridge) to the newest
  version.

## Accessibility of the UI itself

What this means for you, including the known limitations, is in the
[Accessibility statement](../../ACCESSIBILITY.md). The navigation rail links to it.

- The UI must itself be usable with a keyboard and a screen reader (landmarks, headings, labelled
  controls, visible focus). Each page's level 1 heading names it (on **Monitor** only for screen
  readers), followed by level 2 headings: on Monitor the context pane's and the live log's. The
  context pane is a labelled region with a list of sessions. The actions panel is to be a labelled
  region too *(planned, [Later](../ROADMAP.md#later))*.
- Each page has a title of its own (`Monitor · Screenreader Speech Capture`), so a screen
  reader announces the change to another page.
- **No feedback loop:** if the UI is open *on the VM*, the screen reader would read new log rows,
  that speech would be recorded, and so on. `aria-live="off"` alone doesn't stop that (a screen
  reader still reads changes in a focused region), so the bridge tells the UI when the page is
  requested from its own machine (a loopback address or one of its own network addresses, such as `http://192.168.x.y:5151/ui/` opened on the VM) and the UI then hides the rows of a live log from the
  accessibility tree (`aria-hidden`) and shows a warning banner above the log. The log itself stays
  focusable, as an application, so the keyboard can scroll it. A [paused](#live-log) log and that of an
  ended session get no new rows, so they can be read there too; with the socket voice selected, that
  reading is still recorded, in the current session or outside sessions. Opened from another
  machine its rows are readable. The log is never a live region. A setting that turns
  announcements on for those people *(planned, [Later](../ROADMAP.md#later))*.
- Choosing a page in the navigation rail, or a tab of Setup, keeps the focus on its link; the
  screen reader says the new page's title. The link to the page already shown says that it is the current page
  (`Settings, current page`) instead of loading the page again.
- A link to another site opens in a new tab, so a running check stays. It shows an icon for that (except
  the one in the navigation rail), and its name ends with "(opens in new tab)" for screen readers.
- A dialog that only asks (Clear speech, Delete session, End session, Clear all, sending keys) is
  an alert dialog, so the screen reader reads the question when it opens
  ([JAWS not always](nvda-and-jaws.md#dialogs)).
- In a dialog, Enter in a text field confirms it, as **Save** or Enter does in Settings. A field
  says its label and help, but not its character counter (`0 / 1000`), which is only for the eye.
- Best practice: open the UI from your own machine, not in the VM's desktop session, so it doesn't
  steal focus from the browser under test (see the note under [Actions](#actions)).

## Actions

*(planned, [Later](../ROADMAP.md#later))*

The actions panel sends [native input](native-input.md) through the bridge, the same as
`press` and `click` in the CLI. It shows the reason when the bridge answers `INPUT_DISABLED`.

- **Keys:** a field for one chord (`Insert+T`) or a sequence separated by spaces (`h h Insert+Down`),
  with the delay between keys (`delayMs`). Sent with `POST /api/v1/input/keys`. Invalid key names
  are shown next to the field (`INVALID_REQUEST`, `details.field`).
- **Presets:** buttons for common screen reader commands: read title (`Insert+T`), next heading
  (`h`), next link (`k`), elements list (`Insert+F7`), say all (`Insert+Down`). The labels name the NVDA / JAWS command, not only the keys.
- **Click:** x / y in physical screen pixels and the button, sent with `POST /api/v1/input/click`.
  This makes a window the foreground window. The UI can't find the browser window under test by
  itself; tests use the client's `setFocus(page)` for that.
- **Send after n seconds** (0–10 s, default 0): sends the input later, with a countdown.
- The bridge [marks every input](native-input.md#markers-in-the-speech-log), so the log shows where
  its speech starts.
- The last few actions are listed and can be sent again.

> Native input goes to the **foreground window** of the VM. If the UI is open in a browser *on the
> VM*, clicking a button makes the UI that window, and the keys go to the UI. So use the actions
> panel from your own machine. On the VM, use **send after n seconds** and switch to the window
> under test in the meantime.
