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
   | `playwright.state` | `running` | The Playwright server is disabled, restarting after a crash or a failed install, or failed; `playwright.lastError` says why, if it's there. |

   `ready` only means that startup finished, so check these fields. `input.focus.available: false`
   alone isn't a stop: use the [click fallback](click-fallback.md) instead of `client focus`.
   Don't judge `tcp.connections` yet: the socket voice connects with its first words, so it can be
   empty on a healthy VM until check 5.

4. **The Playwright CLI:** `npx --no-install playwright --version` must have the major and minor
   version of `playwright.version` in the answer of check 3. Missing or another one:
   [install](browser.md#install).
5. **The whole chain:** this takes over the shared screen reader, so if `client status --json`
   shows a current session (`session.current`), ask the user first. Then
   [attach](browser.md#attach) to the bridge's server, `goto about:blank`,
   `client focus --target playwright --json`, and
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

The skills need the **global install**: their allowed commands name
`screenreader-speech-capture-client`, so `npx` would ask for every call. If it is installed, use that one. If not, choose
a version: the one the user or their project already pins, otherwise the newest release
(`npm view @screenreader-speech-capture/client version`). Tell the user the number and offer
`npm i -g @screenreader-speech-capture/client@<version>`; don't install without a yes. If you can't
find a version, ask.

An install or update that fails with `EEXIST` means the old package is still installed: it is no
longer released, so offer to remove it first (`npm rm -g screenreader-speech-capture-client`). The
command and the stored settings stay the same.

This skill can be newer than the CLI. On `Unknown option` or a usage error for
`focus --target` (exit 3), offer to update it: the skill needs version 0.16.0 or later. On
`"wait-silence" does not take --since` (exit 3), offer to update the CLI; until then, `wait` for the expected text, or `wait-silence --quiet-for 3000`. If
`session end <id>` is a usage error (exit 3), check that `session.current.id` is yours before a bare
`session end`. On `Unknown command "walk"` (exit 3), offer to update it too; until then, one `press`
per key.

The client's version doesn't have to match the bridge's, but the API major does: on
`IncompatibleBridgeError` (exit 2) show the user the message and agree on a matching version. An
error that ends in "update the bridge" (exit 2) means the bridge lacks what that command needs: show
it to the user. If it says the input was sent, don't repeat the key.

## The bridge URL (check 2)

`source: "default"` means nobody set it, and `http://localhost:5151` is only right if the bridge runs
on this machine. Ask for the VM's address and run `client config set url http://<vm>:5151` (`--url`
and `SR_SPEECH_URL` override it). This is the *bridge* URL, not the page under test. A host name
that isn't an IP may need `http.allowedHosts` on the bridge (403 otherwise).
