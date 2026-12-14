# CLI reference

The commands of `screenreader-speech-capture-client`, their exit codes and their `--json` output.
How to install and run the CLI is in [Running the CLI](client.md#running-the-cli); the loop an
agent runs with it is in [Agents](agents.md#agent-loop).

Flows: [Agents](flows/agents.md), [truncation](flows/truncation.md).

## Output format

What the CLI prints without `--json`: `text` (the default) or `json`. An agent sets it once, so a
call that forgets `--json` doesn't get a different shape:

```bash
npx @screenreader-speech-capture/client config set output json
```

The CLI uses the first of these that is set: `--json`, env `SR_SPEECH_OUTPUT` (`json` or `text`),
`output` in the client config file, `text`. `SR_SPEECH_OUTPUT=text` gets text back for one shell
when the file says `json`. `--help` stays text unless `--json` is passed. An invalid value gives
exit code `3` for every command except `config`, which still works so the file can be repaired.
The library and the fixture don't use it.

Text output has escape sequences and control characters other than tab and line feed removed:
speech, markers, session names and window titles come from web pages, and a terminal would act on
them. `--json` keeps the text as it is, with JSON's escapes.

## Commands

Every command takes `--url` (overrides the [stored bridge URL](client.md#bridge-url)) and `--json` for
machine-readable output (the shape of every command is the valibot schema in
`packages/client/src/adapters/in/cli/output.ts`; `config set output json` makes it the
[default](#output-format)). `<command> --help` shows that command's usage and options.
`--help --json` describes every command for a program: its usage, options and the JSON Schema of
its `--json` output, plus the error object, exit codes and environment variables;
`<command> --help --json` only that command. A CLI call has no memory between invocations, so there is no
cursor. Instead, `speech`, `text` and `wait` read the **current
[session](speech-capture.md#sessions)** (everything since `session start`) by default, or the whole
buffer when no session is current (`session=active`, which the bridge resolves in the same request).
`--session <id>` picks another one (as does `SR_SPEECH_SESSION`,
[below](#pinning-a-session)), `--session current` the
current one explicitly (with none current that is a `BridgeHttpError` `NOT_FOUND`, exit `2`), and
`--all` ignores sessions. `clear` takes the same words.
So `wait "button"` also matches what an *earlier* step said: use `mark` and `--since` to look at
a smaller range, or `--capture` on `press` / `click` (below) to get exactly the speech an action
caused.

`--since` (on `speech`, `text`, `wait`, `wait-silence` and `tail`) takes a `seq` (also as printed, `#4712`) or
`mark:<label>`: the newest
marker with that label in the scope the command reads (the bridge looks it up with
`GET /markers/latest`; `tail` looks in the whole buffer, `wait-silence` where `speech` would). `mark step-2` in one call and
`text --since mark:step-2` in a later one need no number in between. No such marker (never set,
set in another session, or dropped from the full buffer) is a usage error, exit `3`.

```bash
npx @screenreader-speech-capture/client config set url http://my-test-vm:5151   # once, see Bridge URL
npx @screenreader-speech-capture/client status [--wait-ready] [--timeout 2m]
npx @screenreader-speech-capture/client session start "checkout flow" [--run <label>]   # prints the session id
npx @screenreader-speech-capture/client session end [<id>]   # with an id: only if that session is current
npx @screenreader-speech-capture/client session delete <id>   # an ended session and its speech
npx @screenreader-speech-capture/client session list
npx @screenreader-speech-capture/client clear --all           # wipes everything, all sessions (a bare clear is a usage error)
npx @screenreader-speech-capture/client clear --session current   # only the current session's speech; it keeps running
npx @screenreader-speech-capture/client clear --outside        # only the speech outside sessions
npx @screenreader-speech-capture/client speech [--since <seq>] [--limit <n>] [--include-markers] [--session <id|current> | --all]
npx @screenreader-speech-capture/client text [--since <seq>] [--separator <s>] [--session <id|current> | --all]
npx @screenreader-speech-capture/client wait "Submit, button" [--regex] [--normalize] [--timeout 5s] [--since <seq>] [--session <id|current> | --all]
npx @screenreader-speech-capture/client wait-silence [--since <seq>] [--first-within <time>] [--quiet-for 500ms] [--timeout 10s]
npx @screenreader-speech-capture/client mark "before tab"   # prints "#<seq> [marker] before tab"; later: --since "mark:before tab"
npx @screenreader-speech-capture/client focus                # bring Playwright MCP's browser to the front
npx @screenreader-speech-capture/client focus --script       # fallback: the function to run with Playwright MCP's browser_evaluate
npx @screenreader-speech-capture/client focus --geometry '<its JSON result>' [--capture]   # … then click the browser's title bar
npx @screenreader-speech-capture/client click --x 640 --y 12  # native click (negative: --x=-5)
npx @screenreader-speech-capture/client press "Insert+T"      # native keys, several args = sequence (--delay <time>)
npx @screenreader-speech-capture/client press h --capture [--first-within 2s] [--quiet-for 500ms] [--timeout 10s] [--settle 0]   # … and print the speech it caused (also click)
npx @screenreader-speech-capture/client walk Tab --max 10       # press one key again and again, print what each press said (--until <text>)
npx @screenreader-speech-capture/client tail [--since <seq>]  # live feed until Ctrl+C (NDJSON with --json)
npx @screenreader-speech-capture/client dossier validate <path>   # check a dossier folder; no bridge needed
npx @screenreader-speech-capture/client guard declare <url> --mode read-only|test-data [--dossier <dir> --app <app> --environment <env> [--workflow <name>]]   # a skill's run
npx @screenreader-speech-capture/client guard end                  # end this Claude Code session's run
npx @screenreader-speech-capture/client guard pre-tool-use         # Claude Code hook (also post-tool-use): the hook's JSON on stdin
npx @screenreader-speech-capture/client approve <url>              # a person, in a terminal: allow test-data on the URL's origin
npx @screenreader-speech-capture/client approve --revoke <url>     # take it back; approve --list shows the approved origins
```

`guard` and `approve` are the [run guard](agents.md#run-modes) of the agent skills; they need no
bridge. `guard pre-tool-use` prints the hook's answer (a `hookSpecificOutput` object, or nothing to
let the call pass) instead of a `--json` result, and always exits `0`.

Exit codes, so agents can branch on them without parsing output:

| Code | Meaning |
|---|---|
| `0` | Success (for `wait`: match found) |
| `1` | Timeout / no match (also `status --wait-ready`, `wait-silence`, and `--capture` when the speech didn't pause), or an invalid [dossier folder](dossiers.md#validate): a [result with a `status`](#results-and-errors), not an error |
| `2` | Bridge not reachable, HTTP error, or incompatible bridge version |
| `3` | Invalid usage or client config, a dossier folder that can't be read, or a run guard error (`approve` without a terminal, a URL that isn't http or https) |
| `4` | Internal error: a bug in the client (the stack goes to stderr; please report it) |

A reader that closes stdout or stderr early (`speech --json | head -c 100`) is no error: the command
ends with its usual exit code.

## Times

`--timeout`, `--quiet-for`, `--first-within`, `--settle` and `--delay` take a whole number with a
unit: `500ms`, `30s`, `10m` or `1h`. A bare number is milliseconds, so `--timeout 600000` and
`--timeout 10m` are the same. Anything else (another unit, upper case, a fraction such as `1.5s`, a
sum such as `1m30s`, or below the option's minimum, which is `1ms` for `--quiet-for` and `0`
otherwise) is a usage error, exit `3`. There is no upper limit in the CLI: a wait runs as long as
it is told to, and the bridge checks its own limits for `--delay` and `--capture`
([limits](native-input.md#capturing-the-speech-an-input-causes)). The library takes milliseconds
only ([Times](client-api.md#times)).

## Pinning a session

One shared screen reader has one current session, and each CLI call starts afresh. To keep calls to
your own session, pass its id, or set `SR_SPEECH_SESSION=<id>` where your shell keeps variables:

- `speech`, `text` and `wait` read that session unless `--session` or `--all` says otherwise, and
  `wait-silence` looks up its `--since mark:` there,
- `session end` without an id ends only that session,
- `clear`, `session delete`, `mark`, `press`, `click`, `walk` and `tail` ignore it.

An empty value is unset, which makes a bare `session end` end whatever session is current again.
`session end <id>` for a session that isn't current ends nothing: a warning on stderr,
`{ "ended": false }` with `--json`, and exit `0`.

## Results and errors

One rule tells what a command's exit code comes with:

| Exit code | Meaning | With `--json` |
|---|---|---|
| `0` | Success. | The command's result. |
| `1` | An expected outcome that isn't success: a wait timed out, the bridge wasn't ready in time, a dossier folder is invalid. | The command's result, with a `status` that says what happened, and the data seen. |
| `2`–`4` | Something went wrong. | An [error object](#errors-with---json) (`walk` keeps its [result](#walking-with-a-key), with the error in `cause`). |

The commands that wait put a `status` in their result:

| Command | `status` with exit `0` | `status` with exit `1` |
|---|---|---|
| `wait` | `matched` (with `entry`) | `timeout` (with the `entries` seen and `truncated`) |
| `wait-silence` | `silent`; with `--since` or `--first-within` also `no-speech` when nothing was said | `timeout` (with the `entries` seen and `truncated`; also when nothing could be ruled out in time) |
| `press` / `click` / `focus --geometry` with `--capture` | `silent`, or `no-speech` when nothing was said | `timeout` (with what was said until then) |
| `status --wait-ready` | `ready` (with the bridge status) | `not-ready` (with the `reason`) |

`walk` has `walked` instead: `true` with its `steps`, or `false` with exit `1` (or the press's own
code, [below](#walking-with-a-key)).

`dossier validate` has a `status` too: `valid` (exit `0`) or `invalid` (exit `1`).

Without `--json`, an exit `1` prints nothing on stdout (except `--capture`, which prints what was
said, `walk`, which prints the steps, and `dossier validate`, which prints the problems) and the
message on stderr.

## Errors with `--json`

With `--json`, stdout is always JSON: a failed command prints one error object there instead of
its output (and `tail` ends with it as its last line). The message also goes to stderr, as without
`--json`, where stdout stays empty.

```json
{"error":{"type":"BridgeHttpError","message":"Native input is not available (HTTP 409, INPUT_DISABLED)","status":409,"code":"INPUT_DISABLED"}}
```

| `type` | Exit code | Meaning |
|---|---|---|
| `UsageError` | `3` | Wrong command, arguments or options (also an unknown [key name](native-input.md#key-names) for `press`); the message names the problem or prints the usage. |
| `ClientConfigError` | `3` | Invalid bridge URL or client config file, or a config file that can't be read or written. |
| `DossierReadError` | `3` | The folder given to `dossier validate` isn't there or can't be read. |
| `GuardError` | `3` | `guard` or `approve` can't do what was asked: a URL that isn't http or https, `approve` without a terminal, an invalid session id, or an unreadable run or approvals file. |
| `BridgeUnreachableError` | `2` | No connection or no answer: wrong URL, bridge not running, network. Retrying (or `status --wait-ready`) may help, but not blindly for `press` and `click` with `"inputMayHaveBeenSent": true`: check what happened first ([Input requests](client-api.md#input-requests)). From `wait` or `wait-silence` it says nothing about what was said, so it is neither a timeout nor silence ([Before a wait says no](client-api.md#before-a-wait-says-no)). |
| `BridgeHttpError` | `2` | The bridge refused the request. Also has `status`, `code` (for example `INPUT_DISABLED`, `NOT_FOUND`, `INVALID_REQUEST`) and, if sent, `details` (for example `field`) from the [error](http-api.md#errors). Retrying the same call won't help (an `INVALID_REQUEST` for an option the docs list may need a [newer bridge](http-api.md#versioning)); for a `5xx` on `press` or `click`, part of the input may have been sent. |
| `IncompatibleBridgeError` | `2` | Another major API version: update the older of bridge and client. |
| `InternalError` | `4` | A bug in the client. |

A timeout is never an error object but a [result](#results-and-errors). The schema is
`CliErrorOutput` in `packages/client/src/adapters/in/cli/output.ts`.

## Command output

`session start` prints the new session's id (the whole session with `--json`). `session list`
prints one line per session, newest first (`#7 checkout test (run nightly-42): current, 3 entries,
seq 340-342`; `ended, failed, …` for one with an error marker), or `{ sessions, currentId }` with
`--json`. Without a current session, `speech`, `text` and
`wait` read the whole buffer.

If some of the speech `speech` or `text` asks for is missing (the bridge's buffer was full, or it
restarted since `--since`), they print what is left, warn on stderr and still exit `0`; with `--json` they add
`"truncated": true`.
When there is no speech to show, they print nothing on stdout (the empty result with `--json`),
`no speech` on stderr, and exit `0`.

With `--json`, `wait` prints `{ "status": "matched", "entry": {...} }`, or on timeout
`{ "status": "timeout", "entries": [...], "truncated": false }` with the speech seen, and
`truncated: true` if some of it is missing (a full buffer, a restart). `wait-silence`
prints `{ "status": "silent" }`, with `--since` or `--first-within` also `{ "status": "no-speech" }`
(exit `0`, so check `status`; [Waiting for speech that comes late](client-api.md#waiting-for-speech-that-comes-late)),
or on timeout the same `timeout` result. `wait-silence` covers all speech: it has no `--session`. On a timeout, stderr lists the speech seen, and if one of those entries
matches when case and extra whitespace are ignored, a hint to use `--normalize`.
`mark` prints the marker as `speech --include-markers` does (`#4712 [marker] step-2`), or the
whole entry with `--json`. `mark --error` inserts an error marker, as the Playwright fixture does
for a [failed test](client.md#sessions-and-the-transcript) (`#4713 [error marker] Test failed: …`;
API 1.37).

`focus` brings the browser Playwright MCP drives to the foreground, for
[native input](native-input.md): the bridge finds the window of the browser it started and brings
it to the front ([how](native-input.md#bringing-the-browser-to-the-front)), and the command prints
`{ "focused": true, "window": { "title", "pid" } }`. Before MCP opened its browser that is
`NOT_FOUND` (exit `2`). For a browser the bridge didn't start, or a bridge without window support,
there is the click fallback: `focus --script` prints the function `setFocus`
evaluates (`{ "script": "() => ({…})" }` with `--json`). Run it with MCP's `browser_evaluate` and
pass its result to `focus --geometry '<json>'`, which clicks the middle of the window's title bar,
like `setFocus(page)`, and prints `{ "focused": true, "point": { "x": …, "y": … } }`. A value that
isn't that object is a usage error (exit `3`).

The bridge [marks the input of `press` and `click`](native-input.md#markers-in-the-speech-log) in
the speech log; `--no-mark` turns that off for the call.

`press --expect mcp` (or `playwright`) sends a key only while that browser's window is in front
([Requiring a target window](native-input.md#requiring-a-target-window)). Otherwise it exits with
`2`, code `WRONG_WINDOW`, and the message says how many keys of the sequence were sent.

`press` and `click` print `{ "pressed": true }` / `{ "clicked": true }` with `--json`, plus the
[window that was in front](native-input.md#which-window-received-the-input) as
`"window": { "title", "pid" }` (or `null`; missing where the bridge can't tell). Without `--json`
the line ends with it, for example `Pressed Enter (in front: window "Checkout - Google Chrome",
pid 4242)`; with `--capture` it goes to stderr, so stdout holds only speech. `focus --geometry`
doesn't report it: the window in front before its click isn't the one it focuses. With
`--capture` (also on `focus --geometry`) the bridge records the speech the action causes, in one
request ([`recordKeys` / `recordClick`](client-api.md#functions)): it notes where the buffer ends right before
the input, waits up to `--first-within` (default 2000 ms, [times](#times)) for the screen reader to start
talking, then until nothing was spoken for `--quiet-for` (default 500 ms, all at most `--timeout`,
default 10000 ms), and the command prints the speech from that point on, one line per entry, or
`{ "pressed": true, "entries": [...], "truncated": false, "status": "silent", "startSeq": 4711, "window": {...} }`
with `--json`. `startSeq` is the last `seq` before the action: speech that comes after the capture
ended is read or waited for with `--since <startSeq>`. Speech
from before the action can't get in; `--settle <time>` also keeps out speech that is still trailing
from the previous step, by waiting for that much silence before the input. Raise `--first-within` for actions the screen reader is slow
to announce (a page load, a dialog). When nothing was said, stdout stays empty (`"status": "no-speech"`
and `"entries": []` with `--json`) and stderr says `no speech after the action`. If the speech doesn't pause in time,
the action has still happened: the command prints what was said until then with
`"status": "timeout"`, the timeout on stderr, and exits with `1`.

#### Walking with a key

`walk <key>` presses one chord again and again, one recording per press, like the
[fixture's walk](client.md#walking-with-a-key) without its focus reading. It ends after `--max`
presses, or with `--until <text>` at the first press that says it (by the rules of `say`: case and
extra spaces ignored; `--regex`, or `--words` for whole words; `--max` then defaults to 20). One of
`--max` and `--until` is required. `--expect`, `--no-mark`, `--first-within`, `--quiet-for`,
`--timeout` and `--settle` apply to every press as for `press --capture`.

It prints one line per step (`1. Email, edit`), or
`{ "walked": true, "steps": [{ "text", "entries", "truncated", "startSeq", "window" }] }` with
`--json`. A press that says nothing (`silent`), whose speech doesn't pause (`timeout`) or that
fails (`failed`), and `--max` presses without the `--until` (`end-not-reached`), end the walk:
`{ "walked": false, "failure", "press", "message", "steps", "entries" }`, with the steps before.
It exits with `1`; a failed press exits like a `press` that failed the same way and puts its error
object into `cause`. The run guard treats `walk <key>` as `press <key>`.

`tail` is for people watching (agents use `wait`, `wait-silence` or `--capture`), not in a console on
the VM's desktop ([feedback loop](operations.md#speech-text-stays-off-the-console)). It prints each entry as it arrives (`#12 Submit, button`, markers included) until Ctrl+C or
`SIGTERM`, then exits with `0`. A closed pipe (`tail --json | head -3`) ends it too, once the next
line is written. By default it shows only new speech; `--since
<seq>` first prints the buffered entries after `seq`. With `--json` it prints one event per line:
`{"type":"entry","entry":{...}}`, `{"type":"session","session":{...}}` (a session started or
ended), `{"type":"clear"}` and `{"type":"truncated"}`. If the bridge is
not reachable at the start it exits with `2`; a connection lost later is reconnected (with a note
on stderr) without losing entries. After a bridge restart the feed goes on with the new run, after a
`truncated` line (or note). An error a reconnect can't fix (an HTTP `4xx`, an incompatible
bridge) ends it with exit code `2`, and with `--json` with the
[error object](#errors-with---json) as the last line.

For the typical agent loop, see [Agents](agents.md#agent-loop).

`dossier validate` prints one line per problem (`<file>: <what is wrong>`), one per warning
(`warning: <file>: …`) and a count, or that the folder is valid. With `--json` it prints
`{ status, root, apps, notes, problems: [{ file, message }], warnings: [{ file, message }] }`; `file`
is relative to `root` ([what it checks](dossiers.md#validate)). Warnings don't make a folder invalid.
