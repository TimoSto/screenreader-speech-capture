# screenreader-speech-capture

Capture what a screen reader **says**, and make it available to automated tests.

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
> still design.

## What it does

- **Records speech** from NVDA or JAWS, one entry per spoken phrase, with timestamps.
- **HTTP API + live stream** to read, wait for and clear the recorded speech, plus a **web UI** to watch them by session (more of the UI is planned, [M5](docs/ROADMAP.md#m5-web-ui-)).
- **Test client**: a TypeScript library with a Playwright fixture (`waitForOutput('Submit, button')`) and a CLI for scripts and AI agents.
- **Remote browser** on the screen reader's machine through a Playwright server and Playwright MCP.
- **Native input** for screen reader commands (`Insert+T`, browse mode `H`) that Playwright can't send.

## Requirements

- **The screen reader's machine:** Windows 10 or 11 (usually a VM) with NVDA or JAWS, Node.js ≥ 22.12, an
  interactive desktop session.
- **Where tests or agents run:** any OS with Node.js ≥ 20 that can reach the VM's port 5151.

## Quick start

On the Windows VM:

```powershell
# 1. the socket voice (administrator prompt)
npm install -g text-to-socket-engine
text-to-socket-engine-register

# 2. the bridge (normal, non-elevated user session), pinned
npm i -g @screenreader-speech-capture/bridge@<version>
screenreader-speech-capture-bridge
```

The `npm warn install-scripts` line for `@jitsi/robotjs` is
[expected](docs/usage/vm-setup.md#the-install-scripts-warning).

3. In NVDA or JAWS, select the voice **"Text To Socket 127.0.0.1:4449"**. A German JAWS lists it
   only once it is [marked as German](docs/usage/vm-setup.md#a-german-voice).
4. Make the screen reader speak and watch the text arrive live in the web UI at
   <http://localhost:5151>, or with `npx -y @screenreader-speech-capture/client@<version> tail`.

The full list (firewall, VM settings, checks) is the [setup checklist](docs/usage/vm-setup.md#checklist).

In your test project (see the [Playwright fixture](docs/usage/client.md#playwright-fixture) and the
[example tests](examples/playwright)):

```ts
import { test, expect } from '@screenreader-speech-capture/client/playwright';

test('submit button is announced', async ({ page, speech }) => {
  await page.goto('https://example.org/form');
  const { entries } = await speech.record(() =>
    page.getByRole('button', { name: 'Submit' }).focus(),
  );
  expect(entries.map((e) => e.text)).toContain('Submit, button');
});
```

Run the tests with `workers: 1`, and with a `@playwright/test` of the same major and minor version
as the bridge's Playwright: [Setting up a test project](docs/usage/client.md#setting-up-a-test-project). The
[example project](examples/playwright) has all of it.

For an **AI agent**: point its MCP client at `http://<vm>:5151/playwright-mcp` to drive the browser,
and give it the CLI (`npm i -g @screenreader-speech-capture/client@<version>`) to send screen reader
commands and read what was said: [Agents](docs/usage/agents.md).

## Documentation

The [documentation index](docs/README.md) lists everything, split into **usage** (setup, API,
client, Playwright, agents) and **implementation** (architecture, decisions, development), each
with sequence diagrams of the main flows. Good places to start:

- [VM setup](docs/usage/vm-setup.md): socket voice, NVDA / JAWS, running the bridge
- [Test client](docs/usage/client.md): library, Playwright fixture, CLI
- [HTTP API](docs/usage/http-api.md) and its [flows](docs/usage/flows/http.md)
- [Agents](docs/usage/agents.md): the CLI loop with Playwright MCP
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
