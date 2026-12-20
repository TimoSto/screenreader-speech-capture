# Using the browser

You drive the browser with the command line client that comes with Playwright, attached to the
bridge's Playwright server: the browser runs on the VM, where the screen reader reads it. `client` is
short for `screenreader-speech-capture-client`.

Write every command in this form, with the session option **last**, so that the allowed commands run
without a permission prompt:

```bash
npx --no-install playwright cli <command> [arguments] -s=sr
```

Playwright's own output suggests `playwright-cli -s=<session> <command>`. Keep to the form above: the
other one asks for permission every time.

Below and in the other references, only `<command> [arguments]` is shown for these commands.

## Install

The CLI needs Playwright on this machine, with the **same major and minor version** as the server:
`playwright.version` in `client status --json`.

- `npx --no-install playwright --version` shows what runs here. It fails if Playwright isn't
  installed.
- Missing: offer `npm i -g playwright@<version>`, and wait for a yes. No browser download: the
  browser runs on the VM.
- Another version: a project's own Playwright wins over the global one. In such a folder, run the
  commands from a folder outside the project; otherwise offer the install.

Run all commands from the same folder: a session is only found from the folder it was started in.
Never run them from inside the dossier folder. They save snapshots and screenshots into
`.playwright-cli/` there, and a snapshot holds what is in text fields.

## Attach

Attaching opens a browser on the VM that takes over the screen. It asks for permission.

```bash
npx --no-install playwright cli attach --endpoint="ws://<host>:<port>/playwright?browser=chromium&launch-options=%7B%22headless%22%3Afalse%7D" -s=sr
```

- `<host>:<port>` is the `value` of `client config get url --json`. Never attach to another server:
  the screen reader wouldn't read that browser.
- Keep `launch-options` as written: it is `{"headless":false}`. Without it the browser is headless,
  with no window for the screen reader to read.
- Then `goto about:blank`, so that there is a page.
- `Playwright version mismatch` names both versions: [install](#install) the server's.
- The browser resolves addresses on the VM: its `localhost` is not yours.
- Every attach starts with a fresh profile, without cookies. Detaching ends the browser, and the
  sign-in with it: stay attached until you are done.

## Commands

| Command | Does |
|---|---|
| `goto <url>` | opens an address |
| `snapshot` | prints the tree; `snapshot <ref>` for one part, `--depth=<n>` for less |
| `find "<text>"` | the parts of the tree that match |
| `screenshot` | saves a picture on this machine; read the file it names. `--full-page`, or `screenshot <ref>` for one region |
| `tab-list` | titles and addresses of the tabs |
| `tab-select <index>` | brings a tab to the front and puts keyboard focus into its page |
| `eval '<function>'` | runs a function in the page, such as `() => document.activeElement?.outerHTML`, and prints the result. Only to read |
| `click <ref>` | a click through the browser protocol, not a mouse |
| `press <key>` | a key through the browser protocol, **not** `client press` |
| `dialog-accept`, `dialog-dismiss` | answers the page's dialog |

These are not allowed in advance, so they may ask: `fill <ref> '<text>'` (types into a field),
`select <ref> <value>`, `check <ref>`, `uncheck <ref>`, `hover <ref>`, `reload`,
`resize <width> <height>`, `tab-close` and `detach`. A prompt doesn't replace the user's yes where the
skill's rules need one.

A `<ref>` such as `e5` comes from the latest snapshot. Commands that change the page save a snapshot
to a file and name it; read it, or run `snapshot`. There is no command that waits: wait for the
speech, or take a new snapshot.

**Two kinds of `press`.** The CLI's `press` and `click` work through the browser protocol: the screen
reader never sees their keys, and a click works on elements a keyboard can't reach. Only
`client press` sends real keys that the screen reader hears.

**Don't use** `run-code` or the cookie, storage and state commands: they reach past what the user can
see. Don't pass `--filename`: it writes wherever it says. Don't call the tools a page offers
(`webmcp-call`): they act without you seeing the steps.

## When you are done

`detach`, unless the user wants the browser kept. Tell the user about `.playwright-cli/`.
