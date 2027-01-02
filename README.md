# Screenreader Speech Capture

An open source accessibility evaluation tool for testers and developers. It records what the screen
readers NVDA and JAWS say while a web page is used, so you can find missing, wrong or confusing
announcements: by hand in a web UI, in automated Playwright tests, or in audits by AI agents.

It is not a screen reader and doesn't change your pages. It needs a Windows machine with NVDA or JAWS; your
tests can run on any OS with Node.js.

Use it for a component, a single page or a whole workflow. The recorded speech helps you check some
[success criteria of WCAG 2.1 and 2.2](docs/usage/wcag.md), the web accessibility guidelines. The
recording itself doesn't rate the page. The [AI agent skills](#ai-agents) can report problems and how
serious they are, but you judge whether the screen reader output is sufficient to understand and use the page.

**See an example without installing anything:**
[an error message that NVDA never reads](examples/inaccessible-checkout/README.md#one-bug-step-by-step), with the
recorded speech before and after the fix.

Free and open source ([MIT](LICENSE)). See also the [limitations](docs/usage/limitations.md) and the
[accessibility statement](ACCESSIBILITY.md).

![The web UI's Monitor page: a session named checkout form with four captured phrases and their times, such as “heading, level 1, Checkout” and “Name, edit, blank”](docs/usage/images/web-ui-monitor.png)

## Why

Rule checkers such as axe find accessibility violations in the rendered page, and Playwright's
accessibility snapshots show the roles, names and states it computes from the DOM. Neither runs a
screen reader. This project records the text NVDA or JAWS sends to its voice while a page is used.

An example capture, shortened to the main fields ([all fields](docs/usage/http-api.md#data-model)):

```json
{
  "entries": [
    { "kind": "speech", "text": "heading  level 2  Sessions  ", "receivedAt": "2026-12-18T17:11:48.798Z" },
    { "kind": "speech", "text": "clickable  button  Clear all speech  ", "receivedAt": "2026-12-18T17:11:48.830Z" }
  ]
}
```

### What it adds to axe and other checkers

| | Rule checkers (axe, Lighthouse) | Accessibility snapshots | This project |
|---|---|---|---|
| **Looks at** | The rendered page, in the state you scan | Roles, names and states computed from the DOM, in the state you capture | The speech of NVDA or JAWS, during an interaction |
| **Answers** | Does the page break a known rule? | Are the names, roles and states what I expect? | What did the screen reader say when I did this? |
| **Finds, for example** | A field without a label, low contrast, invalid ARIA | A wrong name or role, a missing state | An error message that is never announced, a dialog that opens without its name being read, a state change that isn't spoken |
| **Needs** | A browser | A browser | A Windows machine with the screen reader; slower, one test at a time per machine |

A page can pass every rule and still leave a screen reader user without the information they need: a
live region can have valid markup and stay silent. Two examples, both with tests you can run:

- **A page made for this:** on the [example checkout](examples/inaccessible-checkout), a voucher is
  refused. axe finds nothing, and Playwright's accessibility snapshot shows the message "This code has
  expired", but NVDA never says it.
- **A real page:** on the W3C's
  [WCAG 2 Overview](https://www.w3.org/WAI/standards-guidelines/wcag/), NVDA reads a button's decorative
  icon as part of its name: "Hide Options – button expanded". It is a small flaw, and the snapshot shows
  it too, but axe doesn't report it. An audit with this project's tools found it. It is
  [reported to the W3C](https://github.com/w3c/wai-website/issues/2632), and a
  [test](examples/playwright/tests/wcag/wcag-overview.spec.ts) keeps track of it (last checked in
  December 2026).

The reverse is true too: speech tells you nothing about contrast, target sizes, zoom or visible focus.
Keep your checker and your visual checks, and add speech tests for the workflows that matter.

Silence needs a second look: the capture can lose a phrase, and screen readers don't always announce
the same thing twice. Repeat the step before you report a bug
([Limitations](docs/usage/limitations.md#what-can-be-lost-or-differ)).

NVDA's own Speech Viewer is enough to read along by hand, and Guidepup also tests with real screen
readers, among them VoiceOver: [how they compare](docs/usage/comparison.md).

### What it takes over from manual screen reader testing, and what it doesn't

**It takes over scripted regression checks.** Once somebody has decided what a workflow should say, a
test can check on every change that it still does, with a real screen reader and without a person
listening:

- checking names, states, error messages and status messages again after a change
- repeating a workflow with NVDA and with JAWS, each with its own expected speech and, where they
  differ, its own keys
- writing down what was said, as evidence for a bug report

**AI agents take over part of the exploring.** With the [skills](#ai-agents), an agent operates a page
by keyboard with NVDA or JAWS, without a script, and reports what is missing or confusing. It can miss
problems or report false ones, so have someone who knows screen readers check its findings.

**As a developer, you read the speech instead of listening to it.** The log shows what the screen reader
said, phrase by phrase, so while developing you don't have to listen to every phrase. You can read it at
your own pace, compare it and paste it into a bug report. Before a release, still listen to it.

**Neither replaces an accessibility test with people.** Before you release an important workflow, have
someone listen to it, best someone who uses a screen reader every day, to find out:

- whether the announcements make sense to them, and whether the workflow is efficient to use
- how it sounds: speaking time, interruptions, pronunciation and sounds, such as NVDA's signal for
  switching between browse and focus mode, are not captured, and speech that was cut off is in the log
  as if it had been spoken in full
- how it works with braille, VoiceOver, TalkBack or Narrator, which this project doesn't cover
  ([Limitations](docs/usage/limitations.md))
- what neither a test nor an agent noticed

A passing speech test means that the expected words were sent to the speech output, not that the page
is accessible or conforms to the
[Web Content Accessibility Guidelines (WCAG)](https://www.w3.org/TR/WCAG22/). A failing one is a reason
to investigate, not proof of a WCAG failure: the cause can be the page, the browser, the screen reader or the setup.

### Which WCAG criteria it helps to evaluate

The speech gives evidence for success criteria of WCAG 2.1 and 2.2 such as 1.1.1 Non-text Content,
1.3.1 Info and Relationships, 2.4.3 Focus Order, 3.3.1 Error Identification, 4.1.2 Name, Role, Value and
4.1.3 Status Messages. A person decides whether a criterion is met. The speech can't show visual
criteria such as contrast. The full list, with what the speech shows for each:
[WCAG criteria](docs/usage/wcag.md).

## Three ways to use it

| | For | What you do |
|---|---|---|
| **[Web UI](#web-ui)** | Trying a page by hand, watching a run | Use a page on the Windows machine and read what the screen reader says, live |
| **[Playwright tests](#playwright-tests)** | Regression tests, CI | Check the speech with a fixture: `screenReader.speech.record(() => button.focus())` |
| **[AI agents](#ai-agents)** | Audits, exploring a page, writing tests | Ask Claude Code: its skills operate the page with NVDA or JAWS and report what was announced |

All three need the [Windows VM set up](#set-up-the-windows-vm) first. They use the same bridge, so you
can combine them: watch a test or an agent in the web UI, or turn an agent's audit into Playwright
tests.

## How it works

The capturing of screen reader output happens in the [bridge](packages/bridge/README.md). It runs on a Windows machine (usually a VM) next to **JAWS** or **NVDA**.
A third-party voice for SAPI 5, the Windows speech interface that screen readers can speak through, [`text-to-socket-engine`](https://github.com/AmadeusITGroup/Assistive-Webdriver/tree/master/components/text-to-socket-engine)
(see [Credits](#credits)), sends the screen reader's speech output to a TCP port instead of an
audio device. The bridge listens on that port, records everything it says with timestamps and
exposes the recording through an **HTTP API** and a **web UI**.

The bridge also starts a **Playwright server**, so remote test runners and
AI agents can open a browser *on the same machine where the screen reader is running*,
interact with a page, and then check what the screen reader announced. For keys that the screen
reader itself must see (its own commands), the bridge can send **native OS input**.

```mermaid
flowchart LR
    accTitle: How speech gets from the screen reader to you
    accDescr: NVDA or JAWS speaks through the socket voice, which sends the text over TCP to the bridge on the Windows VM. Playwright tests and AI agents drive the VM's browser and read the speech through the bridge. You watch the speech live in its web UI.
    SR["NVDA / JAWS"] -- "speech" --> Voice["socket voice"]
    Voice -- "text over TCP" --> Bridge["bridge<br/>(Windows VM)"]
    Tests["Playwright tests"] -- "drive the VM's browser,<br/>read the speech" --> Bridge
    Agent["AI agent"] -- "drives the VM's browser,<br/>reads the speech" --> Bridge
    Person["you, in the web UI"] -- "watch the speech live" --> Bridge
```

<details>
<summary>The full picture: every component and connection</summary>

```mermaid
flowchart LR
    accTitle: Every component and connection
    accDescr: The components on the Windows VM and on the remote machine or CI, with the bridge in the middle. The list after the diagram names every connection.
    subgraph VM["Windows VM (interactive user session)"]
        SR["JAWS / NVDA"]
        Voice["text-to-socket-engine<br/>(SAPI 5 voice)"]
        Bridge["bridge (this project)<br/>HTTP API + UI :5151"]
        Input["native input<br/>(#64;jitsi/robotjs, koffi:<br/>keys, clicks, window focus)"]
        PWS["Playwright server<br/>(loopback)"]
        Browser["Browser<br/>(Chrome, Edge, ...)"]

        SR -- "SAPI 5" --> Voice
        Voice -- "TCP :4449" --> Bridge
        Bridge -- "supervises, passes through" --> PWS
        Bridge --> Input
        Input -- "OS mouse / keys" --> SR
        Input -- "OS mouse / keys" --> Browser
        PWS -- drives --> Browser
        SR -. reads .-> Browser
    end

    subgraph Remote["Remote machine / CI"]
        Tests["Playwright tests"]
        Lib["client lib<br/>+ Playwright fixture"]
        Agent["AI agent"]
        CLI["screenreader-speech-capture-client CLI"]
        Viewer["person with a browser"]

        Tests --> Lib
        Agent -- "shell" --> CLI
    end

    Lib -- "HTTP / SSE" --> Bridge
    CLI -- "HTTP / SSE" --> Bridge
    Viewer -- "web UI /ui (HTTP / SSE)" --> Bridge
    Lib -- "WebSocket /playwright" --> Bridge
    Agent -- "Playwright CLI: WebSocket /playwright" --> Bridge
```

The same connections as a list. On the Windows VM, in an interactive user session:

- **JAWS or NVDA** reads the browser and speaks through SAPI 5 to the socket voice,
  `text-to-socket-engine`.
- **The socket voice** sends the text to the bridge over TCP, port 4449.
- **The bridge** (this project) serves the HTTP API and the web UI on port 5151. It supervises the
  Playwright server and passes connections through to it.
- **The Playwright server** listens on loopback only and drives the browser (Chrome, Edge, …).
- **Native input** (`@jitsi/robotjs` and `koffi`), used by the bridge, sends mouse and key input of
  the operating system to the screen reader and the browser, and brings windows to the front.

On the remote machine or in CI, everything connects to the bridge:

- **Playwright tests** use the client library with its Playwright fixture. It reads the speech over
  HTTP and SSE, and drives the browser through the WebSocket `/playwright`.
- **An AI agent** runs the `screenreader-speech-capture-client` CLI in a shell, which uses HTTP and SSE.
  It drives the browser with the Playwright CLI, through the WebSocket `/playwright`.
- **A person with a browser** opens the web UI under `/ui`, over HTTP and SSE.

</details>

## What the bridge provides

- **Recorded speech** from NVDA or JAWS, one entry per spoken phrase, with timestamps.
- **HTTP API + live stream** to read, wait for and clear the recorded speech. For scripts of your own,
  the [client](packages/client/README.md) package has a [TypeScript library](docs/usage/client-api.md) and a
  [CLI](docs/usage/client-cli.md).
- **Remote browser** on the screen reader's machine through a Playwright server.
- **Native input** for screen reader commands (`Insert+T`, browse mode `H`) that Playwright can't send.

## Requirements

**Use an isolated test machine:** by default the bridge listens on all network interfaces, there is no
authentication, and anyone who can reach the bridge's port can control the machine's desktop
([Security](docs/usage/security.md)).

- **The screen reader's machine:** Windows 10 or 11 (usually a VM) with
  [NVDA](https://www.nvaccess.org/download/) (free) or JAWS, Node.js ≥ 24.13.1 and an interactive,
  unlocked desktop session. You need administrator rights to register the voice and open the
  firewall, and internet access on the first start, which downloads Playwright and Chromium (a few
  hundred MB each). The voice is a third-party package with prebuilt DLLs that this project doesn't
  build or review ([Security](docs/usage/security.md#the-socket-voice)).
  All of it: [VM setup](docs/usage/vm-setup.md#requirements).
- **NVDA or JAWS:** speech capture works with both, and the Playwright fixture has the
  [key commands](docs/usage/client.md#screen-reader-keys) of both.
- **No Windows at hand?** [Try it with a fake voice](docs/implementation/development.md#try-it-without-windows).
- **Where tests or agents run:** any OS with Node.js ≥ 24.13.1 that can reach the VM's port 5151.
- **CI Setup:** If you intend to run the tests in CI, you must ensure the screen reader's machine has a visual login session. 

## Quick start

Every way starts with the **Windows VM** that runs the screen reader and the bridge. The web UI needs
nothing else; tests and agents usually run on a second machine (any OS).

### Set up the Windows VM

1. **Install Node.js ≥ 24.13.1**. Open a **new** PowerShell window, allow `npm` scripts to run ([why & alternatives](docs/usage/vm-setup.md#nodejs-in-powershell)), and verify the version:
   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   node -v   # v24.13.1 or newer
   ```

2. **Run the setup script:** Use the [automated setup script](docs/usage/vm-setup.md#setup-script) to register the `sscEnglish` and `sscGerman` socket voices and install the bridge. It asks for the address or subnet of the machine that runs your tests or agents, and adds a firewall rule that opens port `5151` to that address or subnet only. If you leave it empty, it adds no rule; you can run the script again later to add one. Existing firewall rules stay as they are.

   Then **start the bridge** with the desktop shortcut **Screenreader speech capture** that the script
   created, or run `screenreader-speech-capture-bridge` in a normal PowerShell, and leave its window
   open. The first start downloads Playwright and Chromium, which takes a few minutes.

3. Install NVDA or JAWS. **The screen reader's speech goes silent** once you select the socket voice: this voice
   produces no audio. If you rely on speech on this machine,
   [create a separate profile first](docs/usage/vm-setup.md#before-you-select-the-socket-voice), and read how to
   [get an audible voice back](docs/usage/vm-setup.md#getting-an-audible-voice-back).

   Then select the socket voice: NVDA lists it as
   **"Text To Socket 127.0.0.1:4449 (English)"** or **"… (German)"**, JAWS as **`sscEnglish`** or
   **`sscGerman`**
   ([names](docs/usage/vm-setup.md#voice-names-in-nvda-and-jaws),
   [steps](docs/usage/vm-setup.md#screen-reader-setup)).
4. Press `Insert+T` (the screen reader reads the window title) and watch the text arrive in the web
   UI at <http://localhost:5151/ui/> (also reachable under the VM's IP address). 

The [VM setup checklist](docs/usage/vm-setup.md#checklist) has the same steps in more detail and goes
on with preparing the VM.

Something different? The [VM setup](docs/usage/vm-setup.md) has the details and
[Troubleshooting](docs/usage/troubleshooting.md) the common problems.

Once the VM is all setup, go on with the [web UI](#web-ui), [Playwright tests](#playwright-tests) or
[AI agents](#ai-agents).

### Web UI

Nothing to install: the bridge serves it at `http://<vm-ip>:5151/ui/`. Best open it on your own machine:
on the VM (<http://localhost:5151/ui/>) it works too, but there the screen reader also reads the UI, and
that is recorded.

**To try a page by hand:**

1. In the **Sessions** pane, select the play button (**Start a session**), enter a name and select
   **Start**, so this try has a log of its own.
2. On the VM, open your page in a browser and use it with the keyboard. Each phrase the screen reader
   speaks appears in the log, with its time.
3. End the session with the same button.

**To watch a test or an agent**, just open the page. Tests with the fixture and audits by the agent
skills start a session of their own, and the page follows it. Don't start a session meanwhile: that
[ends theirs](docs/usage/speech-capture.md#sessions).

![The web UI's Monitor page following a Playwright test: the log shows each key press as a marker, followed by what the screen reader said. After “keys: Enter” on the “Place order” button come “alert Enter your email address” and the email field with that error. The pane beside it lists this session and two earlier tests.](docs/usage/images/web-ui-test-monitor.png)

Search, export and sending keys from the UI are planned ([Later](docs/ROADMAP.md#later)).
More: [Web UI](docs/usage/web-ui.md).

### Playwright tests

On the machine that runs the tests:

1. In your test project, install the client (`npm view @screenreader-speech-capture/client version`
   prints the newest), point it at the VM and wait until the bridge is ready:

   ```bash
   npm i -D @screenreader-speech-capture/client@<version> @types/node
   npx @screenreader-speech-capture/client config set url http://<vm-ip>:5151
   npx @screenreader-speech-capture/client status --wait-ready --timeout 10m
   ```

   It prints the bridge's state once its first start is done:

   ```text
   bridge     <version> (API 1.46), ready
   tcp        127.0.0.1:4449 listening, 1 voice connection, windows-1252, last speech 2026-12-02T09:14:03.120Z
   buffer     4 of 10000 entries (seq 1796235127159-1796235127162)
   session    none current, 0 in the buffer
   playwright 1.66.1 running, port 3000
   input      keys/clicks on (robotjs), focus on (koffi)
   ```

   A timeout here is usually the [firewall](docs/usage/vm-setup.md#firewall). `0 voice connections`
   means the screen reader hasn't spoken through the socket voice yet.

2. Install the `@playwright/test` version that has the same major and minor version as the
   bridge's Playwright:

   ```bash
   npm i -D @playwright/test@1.66.1
   ```
   
    Alternatively change the bridge's Playwright version to match your local one in the [config](docs/usage/configuration.md).

3. Add a config and a first test. It brings its own page, so only the VM is needed:

   ```ts
   // playwright.config.ts
   import { defineConfig } from '@playwright/test';

   // One screen reader, one foreground window: tests run one after the other.
   // Reading a page aloud can take longer than the default 30 s for a test.
   export default defineConfig({ testDir: 'tests', workers: 1, timeout: 90_000 });
   ```

   ```ts
   // tests/speech.spec.ts
   import { test, expect } from '@screenreader-speech-capture/client/playwright';

   const html = '<!doctype html><title>Demo</title><button>Send order</button>';

   test('the button is announced', async ({ page, screenReader: { speech, gotoAndListen } }) => {
     // The screen reader reads the page after it has loaded: record that as a step of its own,
     // or that speech can satisfy the next assertion.
     const url = `data:text/html,${encodeURIComponent(html)}`;
     await gotoAndListen(url);
     const { text } = await speech.record(() => page.getByRole('button').focus());
     expect(text).toMatch(/Send order/);
   });
   ```

4. Run it. The browser opens on the VM, and the report has each test's speech attached:

   ```bash
   npx playwright test
   ```

**Testing a local dev server:** Because the browser runs inside the Windows VM, `localhost` resolves to the VM itself—not your test machine. To let the VM's browser reach a dev server running on your test machine (e.g., `localhost:3000`), forward loopback traffic in `playwright.config.ts` ([other networking options](docs/usage/playwright-server.md#reaching-the-app-under-test)):

```ts
use: {
  baseURL: 'http://localhost:3000',
  speechCaptureExposeNetwork: '<loopback>', // tunnels the VM's localhost to your test machine
},
```
Already have a Playwright suite with fixtures of its own, such as a login?
[Add the speech fixture to it](docs/usage/client.md#adding-it-to-an-existing-suite).

The test asserts on the button's name only: what the screen reader says around it depends on the
screen reader, its language and its settings ([Writing robust tests](docs/usage/writing-tests.md)).
It records the page load first, so that what is read then can't pass the assertion
([Let the page finish loading](docs/usage/writing-tests.md#let-the-page-finish-loading)).
Next: [Setting up a test project](docs/usage/client.md#setting-up-a-test-project), the
[Playwright fixture](docs/usage/client.md#playwright-fixture) and the
[example tests](examples/playwright). To watch the speech live in a terminal:
`npx @screenreader-speech-capture/client tail --since 0`.

### AI agents

With [Claude Code](https://claude.com/claude-code), on the machine it runs on. Everything installs
globally, so it doesn't matter which folder you start Claude Code in. The bridge's
[Setup page](docs/usage/web-ui.md#instructions) (`http://<vm-ip>:5151/ui/setup/instructions`) shows
these commands with the VM's address and Playwright version filled in.

1. Install the client's CLI, pinned (`npm view @screenreader-speech-capture/client version` prints
   the newest), point it at the VM and check it:

   ```bash
   npm i -g @screenreader-speech-capture/client@<client-version>
   screenreader-speech-capture-client config set url http://<vm-ip>:5151
   screenreader-speech-capture-client status
   ```

2. Install Playwright in the version of the bridge's Playwright server: the `playwright` line of
   `status` (`1.66.1` above; the major and minor must match). It drives the browser on the VM, so
   it needs no browser download:

   ```bash
   npm i -g playwright@<playwright-version>
   ```

3. Install the skills. `screenreader-testing` is this repo's plugin marketplace; it also installs the
   `app-dossier` plugin, from npm:

   ```bash
   claude plugin marketplace add TimoSto/screenreader-speech-capture
   claude plugin install screenreader-speech-capture@screenreader-testing
   ```

4. Restart the Claude Code session and ask for a test:

   ```text
   /screenreader-speech-capture:screenreader-audit Check the contact form on https://example.com/contact
   ```

   You need no [dossier](docs/usage/dossiers.md) for this: the skill asks what it needs to know. It
   checks the setup, asks whether the address is a test system, agrees a short plan with you, and
   after your yes it presses keys on the VM and writes a report of what NVDA or JAWS said.

Use a test system: the skills send real keys to the VM and operate the page
([Safety](docs/usage/agents.md#safety)). The browser runs on the VM, so it must reach the
address: for a dev server on your machine, see
[Reaching a local dev server](docs/usage/agents.md#reaching-a-local-dev-server).

| Skill | What it does |
|---|---|
| [`screenreader-audit`](docs/usage/agents.md#agent-skills) | Tests a workflow by keyboard with NVDA or JAWS and reports what was announced |
| [`explorative-screenreader-test`](docs/usage/agents.md#exploring-a-page-explorative-screenreader-test) | Explores a page with the screen reader when there is no plan yet, and proposes workflows |
| [`dossier-author`](docs/usage/agents.md#writing-dossiers-dossier-author) | Writes down with you what a page is for and how it is used, for later audits (from the plugin `app-dossier`, installed along) |
| [`write-playwright-tests`](docs/usage/agents.md#tests-from-an-audit-write-playwright-tests) | Turns a finished audit into Playwright tests |
| [`review-speech-transcript`](docs/usage/agents.md#reviewing-a-transcript-review-speech-transcript) | Reviews the text of a saved run's speech |

**Another agent?** It can use the same CLI, with the Playwright CLI, without the skills: [Agent setup](docs/usage/agents.md#setup)
and [Agent loop](docs/usage/agents.md#agent-loop). More: [Agent skills](docs/usage/agents.md#agent-skills).

> The skills' names, arguments and the CLI they call follow semver; their wording and the reports they write may change in any release ([Compatibility promise](docs/usage/compatibility.md#the-agent-skills)).

## Documentation

The [documentation index](docs/README.md) lists everything, split into **usage** (setup, API,
client, Playwright, agents) and **implementation** (architecture, decisions, development), each
with sequence diagrams of the main flows.

Start with the [VM setup](docs/usage/vm-setup.md) (socket voice, NVDA / JAWS, running the bridge), then
read on for your way:

- **Web UI:** [Web UI](docs/usage/web-ui.md) (sessions, live log, settings)
- **Playwright tests:** [Test client](docs/usage/client.md) (test project, cursor, fixture), then
  [Writing robust tests](docs/usage/writing-tests.md) (page load, browse and focus mode, assertions)
- **AI agents:** [Agents](docs/usage/agents.md) (setup, agent loop, skills), then
  [App dossiers](docs/usage/dossiers.md) (what the skills know about your app)

[Troubleshooting](docs/usage/troubleshooting.md) has the common problems and fixes.
The [Glossary](docs/usage/glossary.md) explains the terms (seq, cursor, session, marker, …). Also:

- [WCAG criteria](docs/usage/wcag.md): what the speech can show for each, and what it can't
- [HTTP API](docs/usage/http-api.md) and its [flows](docs/usage/flows/http.md)
- [Roadmap](docs/ROADMAP.md): what works today
- [Development](docs/implementation/development.md): building and testing without Windows

## Accessibility

Accessibility is a priority of this project. The [Accessibility statement](ACCESSIBILITY.md) says what
we aim for, what is known not to work and how to report a barrier.

## Contributing

Everyone is welcome to contribute: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

There is **no authentication**. Anyone who can reach the ports can read the speech, control the
desktop and effectively run programs on the machine where the bridge runs. Use it only on isolated test VMs or networks
([details](docs/usage/security.md)).

Found a vulnerability? Please don't open a public issue: the [security policy](SECURITY.md) says how to
report it privately.

## Credits

Many thanks to the maintainers of
[Assistive-Webdriver](https://github.com/AmadeusITGroup/Assistive-Webdriver) (MIT). The socket
voice this project relies on,
[`text-to-socket-engine`](https://github.com/AmadeusITGroup/Assistive-Webdriver/tree/master/components/text-to-socket-engine),
is their work, and their repository is where we found the idea of testing with a screen reader by
sending its speech to a TCP socket.

The bridge, web UI and test client around that voice are this project's own implementation.

## License

[MIT](LICENSE).
