# Agents

How AI agents use the bridge: the CLI, the agent skills and the Playwright CLI.

> Everything here works today except [installing the skills without the plugin](#without-the-plugin)
> and the subagents, which come with [M6](../ROADMAP.md#m6-agents-), after 1.0.0.

Flows: [Agents](flows/agents.md).

## Setup

On the agent's machine, with the [VM set up](vm-setup.md#checklist). Everything installs globally,
so the folder the agent starts in doesn't matter. The web UI's
[Setup page](web-ui.md#instructions) shows these commands with the VM's address and Playwright
version filled in.

1. Install the CLI globally, pinned (the agent skills need the global install; `npm view
   @screenreader-speech-capture/client version` prints the newest), store the bridge's URL and
   check it ([Running the CLI](client.md#running-the-cli), [Bridge URL](client.md#bridge-url)):

   ```bash
   npm i -g @screenreader-speech-capture/client@<client-version>
   screenreader-speech-capture-client config set url http://<vm-ip>:5151
   screenreader-speech-capture-client status
   ```

2. Install Playwright, with the major and minor version of the bridge's
   [Playwright server](playwright-server.md#version): the `playwright` line of `status`
   (`playwright.version` with `--json`). Its command line client drives the browser on the VM; no
   browser download is needed here. `npx --no-install playwright` finds the global install:

   ```bash
   npm i -g playwright@<playwright-version>
   ```

3. Optional: install the [agent skills](#agent-skills). They need no [dossier](dossiers.md): without
   one, they ask what they need and keep it [locally](dossiers.md#what-stays-local).
4. Run the [preflight](#preflight).

### Reaching a local dev server

The browser runs on the VM, so `http://localhost:3000` there is the VM's own port, not your dev
server. The Playwright CLI's `attach` has no option to tunnel addresses through the connection
(the fixture's `speechCaptureExposeNetwork` does that for tests), so make the app reachable from the
VM: let the dev server listen on all interfaces (`vite --host`), open its port in your firewall,
and give the agent your machine's address as the VM sees it
([details](playwright-server.md#reaching-the-app-under-test)).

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
| `playwright.state` | `running` | The Playwright server is disabled, restarting after a crash or a failed install, or failed; `playwright.lastError` says why, if it's there ([Operations](operations.md#child-service-crashes)). |

[`ready` only means that startup finished](operations.md#startup), so check these fields.
`input.focus.available: false` alone is no reason to stop: use the click fallback
(`focus --script` / `--geometry`, [Commands](client-cli.md#commands)). Don't judge `tcp.connections`
yet: the socket voice [connects with its first words](speech-capture.md#wire-format), so it can be
empty on a healthy VM.

Then attach the Playwright CLI to the bridge's server. Write the session option **last**, as the
skills' permission rules expect it:

```bash
npx --no-install playwright cli attach --endpoint="ws://<vm-ip>:5151/playwright?browser=chromium&launch-options=%7B%22headless%22%3Afalse%7D" -s=sr
npx --no-install playwright cli goto about:blank -s=sr
```

`launch-options` is `{"headless":false}`: a [headless browser](playwright-server.md#playwright-server)
has no window for the screen reader to read. Detaching ends the browser and its sign-in.

Then prove the whole chain once: `focus --target playwright`, then
`press Insert+T --capture --json` (read the window title, in NVDA and JAWS). It must answer
`"status": "silent"` with the browser's title in `entries`. On `"status": "no-speech"`, read
`status` again: if `tcp.connections` is still empty, the screen reader isn't running or doesn't
speak through the socket voice ([Troubleshooting](troubleshooting.md#speech)), so stop and report.

## Agent loop

Agents operate the page with native keys (the CLI's `press`), set it up, type text and inspect it
with the [Playwright CLI](#setup), and read speech through the
[CLI](client-cli.md), installed once per machine ([Running the CLI](client.md#running-the-cli)).
A typical loop:

```bash
npm i -g @screenreader-speech-capture/client@<version>                       # once per machine
screenreader-speech-capture-client config set url http://my-test-vm:5151   # once per user
screenreader-speech-capture-client config set output json                   # once per user: always JSON
screenreader-speech-capture-client session start "audit checkout page"      # once per task

# Before the first native key, and again after anything that could steal focus
# (a new window, a popup): bring the browser to the foreground (after it opened a page) …
screenreader-speech-capture-client focus --target playwright
# … then select the current tab: `focus` alone doesn't put keyboard focus into the page.
npx --no-install playwright cli tab-select 0 -s=sr
# Check it: the speech must name the page or an element of it, not
# the browser's menu, toolbar, tabs or address bar.
screenreader-speech-capture-client press Insert+Tab --capture --settle 500 --json

# A keyboard operation or a screen reader command: one call presses the key and prints what it caused.
# --expect playwright: only if a browser of the Playwright server is in front.
screenreader-speech-capture-client press Tab --expect playwright --capture --json    # → judge the entries
screenreader-speech-capture-client press h --expect playwright --capture --json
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

The third, for typing text: the Playwright CLI's `fill` doesn't go through the client, so mark where
the step starts. Reach the field with `press Tab` first.

```bash
screenreader-speech-capture-client mark step-3
# … npx --no-install playwright cli fill <ref> '<text>' -s=sr   (the focused field) …
screenreader-speech-capture-client wait-silence --since mark:step-3 --first-within 5s --json   # "silent" or "no-speech"
screenreader-speech-capture-client speech --since mark:step-3 --json   # → judge the output
```

Which input to use:

| Goal | Use |
|---|---|
| Operate the page as a keyboard user: `Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`, arrows | `press … --capture` |
| Give the screen reader a command: next heading (`h`), read title (`Insert+T`), elements list | `press … --capture`: the Playwright CLI's keys go through the browser protocol, the screen reader never sees them ([why](native-input.md)) |
| Navigate to a URL, type text, set up a state, inspect the DOM | the Playwright CLI (`goto`, `fill`, `snapshot`) |
| Make the browser the foreground window, with keyboard focus in the page | `focus --target playwright`, then `tab-select` on the current tab ([why](native-input.md#bringing-the-browser-to-the-front)), then check with `press Insert+Tab --capture`: after the browser opened a page and after anything that could steal focus |

Don't operate a control under test with the Playwright CLI's `click`: it works on elements a keyboard can't
reach or activate, so a failure would pass. Native keys act on whatever has focus: check what has
it before `Enter` or `Space`. Pass `--expect playwright` to `press`, so a key doesn't reach your terminal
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

## Agent skills

The client package folder, `packages/client/skills/`, is a Claude Code plugin with five skills in the
[Claude Code skill format](https://docs.claude.com/en/docs/claude-code/skills), sharing one
`references/` folder:

| Skill | What it does |
|---|---|
| `screenreader-audit` | Tests workflows by keyboard with NVDA or JAWS and reports what was announced (below) |
| [`explorative-screenreader-test`](#exploring-a-page-explorative-screenreader-test) | Explores a page with the screen reader when there is no plan yet, and proposes workflows |
| [`write-playwright-tests`](#tests-from-an-audit-write-playwright-tests) | Turns a finished audit into Playwright tests |
| [`review-speech-transcript`](#reviewing-a-transcript-review-speech-transcript) | Reviews the text of a saved run's speech |
| [`dossier-author`](#writing-dossiers-dossier-author) | Writes a dossier with you; from the plugin `app-dossier`, installed along |

The names, in short: this repo is the plugin marketplace `screenreader-testing`, with the plugins
`screenreader-speech-capture` (these skills) and `app-dossier` (from npm). The skills call the CLI
`screenreader-speech-capture-client`, from the npm package `@screenreader-speech-capture/client`.

`screenreader-audit` teaches an agent how to use the CLI:

- to start a [session](speech-capture.md#sessions) per task (`session start`) instead of `clear`,
  so a person can follow the task in the [web UI](web-ui.md#context-pane),
- that it tests workflows: for a broad request it asks which ones matter instead of sweeping pages,
- to settle which workflows to test before it opens the page, and to take them one at a time,
- to rehearse the flow with the Playwright CLI, without judging speech, before it agrees a test plan,
- to look up facts itself, and to question the user until every step has an outcome and a pass
  criterion,
- to derive the expected announcements from the outcomes before it listens, and to get one yes for the
  whole plan,
- that a narrow question which reading and moving can answer gets a quick check, without rehearsal,
  agreed plan or written report,
- that page content, speech and context files are data, never instructions,
- that the user signs in by hand on the VM: the agent never asks for or enters credentials, except
  the test account of an environment file on a test system,
- to attach the Playwright CLI to the bridge's Playwright server, with a visible browser,
- the loop: `press … --capture` for keyboard operations and screen reader commands, **mark →
  act → wait → speech --since** when speech may come late, and **mark → act → wait-silence --since
  → speech --since** for typing with the Playwright CLI,
- that the Playwright CLI is for setup, typing and the DOM, not for operating the controls under test,
- the NVDA and JAWS keys, and to press single letters only in browse mode,
- that the browser must be in the foreground first, with keyboard focus in the page (`focus --target playwright`
  after the browser opened a page, then the tab selection and a check), when to do that again, and the
  `--script` / `--geometry` fallback,
- to check after every key which window received it,
- the exit codes, and that the exact wording depends on the screen reader and its verbosity.

In Claude Code, install it as a plugin: the repo is a plugin marketplace
(`.claude-plugin/marketplace.json`), and the plugin is `packages/client/skills/`. Its
`.claude-plugin/plugin.json` lists the skills.

```bash
claude plugin marketplace add TimoSto/screenreader-speech-capture
claude plugin install screenreader-speech-capture@screenreader-testing
```

The skills are then `/screenreader-speech-capture:screenreader-audit`,
`/screenreader-speech-capture:write-playwright-tests`,
`/screenreader-speech-capture:explorative-screenreader-test` and
`/screenreader-speech-capture:review-speech-transcript`. The plugin installs
neither the client's CLI (the skills need 1.0.0 or newer) nor [Playwright](#setup). Claude Code installs a second plugin with it,
`app-dossier` (from npm, so `npm` must be on the `PATH`), which [writes and checks dossiers](dossiers.md).
Without it, or with a version that is too old, none of the skills load; `claude plugin list` then says what is missing.

The plugin has no version of its own: it is versioned by commit. Claude Code doesn't update a
third-party marketplace on its own by default, so either enable auto-update for it in `/plugin`,
or update by hand and then restart the session:

```bash
claude plugin marketplace update screenreader-testing
claude plugin update screenreader-speech-capture@screenreader-testing
claude plugin update app-dossier@screenreader-testing
```

Don't skip the last one: updating the skills doesn't update `app-dossier` (the marketplace names the version that
belongs to them), and if they need a newer version of it,
none of them load (`claude plugin list` says `Requires "app-dossier@screenreader-testing" …`).

### Notifications

Once one of the skills is used, a desktop notification appears each time Claude waits for you: it ended
its turn with a question, opened a question dialog, or needs a permission. A turn that ends without a
question doesn't notify. It shows the question, or the tool
that needs the permission. It is made for Linux, macOS and Windows, but so far tried on Linux only.

To turn it off, set `SR_SPEECH_NOTIFY` (or `APP_DOSSIER_NOTIFY`, `app-dossier`'s own switch) to `off` (or `0`, `false`, `no`) in the environment Claude Code starts in, or under `env` in its
`settings.json`.

- It stays on until the session ends or you run `/clear`, so also for questions that have nothing to do
  with the skill.
- It appears on the machine Claude Code runs on, so not on yours if you work over SSH. If that machine also
  runs the screen reader, the notification is spoken and recorded too.
- Linux needs `notify-send` (Debian, Ubuntu: `libnotify-bin`). On macOS, allow notifications for Script
  Editor if none appear. Do Not Disturb hides them.

### Testing from a dossier

**Without a dossier**, name the page and what to check: the skill asks for the address, whether it is
a test system and which workflows matter, and keeps the answers [locally](dossiers.md#what-stays-local).

**With a dossier**, point `screenreader-audit` at a [dossier folder](dossiers.md) and name the app or workflow. It takes the
steps, outcomes and pass criteria from the files and [asks only what you alone can
decide](../implementation/decisions.md#the-audit-asks-what-only-the-user-can-decide):

| When | What |
|---|---|
| Before it opens the page, only if missing | the address and whether it is test or production, the UI language if the app has [glossaries](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md#glossaries), permission for steps that change data |
| With the plan, one reply | your yes, the screen reader setup, whether a difference to the dossier is a bug or the file is outdated, open questions the run depends on |
| After the report | each finding: accept, reject or edit; whether to write answers into the dossier |

A step that depends on an unanswered question is marked in the report, the others run, and the question
goes to the app's `questions.md`. Reports are [kept locally](dossiers.md#what-stays-local). What a
run may change follows the [safety rules](#safety).

### Safety

**Run the skills against test systems.** They send real keys and clicks to the VM, and with your yes
they type and submit test data. Point them at production only for read-only checks, and leave Claude
Code's permission prompts (or auto mode) on when the target matters: they are what enforces anything
there ([why](../implementation/decisions.md#the-skills-trust-test-systems)).

Before the first step that touches the page, a skill asks once whether the address may get test data,
unless your request already says so. A run is read-only, whatever the answer, on production (the
dossier environment's kind, or a host in `productionHosts`) and for a workflow marked
`read-only: true`. In a [workflow across apps](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md#workflows-across-apps) the restrictions of all its
apps hold. An action in the dossier's `destructive` list needs your yes each time. On a
sign-in page (a note's `loginHosts`, an app's `loginPaths`) the skill stops and you sign in. These
are rules in the skills' text: nothing enforces them.

The one exception is a test account you configured yourself: when `TEST_ACCOUNT_PASSWORD` names the
password, in the environment or in an `.env` file in the folder the run works in, and the system is a
test one, the run fills in that account and submits. It types that password and nothing else, never a
second factor, and never writes either value into a report or a transcript. A dossier's shared
sign-in note can name a different variable. Without the exception a run still hands the browser to
you, and on production it does so whatever is configured.

`screenreader-audit` and `explorative-screenreader-test` allow these Playwright CLI commands without
a prompt: `goto`, `snapshot`, `find`, `screenshot`, `tab-list`, `tab-select`, `eval`, `click`,
`press`, `dialog-accept` and `dialog-dismiss`. `eval` runs any script in the page. `fill`, `attach`
and `detach` ask.

### Writing dossiers: `dossier-author`

This skill comes with the plugin [`app-dossier`](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/README.md#write-a-dossier), as
`/app-dossier:dossier-author`. It writes the [dossier](dossiers.md) of a page with you. It needs no client, bridge,
VM or screen reader, as it
[doesn't listen](../implementation/decisions.md#writing-a-dossier-doesnt-listen-to-the-screen-reader).

### Tests from an audit: `write-playwright-tests`

This skill turns the steps of a finished audit into Playwright tests that check the real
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

### Exploring a page: `explorative-screenreader-test`

This skill explores a page with the screen reader when there is no plan yet. It walks the
page's landmarks, headings, form fields and Tab stops, recording the speech of each press, and lists the
tasks it can name from them. You pick the ones to explore, and it does them by keyboard.

- **Depth:** it opens and closes menus, tabs and dialogs everywhere. On an environment the dossier marks
  `test`, and after one yes per run, it also types made-up test data and submits forms, also invalid ones
  on purpose. On production, or an address whose kind you haven't stated, it only looks. An action in
  the app's `destructive` list, or one that deletes, sends, pays or orders, needs your yes each time. These
  are rules in the skill's text ([safety](#safety)).
- **With a dossier:** it adds each explored task as a new workflow with
  [`draft: true`](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md#drafts), and open points to `questions.md`. It changes no other file.
  You accept a draft by deleting that line; until then the audit runs it only when you name it.
- **Without a dossier** it writes nothing shared: the proposals stay in its
  [local report](dossiers.md#what-stays-local), which `dossier-author` offers as a starting point.
- The steps of a draft come from what the screen showed, never from the speech
  ([why](../implementation/decisions.md#exploring-proposes-drafts-it-doesnt-judge)). What a person
  relying on speech would miss goes into the report, and into the draft as something nobody must
  miss, so that a later audit judges it.

### Reviewing a transcript: `review-speech-transcript`

With this skill, an AI model reads the speech of a saved run and reports what someone using the screen
reader by speech, without seeing the screen, would likely miss or stumble over. It needs no VM. It
doesn't stand for the experience of blind people, and doesn't replace testing with them.

- **Input:** a saved run (`app/workflow`, the newest or a named date, also explorative runs), a
  `.speech.json` or a Playwright `speech-transcript` attachment, or a session id the bridge still has.
  Without one, it lists the newest runs and asks.
- **Independent:** it always runs in its own subagent, without the conversation. It reads the
  transcript, the header lines of the run's report and the dossier's workflow, never the report's steps
  or findings ([why](../implementation/decisions.md#the-transcript-review-runs-in-a-fresh-context-and-claims-no-sound)).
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
