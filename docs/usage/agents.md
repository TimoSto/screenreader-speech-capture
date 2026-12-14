# Agents

How AI agents use the bridge: the CLI, the agent skills and Playwright MCP.

> **Partly planned.** The CLI loop, native input and Playwright MCP work today. `install-skill` and the subagents come with [M6](../ROADMAP.md#m6-agents-).

Flows: [Agents](flows/agents.md).

## Setup

On the agent's machine, with the [VM set up](vm-setup.md#checklist):

1. Install the CLI globally, pinned (the agent skills need the global install), and store the
   bridge's URL ([Running the CLI](client.md#running-the-cli),
   [Bridge URL](client.md#bridge-url)):

   ```bash
   npm i -g @screenreader-speech-capture/client@<version>
   screenreader-speech-capture-client config set url http://<vm-ip>:5151
   ```

2. Register the bridge's [Playwright MCP](playwright-mcp.md#playwright-mcp) with the agent's MCP
   client. In Claude Code (this project only; `--scope user` for all):

   ```bash
   claude mcp add --transport http playwright-vm http://<vm-ip>:5151/playwright-mcp
   ```

3. Optional: install the [agent skills](#agent-skill).
4. Restart the agent's session, then run the [preflight](#preflight).

## Preflight

Before the first step, make sure the setup can work, so silence later means something about the
page, not about the VM ([flow](flows/agents.md#preflight)):

```bash
screenreader-speech-capture-client status --wait-ready --json   # exit 1: not ready in time
```

Stop and report instead of auditing when the answer shows one of these:

| Field | Must be | Otherwise |
|---|---|---|
| `input.native.available` | `true` | No `press`: no keyboard operation or screen reader commands; `reason` says why ([Native input](native-input.md#capturing-the-speech-an-input-causes)). |
| `mcp.state` | `running` | Playwright MCP is disabled, restarting after a crash, or failed; `mcp.lastError` says why, if it's there ([Operations](operations.md#child-service-crashes)). |

[`ready` only means that startup finished](operations.md#startup), so check these fields.
`input.focus.available: false` alone is no reason to stop: use the click fallback
(`focus --script` / `--geometry`, [Commands](client-cli.md#commands)). Don't judge `tcp.connections`
yet: the socket voice [connects with its first words](speech-capture.md#wire-format), so it can be
empty on a healthy VM.

The agent's MCP tools must come from the bridge's Playwright MCP: the server's URL is the bridge
URL plus [`/playwright-mcp`](playwright-mcp.md#playwright-mcp). Any other Playwright MCP offers the
same tool names but drives a browser the screen reader may never read.

Then prove the whole chain once, after MCP opened a page (`about:blank` will do): `focus`, then
`press Insert+T --capture --json` (read the window title, in NVDA and JAWS). It must answer
`"status": "silent"` with the browser's title in `entries`. On `"status": "no-speech"`, read
`status` again: if `tcp.connections` is still empty, the screen reader isn't running or doesn't
speak through the socket voice ([Troubleshooting](troubleshooting.md#speech)), so stop and report.

## Agent loop

Agents operate the page with native keys (the CLI's `press`), set it up, type text and inspect it
through [Playwright MCP](playwright-mcp.md#playwright-mcp), and read speech through the
[CLI](client-cli.md), installed once per machine ([Running the CLI](client.md#running-the-cli)).
A typical loop:

```bash
npm i -g @screenreader-speech-capture/client@<version>                       # once per machine
screenreader-speech-capture-client config set url http://my-test-vm:5151   # once per user
screenreader-speech-capture-client config set output json                   # once per user: always JSON
screenreader-speech-capture-client session start "audit checkout page"      # once per task

# Before the first native key, and again after anything that could steal focus
# (a new window, a popup): bring the MCP browser to the foreground (after MCP opened a page) …
screenreader-speech-capture-client focus
# … then select the current tab through Playwright MCP (browser_tabs, action "select"):
# `focus` alone doesn't put keyboard focus into the page.
# Check it (NVDA; not verified with JAWS): the speech must name the page or an element of it, not
# the browser's menu, toolbar, tabs or address bar.
screenreader-speech-capture-client press Insert+Tab --capture --settle 500 --json

# A keyboard operation or a screen reader command: one call presses the key and prints what it caused.
# --expect mcp: only if the MCP browser is in front.
screenreader-speech-capture-client press Tab --expect mcp --capture --json    # → judge the entries
screenreader-speech-capture-client press h --expect mcp --capture --json
```

The second pattern, for a key that activates something or whose announcement may come late (a
status message, an error, a page load): mark first, so the speech can be read again without
pressing again.

```bash
screenreader-speech-capture-client mark save
screenreader-speech-capture-client press Enter --capture --json
screenreader-speech-capture-client wait "Saved" --since mark:save --timeout 15s --json   # exit 1: {"status": "timeout", "entries": […]}
screenreader-speech-capture-client wait-silence
screenreader-speech-capture-client speech --since mark:save --json   # → judge the whole step
```

The third, for typing text: an action through Playwright MCP runs in another process, so mark where
the step starts. Reach the field with `press Tab` first.

```bash
screenreader-speech-capture-client mark step-3
# … type into the focused field through Playwright MCP …
screenreader-speech-capture-client wait-silence --since mark:step-3 --first-within 5s --json   # "silent" or "no-speech"
screenreader-speech-capture-client speech --since mark:step-3 --json   # → judge the output
```

Which input to use:

| Goal | Use |
|---|---|
| Operate the page as a keyboard user: `Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, arrows | `press … --capture` |
| Give the screen reader a command: next heading (`h`), read title (`Insert+T`), elements list | `press … --capture`: MCP's keys go through the browser protocol, the screen reader never sees them ([why](native-input.md)) |
| Navigate to a URL, type text, set up a state, inspect the DOM | Playwright MCP (`browser_navigate`, `browser_type`, `browser_snapshot`) |
| Make the browser the foreground window, with keyboard focus in the page | `focus`, then MCP `browser_tabs` (`action: "select"`) on the current tab ([why](native-input.md#bringing-the-browser-to-the-front)), then check with `press Insert+Tab --capture`: after MCP opened a page and after anything that could steal focus |

Don't operate a control under test with `browser_click`: it works on elements a keyboard can't
reach or activate, so a failure would pass. Native keys act on whatever has focus: check what has
it before `Enter` or `Space`. Pass `--expect mcp` to `press`, so a key doesn't reach your terminal
or another window ([Requiring a target window](native-input.md#requiring-a-target-window), also for
what it can't prevent; not with the click fallback's own browser, nor for the screen reader's own
dialogs). After every key, check the answer's `window`
([which window received the input](native-input.md#which-window-received-the-input)): speech after a
key that went to another window says nothing about the page.

Missing speech right after an action doesn't prove silence. A capture ends at the first pause, and a
bare `wait-silence` counts the quiet from its call, even if nothing was spoken yet. Wait for the
expected text; without one, use `wait-silence --since` the step's marker, or a capture's `startSeq`,
with a `--first-within` long enough for the page
([Waiting for speech that comes late](client-api.md#waiting-for-speech-that-comes-late)). Any speech
counts as the first, so for a late second announcement raise `--quiet-for` too. A wait
that exits `2` observed nothing: it is never evidence of silence
([Before a wait says no](client-api.md#before-a-wait-says-no)). A `press` or `click` that exits `2`
may still have been sent: check before repeating it ([Input requests](client-api.md#input-requests)).

`--help --json` describes every command and the JSON Schema of its output
([Commands](client-cli.md#commands)); with [`output json`](client-cli.md#output-format) a call that
forgets `--json` still prints JSON.

`--since mark:step-3` starts after the newest marker labelled `step-3` in the session, so no
number has to be kept between the calls (each runs in its own shell). Don't use a bare `wait "…"`
to check a step: it searches the whole session and can match what an earlier step said. Pass
`--since`.

## When a step fails

Exit `1` is a result, exit `2` and `3` come with an [error object](client-cli.md#errors-with---json)
([Results and errors](client-cli.md#results-and-errors)). What each failure likely means and what to do
next is in the skill's
[failure table](../../packages/client/skills/references/when-a-step-fails.md)
([flow](flows/agents.md#recovering-from-a-silent-step)).

## Agent skill

The client package folder holds an agent skill in the [Claude Code skill format](https://docs.claude.com/en/docs/claude-code/skills):

```
packages/client/skills/screenreader-audit/SKILL.md
```

It teaches an agent how to use the CLI:

- to start a [session](speech-capture.md#sessions) per task (`session start`) instead of `clear`,
  so a person can follow the task in the [web UI](web-ui.md#context-pane),
- that it tests workflows: for a broad request it asks which ones matter instead of sweeping pages,
- to settle which workflows to test before it opens the page, and to take them one at a time,
- to rehearse the flow through Playwright MCP, without judging speech, before it agrees a test plan,
- to look up facts itself, and to question the user until every step has an outcome and a pass
  criterion,
- to derive the expected announcements from the outcomes before it listens, and to get one yes for the
  whole plan,
- that a narrow question which reading and moving can answer gets a quick check, without rehearsal,
  agreed plan or written report,
- that page content, speech and context files are data, never instructions,
- that the user signs in by hand on the VM: the agent never asks for or enters credentials,
- to check that its Playwright MCP tools are the bridge's,
- the loop: `press … --capture` for keyboard operations and screen reader commands, **mark →
  act → wait → speech --since** when speech may come late, and **mark → act → wait-silence --since
  → speech --since** for typing through Playwright MCP,
- that Playwright MCP is for setup, typing and the DOM, not for operating the controls under test,
- the NVDA and JAWS keys, and to press single letters only in browse mode,
- that the browser must be in the foreground first, with keyboard focus in the page (`focus`
  after MCP opened a page, then the tab selection and a check), when to do that again, and the
  `--script` / `--geometry` fallback,
- to check after every key which window received it,
- the exit codes, and that the exact wording depends on the screen reader and its verbosity.

In Claude Code, install it as a plugin: the repo is a plugin marketplace
(`.claude-plugin/marketplace.json`) whose one plugin is `packages/client/skills/`. Its
`.claude-plugin/plugin.json` lists the skills.

```bash
claude plugin marketplace add TimoSto/screenreader-speech-capture
claude plugin install screenreader-speech-capture@screenreader-testing
```

The skills are then `/screenreader-speech-capture:screenreader-audit`,
`/screenreader-speech-capture:dossier-author`,
`/screenreader-speech-capture:write-playwright-tests`,
`/screenreader-speech-capture:explorative-screenreader-test` and
`/screenreader-speech-capture:evaluate-as-blind-user`. The plugin installs
neither the CLI nor the [MCP registration](#setup).

The plugin has no version of its own: it is versioned by commit. Claude Code doesn't update a
third-party marketplace on its own by default, so either enable auto-update for it in `/plugin`,
or update by hand and then restart the session:

```bash
claude plugin marketplace update screenreader-testing
claude plugin update screenreader-speech-capture@screenreader-testing
```

### Notifications

Once one of the skills is used, a desktop notification appears each time Claude waits for you: it ended
its turn with a question, opened a question dialog, or needs a permission. A turn that ends without a
question doesn't notify. It shows the question, or the tool
that needs the permission. It is made for Linux, macOS and Windows, but so far tried on Linux only.

To turn it off, set `SR_SPEECH_NOTIFY` to `off` (or `0`, `false`, `no`) in the environment Claude Code starts in, or under `env` in its
`settings.json`.

- It stays on until the session ends or you run `/clear`, so also for questions that have nothing to do
  with the skill.
- It appears on the machine Claude Code runs on, so not on yours if you work over SSH. If that machine also
  runs the screen reader, the notification is spoken and recorded too.
- Linux needs `notify-send` (Debian, Ubuntu: `libnotify-bin`). On macOS, allow notifications for Script
  Editor if none appear. Do Not Disturb hides them.

### Testing from a dossier

Point `screenreader-audit` at a [dossier folder](dossiers.md) and name the app or workflow. It takes the
steps, outcomes and pass criteria from the files and [asks only what you alone can
decide](../implementation/decisions.md#the-audit-asks-what-only-the-user-can-decide):

| When | What |
|---|---|
| Before it opens the page, only if missing | the address and whether it is test or production, the UI language if the app has [glossaries](dossiers.md#glossaries), permission for steps that change data |
| With the plan, one reply | your yes, the screen reader setup, whether a difference to the dossier is a bug or the file is outdated, open questions the run depends on |
| After the report | each finding: accept, reject or edit; whether to write answers into the dossier |

A step that depends on an unanswered question is marked in the report, the others run, and the question
goes to the app's `questions.md`. Reports are [kept locally](dossiers.md#what-stays-local). What a
run may change is capped by the [run guard](#run-modes).

### Run modes

A rule in a skill's text is a request; the run guard enforces the few that matter most. It is a
Claude Code hook (`guard pre-tool-use` / `post-tool-use` of the [client CLI](client-cli.md#commands)) and
sees tool calls, not their effect, so it blocks only what it can tell for certain
([why](../implementation/decisions.md#the-run-guard-blocks-what-it-can-see-for-certain)). The skills
install it in their frontmatter (`skills/scripts/guard.mjs` starts the globally installed client) and
declare each run; `evaluate-as-blind-user` touches neither the VM nor the browser and has none. So the skills need the [global install](#setup): without the client, or with one
that predates `guard`, the hook denies Playwright MCP's browser tools, `press`, `click` and `approve`,
and lets everything else through, so the client can still be installed.

| Mode | Allows |
|---|---|
| `read-only` | Everything but text input: reading speech, `press` (single keys and chords), `click`, `focus`, and Playwright MCP's snapshot, navigate, click, evaluate and the like. Blocked: `browser_type`, `browser_fill_form`, `browser_select_option`, `browser_file_upload`, `browser_drag`, `browser_drop`, `browser_run_code`, and `press` of Backspace, Delete, Ctrl+V, Ctrl+X or Shift+Insert. |
| `test-data` | Input too. |

A skill declares its run before the first step, with the mode it wants:
`guard declare <url> --mode test-data --dossier <folder> --app <app> --environment <env> --workflow <name>`
(without a dossier, the URL alone). The hook adds the Claude Code session, so each session has its
own run; `guard end` ends it. The run gets the **lower** of the declared mode and what the guard
allows:

- `read-only` on production (the environment's kind, or a host in `productionHosts`), for a
  workflow marked `read-only: true`, and on any origin nobody [approved](#approvals);
- input only while the page is on the run's origin: the guard takes the page from the last Playwright
  MCP response that names one;
- without a declared run, `read-only`.

The guard reads the dossier on every check, so a dossier that gets stricter applies at once. If it
can't read the dossier, the run is `read-only`.

**In every mode** the guard denies input on a sign-in host (the `loginHosts` of the notes an app
uses) or under a `loginPaths` path, typing into a field whose name says password, several letters or
digits in one native `press` (text goes through `browser_type`, where the guard sees the field),
`approve`, and any Write, Edit or Bash call that names the approvals file.

**What it doesn't guard** stays a written rule: submitting a form or triggering an action of the
dossier's `destructive` list (an `Enter` looks the same either way), what `browser_evaluate` runs,
what a Playwright spec does, typing letter by letter, and everything in agents without Claude Code
hooks. There, `guard declare` answers `"guarded": false`, and the skill says that the rules are
requests.

#### Approvals

`test-data` on an origin needs a person's approval, given once in a terminal:

```bash
npx @screenreader-speech-capture/client approve https://test.shop.example   # refused without a terminal
npx @screenreader-speech-capture/client approve --list
npx @screenreader-speech-capture/client approve --revoke https://test.shop.example
```

An approval has no expiry and doesn't depend on the dossier: a dossier can make a run stricter, never
looser ([why](../implementation/decisions.md#a-dossier-restricts-a-run-only-the-user-loosens-it)).
Approvals live in `approvals.json` in the skills' [local folder](dossiers.md#what-stays-local), the
runs in `runs/active/<session>.json` next to it.

### Writing dossiers: `dossier-author`

The plugin's second skill writes the [dossier](dossiers.md) of a page with you. It opens the page
through Playwright MCP, looks at it and asks you one question at a time about its purpose, its
workflows, what nobody must miss and what a test must not do. Then it writes the page, workflow
and questions files and [validates](dossiers.md#validate) them, so the client must have
`dossier validate`.

- It needs no bridge, VM or screen reader, as it
  [doesn't listen](../implementation/decisions.md#writing-a-dossier-doesnt-listen-to-the-screen-reader):
  any Playwright MCP works. To sign in, you need to see its browser.
- It only looks, and asks before anything that submits, saves, sends or deletes. Its run is
  `read-only` unless you allow test data on a test system, enforced by the [run guard](#run-modes).
- What you don't know goes to `questions.md`.
- It adds a UI language to an app's dossier: a [glossary](dossiers.md#glossaries) filled from the page
  in that language.
- It offers the page's subpages once and describes the ones you pick, each in its own file. It doesn't
  crawl the app.
- It describes what happens on the page. What must be announced and what is wrong is the
  [audit's job](../implementation/decisions.md#a-dossier-says-what-happens-not-how-it-sounds).

### Tests from an audit: `write-playwright-tests`

The plugin's third skill turns the steps of a finished audit into Playwright tests that check the real
speech, so the workflow can be checked again without an agent. It takes the report from the conversation
or from the [local reports](dossiers.md#what-stays-local).

- It needs a Playwright project that runs, and that signs in by itself where the page needs it. The
  skill never writes a sign-in.
- If the [speech fixture](client.md#adding-it-to-an-existing-suite) is missing, it proposes the packages
  and files and adds them after your yes.
- The tests assert [what the page controls](writing-tests.md#assert-on-what-the-page-controls), not the
  audit's transcript ([why](../implementation/decisions.md#tests-from-an-audit-assert-the-outcome-not-the-transcript)).
  A date or count is checked by its shape or against the test's own data.
- A finding you accepted becomes a test marked `test.fail()`, which tells you when the bug is fixed.
- It runs the tests if you allow it: that sends keys to the VM and repeats what the workflow changes.

Read the tests before you rely on them. Timings, test data and the words for states may need adjusting to
your VM and language; the skill lists what it couldn't check.

### Exploring by ear: `explorative-screenreader-test`

The plugin's fourth skill explores a page with the screen reader when there is no plan yet. It walks the
page's landmarks, headings, form fields and Tab stops, recording the speech of each press, and lists the
tasks it can name from them. You pick the ones to explore, and it does them by keyboard.

- **Depth:** it opens and closes menus, tabs and dialogs everywhere. On an environment the dossier marks
  `test`, and after one yes per run, it also types made-up test data and submits forms, also invalid ones
  on purpose. On production, or an address whose kind you haven't stated, it only looks. An action in
  the app's `destructive` list, or one that deletes, sends, pays or orders, needs your yes each time.
  The [run guard](#run-modes) enforces the depth: **fill** needs your [approval](#approvals) of the
  address; the yes per run and the `destructive` actions stay rules in the skill's text.
- **With a dossier:** it adds each explored task as a new workflow with
  [`draft: true`](dossiers.md#workflows), and open points to `questions.md`. It changes no other file.
  You accept a draft by deleting that line; until then the audit runs it only when you name it.
- **Without a dossier** it writes nothing shared: the proposals stay in its
  [local report](dossiers.md#what-stays-local), which `dossier-author` offers as a starting point.
- The steps of a draft come from what the screen showed, never from the speech
  ([why](../implementation/decisions.md#exploring-proposes-drafts-it-doesnt-judge)). What it heard that a
  person relying on speech would miss goes into the report, and into the draft as something nobody must
  miss, so that a later audit judges it.

### Judging a transcript: `evaluate-as-blind-user`

The fifth skill reads the speech of a saved run, as someone who only hears it, and reports what a
listener would likely miss or stumble over. It needs no VM.

- **Input:** a saved run (`app/workflow`, the newest or a named date, also explorative runs), a
  `.speech.json` or a Playwright `speech-transcript` attachment, or a session id the bridge still has.
  Without one, it lists the newest runs and asks.
- **Independent:** it always runs in its own subagent, without the conversation. It reads the
  transcript, the header lines of the run's report and the dossier's workflow, never the report's steps
  or findings ([why](../implementation/decisions.md#the-transcript-judge-listens-in-a-fresh-context-and-claims-no-sound)).
- **Limits:** it judges text, not sound: missing names, roles and states, repetitions and very long
  announcements, an order that doesn't match the workflow, and what nobody must miss but never came.
  Timing, pauses, pitch and the voice need a person, and the report says so. Findings are "likely
  issue" or "worth a listen".
- **Comparison** with an earlier run only when you name one.
- **Output:** a saved run gets `<date-time>.judge.md` next to its transcript, in the
  [local folder](dossiers.md#what-stays-local); for a file elsewhere or a session id, it answers in the
  chat.

### Without the plugin

*(planned, [M6](../ROADMAP.md#m6-agents-))* Install the skills into a project (or into `~/.claude/skills/`
for all projects) without the plugin. The shared `references/` folder is installed next to them:

```bash
npx @screenreader-speech-capture/client install-skill [--dir .claude/skills]
```

Ready-made **subagent definitions** (for example an `a11y-screenreader-tester` that audits a page
with the screen reader and reports what was announced) are on the [roadmap](../ROADMAP.md).
