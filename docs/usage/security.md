# Security

**Only trusted users and machines may reach the HTTP port (`5151`):** whoever can reach it has full
control of the VM, through the Playwright server and the input API.

There is **no authentication**. The bridge's HTTP port (`5151`) is the only one
reached from other machines: the API and the [Playwright server and MCP](playwright-mcp.md),
which the bridge passes through on `/playwright` and `/playwright-mcp`. Anyone who can reach it
can:

- read what the screen reader said and change the configuration,
- **run programs on the VM**: Playwright's `run-server` accepts launch options from the client,
  such as `executablePath` and `args`, so access to `/playwright` is effectively remote command execution,
- control a browser through MCP, and the desktop through the native input endpoints.

Whoever can change the configuration also picks which published `playwright` version the bridge
installs and runs, older ones with known issues included. That adds nothing to the access that
`/playwright` already gives. The package name is fixed, the version must be an exact version number, and
npm install scripts are off, so no other package and no command line text gets in.

Use it only on isolated test VMs or networks, such as a host-only virtual network, and limit the
[firewall rule](vm-setup.md#firewall) to the machines that need the port. The connection is plain
HTTP. An optional shared-secret token is on the roadmap.

**The recorded speech can contain secrets:** whatever the screen reader reads from a page, and typed
text where typing echo is on. It stays in the bridge's buffer, and the Playwright fixture
[attaches each test's transcript](client.md#playwright-fixture) to the report. Use test accounts and
test data.

## The socket voice

[`text-to-socket-engine`](https://www.npmjs.com/package/text-to-socket-engine) is a third-party
package from another project, and what it installs are prebuilt DLLs. This project doesn't build
or review them. You register them with **administrator rights**, and the screen reader then loads
them. The setup steps, the [setup script](vm-setup.md#setup-script) and the web UI therefore install
one pinned version, so a newer release doesn't reach your VM unnoticed. Check a version before you
move to it, and install the voice only on a test VM. The script keeps a voice package that is
already installed, whatever its version.

## Anyone on the VM can fake speech

The speech port (`4449`) has **no authentication** either: whatever connects and sends a line of
text is recorded as speech, and nothing tells it apart from the screen reader's. It listens on
`127.0.0.1` by default, so this takes something that runs on the VM:

- any program on the VM, of any user,
- a web page open in a browser on the VM. A page can't speak the voice's protocol, but it can send
  an HTTP request to the port, and the bridge records each line of it, the body included. The
  [checks below](#host-and-origin) don't apply to this port. (Tried with a page on `localhost` in
  headless Chromium; a browser may restrict this for pages from other sites, which is not tested.)

So a page under test could make an assertion pass, or put text in front of an
[agent](agents.md) that reads the speech. Open only pages you trust on the VM, treat recorded speech
as untrusted input, and keep [`--tcp-host`](configuration.md) on loopback: on another address, other
machines can fake speech too.

## Host and origin

An isolated network doesn't protect against the pages the VM's own browser opens. Such a page can
point a domain of its own at the bridge (DNS rebinding) and so read the API like a page of the
bridge, or send a form to it. The bridge refuses both with `403 FORBIDDEN`:

- **Host:** the API only answers requests whose `Host` header is an IP address, `localhost`, this
  machine's name (`os.hostname()`, also without its domain), or a name in
  [`http.allowedHosts`](configuration.md) (`--allowed-hosts`). Clients that reach the bridge
  through another DNS name need it there. `["*"]` turns the check off.
- **Origin:** `POST`, `PUT` and `DELETE` requests that carry an `Origin` header must come from the
  bridge's own address (`http://<host>:<port>`, as in their `Host` header). On `/playwright` and
  `/playwright-mcp` this holds for **every** request, reads and WebSocket handshakes included: a
  page may open a WebSocket to any address, and MCP answers reads with an event stream. Clients
  outside a browser (the test client, Playwright, MCP clients, `curl`) send no `Origin` and are
  not affected.
- **Fetch site:** a page can also make the browser send a read without any `Origin`, for example
  `<img src="http://127.0.0.1:5151/api/v1/speech/wait?regex=…">`. The page never sees the answer,
  but the bridge would still do the work: a regular expression such as `(.*)*!` blocks it for
  minutes. So the API, `/playwright` and `/playwright-mcp` refuse every request whose
  `Sec-Fetch-Site` header is `cross-site` or `same-site`. Browsers send that header on each
  request and pages can't remove it. `same-site` counts too, because ports don't: a page on
  `localhost:8080` is on the bridge's site. The web UI's own requests are `same-origin`, an
  address typed into the browser is `none`, and clients outside a browser send no such header;
  all of them pass. The web UI's pages themselves stay open to links from other sites.

The Playwright server and MCP themselves listen on `127.0.0.1` (ports `3000` and `8931`), so other
machines can only reach them through the bridge and its checks. A page in the VM's own browser
can still reach those loopback ports directly. That is a known limit; the planned shared-secret
token is the answer to it.

## The web UI's Content Security Policy

Every page of the [web UI](web-ui.md) is sent with a `Content-Security-Policy` header
(`csp` in `packages/ui/vite.config.ts`):

- **Scripts** only come from the UI itself. SvelteKit gives its own inline script a nonce, and so
  does `app.html` for the script that applies the saved theme before the first paint. A script that
  got into a page any other way (for example through text the page shows) doesn't run.
- **No framing** (`frame-ancestors 'none'`): no other page can show the UI in a frame, so nobody can
  lay a decoy over its buttons (delete session, clear speech) and get them clicked.
- **Connections, fonts and images** only go to the UI's own address (`img-src` also allows `data:`).
  The UI only talks to its own BFF, which calls the bridge from the server.
- **Styles** still allow inline ones: Svelte and `@material/web` set `style` attributes.
