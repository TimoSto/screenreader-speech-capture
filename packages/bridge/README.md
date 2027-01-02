# @screenreader-speech-capture/bridge

Capture what a screen reader says (JAWS / NVDA via a SAPI 5 socket voice) and expose it over HTTP for automated tests.

The bridge runs on a Windows VM next to the screen reader. It receives the speech on a TCP port (default 4449), records it, and serves it over an HTTP API with a live SSE feed (default 5151). It also supervises a Playwright server, and can send native mouse and keyboard input.

## Quick start

On the Windows machine, in a normal (non-elevated) prompt of the logged-in user:

```bash
npm i -g @screenreader-speech-capture/bridge@<version>
screenreader-speech-capture-bridge
```

Pin the version and install globally rather than using `npx`, which picks up new versions on every
start. If PowerShell says that running scripts is disabled, see
[Node.js in PowerShell](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md#nodejs-in-powershell).
It needs Node.js ≥ 24.13.1, the [socket voice](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md#socket-voice-setup)
selected in NVDA or JAWS, and internet access on the first start (it installs Playwright and Chromium).
Follow the [setup checklist](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md#checklist).

## What it serves

| Port | What |
|---|---|
| `5151` (HTTP, all interfaces) | The HTTP API (`/api/v1`), the web UI (`/ui/`) and the Playwright server (`/playwright`) |
| `4449` (TCP, loopback) | The socket voice's speech |

`screenreader-speech-capture-bridge --help` lists the options; they can also be set by environment
variable or config file ([Configuration](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/configuration.md)).

## Security

There is **no authentication**. Anyone who can reach port 5151 can read the speech, send keys and
clicks to the desktop and drive a browser on the machine. Run it only on isolated test VMs or networks
([Security](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/security.md)).

## Compatibility

From 1.0.0 on, the package follows semver: a change that breaks the HTTP API, the command line flags,
the environment variables or the config file is a major version. What exactly is covered:
[Compatibility promise](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/compatibility.md).
The client is versioned independently: whether it works with a bridge depends only on the API version.

## Links

- [Repository](https://github.com/TimoSto/screenreader-speech-capture)
- [All documentation](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/README.md)
- [VM setup](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/vm-setup.md)
- [HTTP API](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/http-api.md)
- [Test client for your tests](https://www.npmjs.com/package/@screenreader-speech-capture/client)

## License

[MIT](https://github.com/TimoSto/screenreader-speech-capture/blob/main/LICENSE)
