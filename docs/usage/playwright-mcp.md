# Remote Playwright & MCP

The Playwright server and Playwright MCP that the bridge runs and supervises.

Flows: [Playwright & MCP](flows/playwright-mcp.md).

Both listen on `127.0.0.1` only. Clients reach them through the bridge's HTTP port (`5151`), on
fixed paths:

| Service | URL |
|---|---|
| Playwright server | `ws://my-test-vm:5151/playwright` |
| Playwright MCP | `http://my-test-vm:5151/playwright-mcp` |

The bridge passes the requests on unchanged, apart from the path and the `Host` header:

- The same [Host and origin](security.md#host-and-origin) rules apply as for the API. A name that
  isn't an IP address needs `http.allowedHosts`. A request from a web page with a foreign `Origin`
  is refused, even a read.
- A service that is disabled or not running yet answers `503 SERVICE_UNAVAILABLE`, in the API's
  [error format](http-api.md#errors).
- If a service ends in the middle of an answer, the bridge closes the connection. The client gets
  an error instead of waiting.

The bridge log's startup lines list the URLs ([Line format](operations.md#line-format)). The shared
contract exports the paths as `PLAYWRIGHT_PATH` and `PLAYWRIGHT_MCP_PATH`.

## Playwright server

The bridge runs `playwright run-server --port 3000 --host 127.0.0.1` as a supervised child process.
[Operations](operations.md#child-service-crashes) covers its restarts and the process-tree kill.
Connect from anywhere with the same Playwright version, through the bridge:

```ts
// @playwright/test (playwright.config.ts): `headless` from `use` is sent to the server.
use: { headless: false, connectOptions: { wsEndpoint: 'ws://my-test-vm:5151/playwright' } }

// Plain `playwright`: launch options go in a header, `connect()` has no `headless` option.
const browser = await chromium.connect('ws://my-test-vm:5151/playwright', {
  headers: { 'x-playwright-launch-options': JSON.stringify({ headless: false }) },
});
```

Remote launches are **headless by default**. A headless browser has no window, so the screen reader
can't read it. Always launch with `headless: false`; the [fixture](client.md#playwright-fixture)
does this for you. The bridge doesn't install Playwright's headless-only browser. So a headless
launch fails with `Executable doesn't exist at …chrome-headless-shell` instead of running unseen.

### Reaching the app under test

The browser runs **on the VM**, so it resolves every address there: `http://localhost:3000` is the
VM's port 3000, not the dev server on the machine that runs the tests. Two ways to reach an app on
the test machine:

- **Tunnel it through the connection** with Playwright's
  [`exposeNetwork`](https://playwright.dev/docs/api/class-browsertype#browser-type-connect-option-expose-network).
  The browser's requests to the hosts you list go through the Playwright connection and are made
  from the test machine. No firewall rule on the test machine is needed. With the fixture, set
  `speechCaptureExposeNetwork`:

  ```ts
  // playwright.config.ts
  use: {
    speechCaptureExposeNetwork: '<loopback>', // localhost, *.localhost, 127.0.0.1, [::1]
    baseURL: 'http://localhost:3000',          // the dev server on the test machine
  }
  ```

  Without the fixture, pass `exposeNetwork` next to `wsEndpoint` in `connectOptions`, or to
  `chromium.connect()`. The value is a comma-separated list of rules: `<loopback>`, host names with
  wildcards (`*.test.internal`), or IP addresses. Each may have a port (`127.0.0.1:3000`). The
  bridge passes the tunnel on like any other traffic of the connection.
- **Make the app reachable from the VM**:
  1. Let the dev server listen on all interfaces, for example `vite --host`.
  2. Open its port in the test machine's firewall.
  3. Put the test machine's address, as the VM sees it, in `baseURL`. With libvirt / KVM that is
     the host's address on the VM's network, such as `192.168.122.1`. `ipconfig` on the VM shows
     it as the default gateway.

An app on the public internet or in a network the VM reaches needs neither.

The [MCP browser](#playwright-mcp) has no tunnel: an agent opens the app at an address the VM
reaches (the second way).

### Version

Playwright's server only accepts a client with the same **major and minor** version
(`1.65.x` with `1.65.x`); the patch may differ.

- Set `--playwright-version` (or `playwright.version` in the config) to your test project's
  `@playwright/test` / `playwright` version.
- It must be an exact version like `1.66.0`, not a range or a tag.
- Without it, the bridge uses its bundled default (`DEFAULT_PLAYWRIGHT_VERSION`, currently
  `1.66.0`).
- `GET /api/v1/status` reports the version that runs.
- The web UI's [Settings](web-ui.md#playwright-and-mcp) page can set it too, and turn the server
  on and off.

The client package accepts `@playwright/test` **1.62.0 or later** (below 2) as its peer dependency,
so use a version from there on at both ends. Pre-releases (`alpha`, `beta`, `next`) are outside
that range: npm refuses them, pnpm warns. The bridge itself takes any exact version; older ones are
not checked.

The [Playwright fixture](client.md#playwright-fixture) compares both versions before it connects.
If they don't match, it fails with `PlaywrightVersionError`, which names both versions and both
ways to fix it. It skips the check when it can't read the bridge's status or the server is
disabled: the connection then reports the problem.

### Install

The bridge installs what it needs automatically. Nobody has to run an install step:

1. **The package**, once per version: `npm install playwright@<version>` into
   `%LOCALAPPDATA%\screenreader-speech-capture\playwright\<version>`. On Linux and macOS the folder
   is `$XDG_CACHE_HOME` or `~/.cache`, then `screenreader-speech-capture/playwright/<version>`. npm
   install scripts are off. The install happens in a temporary folder that is renamed when it is
   complete, so an interrupted install leaves nothing half-done; a rename that a virus scanner
   blocks is retried for a few seconds. A version folder that lacks the package's `cli.js` (a
   quarantine, a partial delete) is replaced by a new install. Other damaged files are not noticed:
   delete the version folder. A folder that a killed bridge left behind
   (`<version>.tmp-<pid>-<time>`) is removed by a later install. An install step that runs longer
   than 10 minutes is killed together with everything it started.
2. **Playwright's Chromium** for that version, on every start of the service:
   `playwright install --no-shell chromium`. It downloads only when that build is missing (into
   Playwright's usual browser folder, `%LOCALAPPDATA%\ms-playwright`).

The first start of a new version takes a minute or two. The service is `starting` meanwhile, and
the output appears under `[playwright-server]` in the bridge log. If the install fails (offline,
proxy), the service retries it without end, up to 10 minutes apart
([Child service crashes](operations.md#child-service-crashes)). Branded Chrome / Edge are not installed
automatically: their installers need administrator rights ([VM setup](vm-setup.md#requirements)).

## Playwright MCP

The bridge runs [`@playwright/mcp`](https://github.com/microsoft/playwright-mcp) in HTTP mode as a
second supervised child service (same restarts and process-tree kill as the Playwright server):

```
node <bridge>/node_modules/@playwright/mcp/cli.js
  --port 8931 --host 127.0.0.1 --browser chromium --isolated
```

- MCP's own host check stays on (it accepts loopback names only): the bridge sends it a loopback
  `Host` and does the check for the clients' host names itself.
- `--browser chromium`: Playwright's Chromium (Chrome for Testing), which the bridge installs. MCP's
  default would be branded Chrome. The browser is headed, so the screen reader can read it.
- `--isolated`: every MCP session gets a fresh browser profile in memory. Nothing (cookies,
  logins) carries over between sessions, and several clients don't fight over one profile on disk.

Point an MCP client at the bridge's `/playwright-mcp` path (streamable HTTP). In Claude Code's
`.mcp.json` format ([the command for it](agents.md#setup)):

```json
{
  "mcpServers": {
    "playwright-vm": {
      "type": "http",
      "url": "http://my-test-vm:5151/playwright-mcp"
    }
  }
}
```

An agent can then drive the browser through MCP and read the screen reader output through the
CLI or the HTTP API above.

> The MCP browser and a browser started by a test through the Playwright server are **separate
> windows**. The screen reader reads whichever is in the foreground, so use only one at a time.
> After switching, bring the right one to the front with the CLI's `focus`
> ([Bringing the browser to the front](native-input.md#bringing-the-browser-to-the-front)).

### MCP version

`@playwright/mcp` is a dependency of the bridge, pinned to an exact version (`packages/bridge/
package.json`). A new MCP version comes with a new bridge release; it can't be configured. Unlike the
Playwright server, MCP has no client that must match its version: clients speak MCP over HTTP.
MCP brings its own Playwright, independent of `--playwright-version`. `GET /api/v1/status` reports
the version that runs. MCP can be turned on and off on the web UI's
[Settings](web-ui.md#playwright-and-mcp) page.

### MCP install

The package arrives with the bridge (`npm i -g @screenreader-speech-capture/bridge`). Only **the
Chromium of MCP's Playwright** is installed at runtime, on every start:
`cli.js install-browser --no-shell chromium`. It downloads only when that build is missing, into
`%LOCALAPPDATA%\ms-playwright` like the [Playwright server's](#install). It can be a different
build than the Playwright server's, so the first start may download a second Chromium.

The output appears under `[playwright-mcp]` in the bridge log.
