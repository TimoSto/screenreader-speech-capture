# screenreader-speech-capture

Capture what a screen reader **says**, and make it available to automated tests.

No Windows at hand? [Try it with a fake voice](docs/implementation/development.md#try-it-without-windows).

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

> **Status: work in progress.** The [Roadmap](docs/ROADMAP.md) shows what works today and what is
> still design. The example and screen reader tests are for NVDA; JAWS has only been tried by hand,
> where it worked.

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

## Requirements

- **The screen reader's machine:** Windows 10 or 11 (usually a VM) with
  [NVDA](https://www.nvaccess.org/download/) (free) or JAWS, Node.js ≥ 22.12 and an interactive,
  unlocked desktop session. You need administrator rights to register the voice and open the
  firewall, and internet access on the first start, which downloads Playwright and Chromium (a few
  hundred MB each). All of it: [VM setup](docs/usage/vm-setup.md#requirements).
- **Where tests or agents run:** any OS with Node.js ≥ 20 that can reach the VM's port 5151.

## Quick start

### On the Windows VM

1. Install Node.js ≥ 22.12.
2. In an **administrator** prompt, install and register the socket voice:

   ```powershell
   npm install -g text-to-socket-engine
   text-to-socket-engine-register
   ```

3. In a **normal** (non-elevated) prompt, install a pinned version of the bridge and start it.
   `npm view @screenreader-speech-capture/bridge version` prints the newest one:

   ```powershell
   npm i -g @screenreader-speech-capture/bridge@<version>
   screenreader-speech-capture-bridge
   ```

   The `npm warn install-scripts` line for `@jitsi/robotjs` is
   [expected](docs/usage/vm-setup.md#the-install-scripts-warning). The first start downloads
   Playwright and Chromium in the background, which takes a few minutes; the bridge's API answers
   meanwhile.

4. [Open the firewall](docs/usage/vm-setup.md#firewall) for port 5151. Without this, other machines
   only get timeouts. The port has **no authentication**: open it to your test machine only
   ([Security](#security)).
5. In NVDA or JAWS, select the voice **"Text To Socket 127.0.0.1:4449"**
   ([steps](docs/usage/vm-setup.md#screen-reader-setup)). **The screen reader goes silent**, because
   this voice produces no audio. To get your audible voice back easily, create a separate profile for
   the socket voice. A German JAWS lists it only once it is
   [marked as German](docs/usage/vm-setup.md#a-german-voice).
6. Make the screen reader speak and watch the text arrive in the web UI at
   <http://localhost:5151>:

   ![The web UI's Monitor page: a session with four captured phrases and their times](docs/usage/images/web-ui-monitor.png)

### On the machine that runs the tests

In your test project, install the client (`npm view @screenreader-speech-capture/client version`
prints the newest version), point it at the VM and wait until the bridge is ready:

```bash
npm i -D @screenreader-speech-capture/client@<version> @types/node
npx @screenreader-speech-capture/client config set url http://<vm-ip>:5151
npx @screenreader-speech-capture/client status --wait-ready --timeout 600000
```

`status` waits until the first start has installed Playwright (up to 10 minutes here), then prints
the bridge's state. Its `playwright` line starts with the Playwright version the bridge runs. Your
`@playwright/test` must have the same major and minor version, so install that one:

```bash
npm i -D @playwright/test@<playwright-version>   # 1.65.1 unless the bridge's was changed
npx @screenreader-speech-capture/client tail --since 0
```

`tail` prints what the screen reader has said so far and then follows it (Ctrl+C ends it):

```text
#1796235127159 Checkout, document
#1796235127160 heading, level 1, Checkout
#1796235127161 Name, edit, blank
#1796235127162 Submit, button
```

Then add a config and a first test. It brings its own page, so only the VM is needed:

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
  await page.goto(`data:text/html,${encodeURIComponent(html)}`);
  const { entries } = await speech.record(() => page.getByRole('button').focus());
  expect(entries.map((e) => e.text).join(' ')).toMatch(/Send order/);
});
```

```bash
npx playwright test
```

The browser opens on the VM. What the screen reader says around the button's name depends on the
screen reader, its language and its settings, so match what yours says. More:
[Setting up a test project](docs/usage/client.md#setting-up-a-test-project), the
[Playwright fixture](docs/usage/client.md#playwright-fixture), the
[example tests](examples/playwright) (German NVDA) and the
[setup checklist](docs/usage/vm-setup.md#checklist) for the VM.

For an **AI agent**: point its MCP client at `http://<vm>:5151/playwright-mcp` to drive the browser,
and give it the CLI to send screen reader commands and read what was said:
[Agent setup](docs/usage/agents.md#setup).

## Documentation

The [documentation index](docs/README.md) lists everything, split into **usage** (setup, API,
client, Playwright, agents) and **implementation** (architecture, decisions, development), each
with sequence diagrams of the main flows. Good places to start:

- [VM setup](docs/usage/vm-setup.md): socket voice, NVDA / JAWS, running the bridge
- [Test client](docs/usage/client.md): library, Playwright fixture, CLI
- [Writing robust tests](docs/usage/writing-tests.md): page load, browse and focus mode, assertions
- [HTTP API](docs/usage/http-api.md) and its [flows](docs/usage/flows/http.md)
- [Agents](docs/usage/agents.md): the CLI loop with Playwright MCP
- [Roadmap](docs/ROADMAP.md): what works today
- [Troubleshooting](docs/usage/troubleshooting.md): common problems and fixes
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
