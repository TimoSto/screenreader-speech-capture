# Remote Playwright

The Playwright server that the bridge runs and supervises.

Flows: [Playwright](flows/playwright-server.md).

It listens on `127.0.0.1` only. Clients reach it through the bridge's HTTP port (`5151`), on a
fixed path:

| Service | URL |
|---|---|
| Playwright server | `ws://my-test-vm:5151/playwright` |

The bridge passes the requests on unchanged, apart from the path and the `Host` header:

- The same [Host and origin](security.md#host-and-origin) rules apply as for the API. A name that
  isn't an IP address needs `http.allowedHosts`. A request from a web page with a foreign `Origin`
  is refused, even a read.
- A server that is disabled or not running yet answers `503 SERVICE_UNAVAILABLE`, in the API's
  [error format](http-api.md#errors).
- If the server ends in the middle of an answer, the bridge closes the connection. The client gets
  an error instead of waiting.

The bridge log's startup lines list the URL ([Line format](operations.md#line-format)). The shared
contract exports the path as `PLAYWRIGHT_PATH`.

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

### When a client vanishes

The browser closes when its client disconnects. A client that sleeps, loses power or drops off the
network doesn't say so, so the bridge checks idle connections (TCP keep-alive). If the client doesn't
answer for about 90 seconds, the bridge ends the connection, and Playwright closes the browser. With
Node.js older than 24.19 on the VM it takes about 40 seconds.

- **A client that only waits is safe**, for example at a breakpoint or while an agent thinks: its
  operating system answers.
- **A laptop that sleeps longer loses its browser**, with the pages and sign-ins in it. Connect again
  to get a new one.
- **It can take longer** if the connection broke while the bridge was sending data: then the VM's
  operating system decides when to give up, on Linux after about 15 minutes.
- **Behind an SSH tunnel or a proxy** it may go unnoticed: the bridge only sees whether that one
  answers.

Until the bridge notices, the old window stays open, and a
[focus](native-input.md#bringing-the-browser-to-the-front) without a title can pick it.

**Keep the test machine awake during a long run.** Locking its screen is fine, sleep is not: it also
freezes the tests. A running test may not keep a laptop awake, so turn off automatic sleep (many
laptops use it only on battery), or block it while the tests run:

- **Linux with GNOME:** `gnome-session-inhibit --inhibit suspend pnpm exec playwright test`
- **macOS:** `caffeinate -i pnpm exec playwright test`
- **Windows:** the power settings, or PowerToys Awake

The VM is different: [its screen must not lock either](vm-setup.md#prepare-the-vm).

### Version

Playwright's server only accepts a client with the same **major and minor** version
(`1.65.x` with `1.65.x`); the patch may differ.

- Set `--playwright-version` (or `playwright.version` in the config) to your test project's
  `@playwright/test` / `playwright` version.
- It must be an exact version like `1.66.1`, not a range or a tag.
- Without it, the bridge uses its bundled default (`DEFAULT_PLAYWRIGHT_VERSION`, currently
  `1.66.1`).
- `GET /api/v1/status` reports the version that runs.
- The web UI's [Settings](web-ui.md#playwright) page can set it too, and turn the server
  on and off.

The client package accepts `@playwright/test` **1.62.0 or later** (below 2) as its peer dependency,
so use a version from there on at both ends. Pre-releases (`alpha`, `beta`, `next`) are outside
that range: npm refuses them, pnpm warns. The bridge itself takes any exact version, but
versions below 1.62.0 are not supported: the bridge doesn't check for them today, and any later
release may refuse them ([Compatibility promise](compatibility.md#not-covered)).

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
