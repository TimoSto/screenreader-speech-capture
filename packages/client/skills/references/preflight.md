# Preflight checks

Run them in order, and stop and help the user if one fails. `client` is short for
`screenreader-speech-capture-client`.

1. **CLI:** `screenreader-speech-capture-client --version`. Missing:
   [the CLI](#the-cli-check-1).
2. **Bridge URL:** `client config get url --json`. `source: "default"` means nobody set it:
   [the bridge URL](#the-bridge-url-check-2).
3. **Bridge ready:** `client status --wait-ready --json` (a first start can take minutes; exit 1 =
   `"status": "not-ready"` with a `reason`). Stop and report when:

   | Field | Must be | Otherwise |
   |---|---|---|
   | `input.native.available` | `true` | No `press`; `reason` says why. |
   | `mcp.state` | `running` | Playwright MCP is disabled, restarting after a crash, or failed; `mcp.lastError` says why, if it's there. |

   `ready` only means that startup finished, so check these fields. `input.focus.available: false`
   alone isn't a stop: use the [click fallback](click-fallback.md) instead of `client focus`.
   Don't judge `tcp.connections` yet: the socket voice connects with its first words, so it can be
   empty on a healthy VM until check 5.

4. **The bridge's Playwright MCP:** any Playwright MCP offers the same tool names, but a local one
   drives a browser the VM's screen reader never reads. The server's URL (`claude mcp list`) must be
   the `value` from check 2 plus `/playwright-mcp`. Use only that server's tools from here on. None
   matches: [Playwright MCP](#playwright-mcp-check-4).
5. **The whole chain:** this takes over the shared browser and screen reader, so if
   `client status --json` shows a current session (`session.current`), ask the user first. Then MCP
   `browser_navigate` to `about:blank`, `client focus --json`, and
   `client press Insert+T --capture --json` (read the window title). It must answer
   `"status": "silent"` with the browser's window title in `entries`. If not, don't go on:
   - `"status": "silent"`, the answer's `window` is the browser, but the speech names another
     window ("Program Manager", a taskbar element): the screen reader follows the Windows shell,
     not the browser. Give the page the focus with
     [one click into the page](click-fallback.md#a-click-into-the-page), then `Insert+T` again.
     Still another window: stop and report.
   - `"status": "no-speech"`: run `client status --json`. `tcp.connections` still empty: the screen
     reader isn't running or doesn't speak through the socket voice. Stop and report.
   - Another status, or `no-speech` with a connection: see
     [when a step fails](when-a-step-fails.md).

## The CLI (check 1)

The skills need the **global install**: the [run guard](run-guard.md) runs it on every tool call,
and without it denies Playwright MCP and native input. If it is installed, use that one. If not, choose
a version: the one the user or their project already pins, otherwise the newest release
(`npm view @screenreader-speech-capture/client version`). Tell the user the number and offer
`npm i -g @screenreader-speech-capture/client@<version>`; don't install without a yes. If you can't
find a version, ask. If `guard` is an unknown command (exit 3), the CLI predates the run guard: offer
the same command to update it.

An install or update that fails with `EEXIST` means the old package is still installed: it is no
longer released, so offer to remove it first (`npm rm -g screenreader-speech-capture-client`). The
command and the stored settings stay the same.

This skill can be newer than the CLI. On `"wait-silence" does not take --since` (exit 3), offer to
update the CLI; until then, `wait` for the expected text, or `wait-silence --quiet-for 3000`. If
`session end <id>` is a usage error (exit 3), check that `session.current.id` is yours before a bare
`session end`. If `dossier validate` reports `unknown field \`draft\`` for a workflow, the CLI predates
draft workflows: offer to update it, and don't remove the line to make the folder valid. On
`Unknown command "walk"` (exit 3), offer to update it too; until then, one `press` per key.

The client's version doesn't have to match the bridge's, but the API major does: on
`IncompatibleBridgeError` (exit 2) show the user the message and agree on a matching version. An
error that ends in "update the bridge" (exit 2) means the bridge lacks what that command needs: show
it to the user. If it says the input was sent, don't repeat the key.

## The bridge URL (check 2)

`source: "default"` means nobody set it, and `http://localhost:5151` is only right if the bridge runs
on this machine. Ask for the VM's address and run `client config set url http://<vm>:5151` (`--url`
and `SR_SPEECH_URL` override it). This is the *bridge* URL, not the page under test. A host name
that isn't an IP may need `http.allowedHosts` on the bridge (403 otherwise).

## Playwright MCP (check 4)

If no server in `claude mcp list` has the bridge URL plus `/playwright-mcp`, give the user the
registration command with it filled in (streamable HTTP):

```bash
claude mcp add --transport http playwright-vm <bridge URL>/playwright-mcp
```

That adds it to this project only; `--scope user` adds it to every project. Then they restart the
session and start the skill again. Don't edit their MCP config yourself. If you can't find out a
server's URL, ask.
