# Security

**Only trusted users and machines may reach the HTTP port (`5151`):** whoever can reach it has full
control of the VM, through the Playwright server and the input API.

By default the bridge listens for HTTP on **all network interfaces** (`0.0.0.0`), so that tests and
agents on other machines can reach it. If everything that uses the bridge runs on the same machine,
start it with [`--http-host 127.0.0.1`](configuration.md): then no other machine can reach the port.

There is **no authentication**. The bridge's HTTP port (`5151`) is the only one
reached from other machines: the API and the [Playwright server](playwright-server.md),
which the bridge passes through on `/playwright`. Anyone who can reach it
can:

- read what the screen reader said and change the configuration,
- **run programs on the VM**, through the native input endpoints: keys and clicks reach the real
  desktop, so typing into the Run dialog is enough. The input endpoints are what makes access to
  the port equal to control of the VM,
- control a browser through the Playwright server: pages, cookies and logins of that
  browser, and local files through `file://` URLs. The Playwright server drops the launch options
  `args` and `executablePath` a client sends (the bridge doesn't start it with `--unsafe`), so it
  doesn't run programs by itself.

Whoever can change the configuration also picks which published `playwright` version the bridge
installs and runs, older ones with known issues included. That adds nothing to the access the input
endpoints already give. The package name is fixed, the version must be an exact version number, and
npm install scripts are off, so no other package and no command line text gets in.

Use it only on isolated test VMs or networks, such as a host-only virtual network, and limit the
[firewall rule](vm-setup.md#firewall) to the machines that need the port. The connection is plain
HTTP, and there will be
[no access token](../implementation/decisions.md#no-authentication).
If a saved `http.host` can't be used, the bridge listens on `127.0.0.1` only, never on more
interfaces ([Configuration](configuration.md#a-saved-host-that-cant-be-bound)).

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

- any program on the VM, of any user.

A web page in a browser on the VM can't: every request a page can make to a TCP port starts with an
HTTP request line (`GET …`, `POST …`, a WebSocket handshake) or, for `https://`, a TLS record. The
bridge closes such a connection without recording anything and logs a warning (one per address and
minute). The [checks below](#host-and-origin) are for the HTTP port.

A program can still fake speech, so a program on the VM could make an assertion pass, or put text in
front of an [agent](agents.md) that reads the speech. Run only programs you trust on the VM, treat
recorded speech as untrusted input, and keep [`--tcp-host`](configuration.md) on loopback: on
another address, other machines can fake speech too.

## Host and origin

An isolated network doesn't protect against the pages the VM's own browser opens. Such a page can
point a domain of its own at the bridge (DNS rebinding) and so read the API like a page of the
bridge, or send a form to it. The bridge refuses both with `403 FORBIDDEN`:

- **Host:** the API only answers requests whose `Host` header is an IP address, `localhost`, this
  machine's name (`os.hostname()`, also without its domain), the name in `http.host`, or a name in
  [`http.allowedHosts`](configuration.md) (`--allowed-hosts`). Clients that reach the bridge
  through another DNS name need it there. `["*"]` turns the check off.
- **Origin:** `POST`, `PUT` and `DELETE` requests that carry an `Origin` header must come from the
  bridge's own address (`http://<host>:<port>`, as in their `Host` header). On `/playwright` this
  holds for **every** request, reads and WebSocket handshakes included: a page may open a
  WebSocket to any address. Clients outside a browser (the test client, Playwright, `curl`) send no
  `Origin` and are not affected. The web UI's own routes (`/ui/api/…`) check writes too: a foreign
  `Origin` is refused with `403`, a body that isn't `application/json` with `415`.
- **Fetch site:** a page can also make the browser send a read without any `Origin`, for example
  `<img src="http://127.0.0.1:5151/api/v1/speech/wait?regex=…">`. The page never sees the answer,
  but the bridge would still do the work: a regular expression such as `(.*)*!` blocks it for
  minutes. So the API, `/playwright` and the web UI's data routes (`/ui/api/…`)
  refuse every request whose `Sec-Fetch-Site` header is `cross-site` or
  `same-site`. The UI's data routes need their own rule: its server calls the API itself, so the
  API never sees the browser's headers. `same-site` counts too, because ports don't: a page on
  `localhost:8080` is on the bridge's site. The web UI's own requests are `same-origin`, an address
  typed into the browser is `none`, and clients outside a browser send no such header; all of them
  pass. The UI's pages stay open to a link from another site, but only to a page navigation:
  anything else a foreign page makes the browser send (a script, an image, a frame) is refused.

**This only works where the browser sends the header.** Browsers send `Sec-Fetch-*` only to
potentially trustworthy URLs: `https://`, `localhost` and loopback addresses. On plain HTTP to a
LAN address or a host name (the normal remote setup) a cross-site read without `Origin` (an `<img>`,
a `no-cors` request) **is not stopped**. What it can cost is work on the bridge, such as the
regular expression above or an open event stream. It can't read an answer, and no read changes
anything. `POST`, `PUT`, `DELETE` and WebSocket handshakes don't depend on the header: browsers
always send `Origin` with them. Nothing in the bridge closes this gap: keep it on a network where
no browser opens untrusted pages, and don't use a browser on the VM for them.

## The Playwright server on its loopback port

The Playwright server (`run-server`) listens on `127.0.0.1` (port `3000`), so other machines can
only reach it through the bridge and its checks. A page in the VM's own browser can reach that port
directly. The server checks that `Host` and a WebSocket's `Origin` are `localhost`, `127.0.0.1` or
`[::1]`, on any port. A page from another site gets `403`; a page from a loopback origin (the app
under test, any local dev server, or a page injected into one) can drive a browser, `file://` URLs
included. It can't set `args` or `executablePath`.

That is a known limit. A random path for the Playwright server is planned
([#446](https://github.com/TimoSto/screenreader-speech-capture/issues/446)).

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
