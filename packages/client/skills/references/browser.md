# Using the browser

You drive the browser with the Playwright CLI, attached to the bridge's Playwright server: the browser
runs on the VM, where the screen reader reads it. `client` is short for
`screenreader-speech-capture-client`.

First run `app-dossier guide browser` and read what it prints: the form of the commands, installing
the CLI, attaching, every command and what not to use. Here is what these skills add, and it wins over
the guide.

The session is `sr`, **last** in every command:

```bash
npx --no-install playwright cli <command> [arguments] -s=sr
```

Below and in the other references, only `<command> [arguments]` is shown for these commands.

## Install

The **same major and minor version** as the server: `playwright.version` in `client status --json`.
No browser download: the browser runs on the VM.

## Attach

Attaching opens a browser on the VM that takes over the screen. It asks for permission.

```bash
npx --no-install playwright cli attach --endpoint="ws://<host>:<port>/playwright?browser=chromium&launch-options=%7B%22headless%22%3Afalse%7D" -s=sr
```

- `<host>:<port>` is the `value` of `client config get url --json`. Never attach to another server:
  the screen reader wouldn't read that browser.
- Without `launch-options` the browser has no window for the screen reader to read.
- Then `goto about:blank`, so that there is a page.
- Every attach starts with a fresh profile, without cookies.
- The browser resolves addresses on the VM: `localhost` is the VM itself, and `attach` can't tunnel
  addresses to the user's machine. For a dev server there, ask for an address the VM reaches.

## What runs without a prompt

`goto`, `snapshot`, `find`, `screenshot`, `tab-list`, `tab-select`, `eval`, `click`, `press`,
`dialog-accept` and `dialog-dismiss`. The others, such as `fill`, `select`, `check` and `detach`, may
ask. A prompt doesn't replace the user's yes where the skill's rules need one.

- `tab-select <index>` also puts keyboard focus into the page.
- `eval` is only to read, such as `eval '() => document.activeElement?.outerHTML'`.

## The CLI's press is not the client's

The CLI's `press` and `click` work through the browser protocol: the screen reader never sees their
keys, and a click works on elements a keyboard can't reach. Only `client press` sends real keys that
the screen reader hears.

## When you are done

`detach`, unless the user wants the browser kept. Tell the user about `.playwright-cli/`.
