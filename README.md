# screenreader-speech-capture: Automated NVDA & JAWS Testing for Playwright & AI Agents

Capture what a screen reader says, and make it available to automated tests and AI agents. Implementing accessible UIs and testing them becomes much more comfortable.

`screenreader-speech-capture` is a bridge that runs on a Windows machine (usually a VM) next to **JAWS** or **NVDA**.
A third-party voice for SAPI 5, the Windows speech interface that screen readers can speak through, [`text-to-socket-engine`](https://github.com/AmadeusITGroup/Assistive-Webdriver/tree/master/components/text-to-socket-engine)
(see [Credits](#credits)), sends the screen reader's speech output to a TCP port instead of an
audio device. The bridge listens on that port, records everything it says with timestamps and
exposes the recording through an **HTTP API** and a **web UI**.

The bridge also starts a **Playwright server** and **Playwright MCP**, so remote test runners and
AI agents can open a browser *on the same machine where the screen reader is running*,
interact with a page, and then check what the screen reader announced. For keys that the screen
reader itself must see (its own commands), the bridge can send **native OS input**.

```mermaid
flowchart LR
    SR["NVDA / JAWS"] -- "speech" --> Voice["socket voice"]
    Voice -- "text over TCP" --> Bridge["bridge<br/>(Windows VM)"]
    Tests["your Playwright tests<br/>or AI agent"] -- "drive the VM's browser,<br/>read the speech" --> Bridge
```

<details>
<summary>The full picture: every component and connection</summary>

```mermaid
flowchart LR
    subgraph VM["Windows VM (interactive user session)"]
        SR["JAWS / NVDA"]
        Voice["text-to-socket-engine<br/>(SAPI 5 voice)"]
        Bridge["bridge (this project)<br/>HTTP API + UI :5151"]
        Input["native input<br/>(#64;jitsi/robotjs, koffi:<br/>keys, clicks, window focus)"]
        PWS["Playwright server<br/>(loopback)"]
        MCP["Playwright MCP<br/>(loopback)"]
        Browser["Browser<br/>(Chrome, Edge, ...)"]

        SR -- "SAPI 5" --> Voice
        Voice -- "TCP :4449" --> Bridge
        Bridge -- "supervises, passes through" --> PWS
        Bridge -- "supervises, passes through" --> MCP
        Bridge --> Input
        Input -- "OS mouse / keys" --> SR
        Input -- "OS mouse / keys" --> Browser
        PWS -- drives --> Browser
        MCP -- drives --> Browser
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
    Agent -- "MCP over HTTP /playwright-mcp" --> Bridge
```

</details>

> **Status: work in progress.** The [Roadmap](docs/ROADMAP.md) shows what works today and what is
> still design. The example tests run with NVDA and JAWS; the screen reader tests are for NVDA.

## Why

Use it when a test has to know what **NVDA or JAWS really say**:

- Rule checkers such as axe find violations in the DOM, and Playwright's accessibility snapshots show
  the browser's accessibility tree. Neither tells you what a screen reader makes of it.
- The screen reader runs on a Windows machine of its own. Your tests or agent can run anywhere that
  reaches it, and drive the browser there.

It doesn't replace a rule checker, and it covers neither VoiceOver, TalkBack nor Orca. Check the
[limitations](docs/usage/limitations.md) first.

## What it does

- **Records speech** from NVDA or JAWS, one entry per spoken phrase, with timestamps.
- **HTTP API + live stream** to read, wait for and clear the recorded speech, plus a **web UI** to watch them by session (more of the UI is planned, [M5](docs/ROADMAP.md#m5-web-ui-)).
- **Test client**: a TypeScript library with a Playwright fixture (`waitForOutput('Submit, button')`) and a CLI for scripts and AI agents.
- **Remote browser** on the screen reader's machine through a Playwright server and Playwright MCP.
- **Native input** for screen reader commands (`Insert+T`, browse mode `H`) that Playwright can't send.
- **Agent skills** for Claude Code (a plugin): audit a page with NVDA or JAWS, explore it by ear, write
  app dossiers, turn an audit into Playwright tests, and judge a run's transcript as a listener ([Agent skills](docs/usage/agents.md#agent-skill)).

## Requirements

- **The screen reader's machine:** Windows 10 or 11 (usually a VM) with
  [NVDA](https://www.nvaccess.org/download/) (free) or JAWS, Node.js ≥ 22.12 and an interactive,
  unlocked desktop session. You need administrator rights to register the voice and open the
  firewall, and internet access on the first start, which downloads Playwright and Chromium (a few
  hundred MB each). All of it: [VM setup](docs/usage/vm-setup.md#requirements).
- **No Windows at hand?** [Try it with a fake voice](docs/implementation/development.md#try-it-without-windows).
- **Where tests or agents run:** any OS with Node.js ≥ 22 that can reach the VM's port 5151.

## Quick start

You need two machines: the **Windows VM** with the screen reader, and the machine that **runs the
tests** (any OS). No Windows VM yet? [Getting a Windows VM](docs/usage/vm-setup.md#getting-a-windows-vm).
Working from a Mac, or over Remote Desktop? See [From a Mac](docs/usage/vm-setup.md#from-a-mac) and
[Remote Desktop](docs/usage/vm-setup.md#remote-desktop).

### On the Windows VM

After step 1, the [setup script](docs/usage/vm-setup.md#setup-script) can do steps 2 and 3.

1. Install Node.js ≥ 22.12 (`winget install OpenJS.NodeJS.LTS`). Then open a **new** PowerShell,
   allow the scripts `npm` starts through
   ([why, and alternatives](docs/usage/vm-setup.md#nodejs-in-powershell)) and check the version:

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   node -v   # v22.12.0 or newer
   ```

2. In an **administrator** prompt, install and register the socket voice, and open port 5151 for
   your test machine only, because the port has [no authentication](#security). Behind NAT,
   `<test-machine-ip>` differs from its usual address
   ([per hypervisor](docs/usage/vm-setup.md#networks-per-hypervisor)):

   ```powershell
   npm install -g text-to-socket-engine@0.0.3
   text-to-socket-engine-register
   New-NetFirewallRule -DisplayName "screenreader-speech-capture" `
     -Direction Inbound -Protocol TCP -LocalPort 5151 -Action Allow -Profile Any `
     -RemoteAddress <test-machine-ip>
   ```

3. In a **normal** (non-elevated) prompt, install the bridge, pinned to a version
   (`npm view @screenreader-speech-capture/bridge version` prints the newest), and start it:

   ```powershell
   npm i -g @screenreader-speech-capture/bridge@<version>
   screenreader-speech-capture-bridge
   ```

   The first start downloads Playwright and Chromium in the background, which takes a few minutes.
4. Install NVDA or JAWS and select the socket voice: NVDA lists it as
   **"Text To Socket 127.0.0.1:4449 (English)"** or **"… (German)"**, JAWS as **`sscEnglish`** or
   **`sscGerman`**
   ([names](docs/usage/vm-setup.md#voice-names-in-nvda-and-jaws),
   [steps](docs/usage/vm-setup.md#screen-reader-setup)). **The screen reader goes silent**: this
   voice produces no audio. On a machine where you rely on speech,
   [create a separate profile first](docs/usage/vm-setup.md#before-you-select-the-socket-voice).
5. Press `Insert+T` (the screen reader reads the window title) and watch the text arrive in the web
   UI at <http://localhost:5151/ui/>:

   ![The web UI's Monitor page: a session with four captured phrases and their times](docs/usage/images/web-ui-monitor.png)

The [VM setup checklist](docs/usage/vm-setup.md#checklist) numbers these steps the same way and goes
on with preparing the VM.

Something different? The [VM setup](docs/usage/vm-setup.md) has the details (a German JAWS, the
`npm warn install-scripts` line, the VM settings for unattended runs), and
[Troubleshooting](docs/usage/troubleshooting.md) the common problems.

### On the machine that runs the tests

1. In your test project, install the client (`npm view @screenreader-speech-capture/client version`
   prints the newest), point it at the VM and wait until the bridge is ready:

   ```bash
   npm i -D @screenreader-speech-capture/client@<version> @types/node
   npx @screenreader-speech-capture/client config set url http://<vm-ip>:5151
   npx @screenreader-speech-capture/client status --wait-ready --timeout 10m
   ```

   It prints the bridge's state once its first start is done:

   ```text
   bridge     0.1.0 (API 1.33), ready
   tcp        127.0.0.1:4449 listening, 1 voice connection, windows-1252, last speech 2026-12-02T09:14:03.120Z
   buffer     4 of 10000 entries (seq 1796235127159-1796235127162)
   session    none current, 0 in the buffer
   playwright 1.66.0 running, port 3000
   mcp        0.0.86 running, port 8931
   input      keys/clicks on (robotjs), focus on (koffi)
   ```

   A timeout here is usually the [firewall](docs/usage/vm-setup.md#firewall). `0 voice connections`
   means the screen reader hasn't spoken through the socket voice yet.

2. Install the `@playwright/test` version that has the same major and minor version as the
   bridge's Playwright, the first number on the `playwright` line:

   ```bash
   npm i -D @playwright/test@1.66.0
   ```

3. Add a config and a first test. It brings its own page, so only the VM is needed:

   ```ts
   // playwright.config.ts
   import { defineConfig } from '@playwright/test';

   // One screen reader, one foreground window: tests run one after the other.
   export default defineConfig({ testDir: 'tests', workers: 1 });
   ```

   ```ts
   // tests/speech.spec.ts
   import { test, expect } from '@screenreader-speech-capture/client/playwright';

   const html = '<!doctype html><title>Demo</title><button>Send order</button>';

   test('the button is announced', async ({ page, speech }) => {
     // The screen reader reads the page after it has loaded: record that as a step of its own,
     // or that speech can satisfy the next assertion.
     const url = `data:text/html,${encodeURIComponent(html)}`;
     await speech.record(() => page.goto(url), { firstWithin: 5000, quietFor: 3000 });
     const { text } = await speech.record(() => page.getByRole('button').focus());
     expect(text).toMatch(/Send order/);
   });
   ```

4. Run it. The browser opens on the VM, and the report has each test's speech attached:

   ```bash
   npx playwright test
   ```

**Your own app:** `localhost` in that browser is the VM. For a dev server on the test machine, set
this in the config's `use` ([other ways](docs/usage/playwright-mcp.md#reaching-the-app-under-test)):

```ts
use: { baseURL: 'http://localhost:3000', speechCaptureExposeNetwork: '<loopback>' },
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

For an **AI agent**: point its MCP client at `http://<vm>:5151/playwright-mcp` to drive the browser,
and give it the CLI to send screen reader commands and read what was said:
[Agent setup](docs/usage/agents.md#setup). Or install the [skills](docs/usage/agents.md#agent-skill),
which do this loop for it.

## Documentation

The [documentation index](docs/README.md) lists everything, split into **usage** (setup, API,
client, Playwright, agents) and **implementation** (architecture, decisions, development), each
with sequence diagrams of the main flows.

To write tests, read these in order:

1. [VM setup](docs/usage/vm-setup.md): socket voice, NVDA / JAWS, running the bridge
2. [Test client](docs/usage/client.md): setting up a test project, the cursor, the Playwright fixture
3. [Writing robust tests](docs/usage/writing-tests.md): page load, browse and focus mode, assertions
4. [Troubleshooting](docs/usage/troubleshooting.md): common problems and fixes

The [Glossary](docs/usage/glossary.md) explains the terms (seq, cursor, session, marker, …). Also:

- [Agents](docs/usage/agents.md): the CLI loop with Playwright MCP
- [HTTP API](docs/usage/http-api.md) and its [flows](docs/usage/flows/http.md)
- [Roadmap](docs/ROADMAP.md): what works today
- [Development](docs/implementation/development.md): building and testing without Windows

## Contributing

Everyone is welcome to contribute: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

There is **no authentication**. Anyone who can reach the ports can read the speech, control the
desktop and effectively run programs on the VM. Use it only on isolated test VMs or networks
([details](docs/usage/security.md)).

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
