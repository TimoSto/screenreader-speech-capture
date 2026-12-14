# CLI overview

Which command does what. Options, defaults and output shapes come from the CLI itself, which
matches the installed version: `--help --json` describes every command and the JSON Schema of its
`--json` output, `<command> --help --json` only that command, and `--help` lists the key names.

Run as `screenreader-speech-capture-client <cmd>`: the global install, which the
[run guard](run-guard.md) needs.

| Command | Does |
|---|---|
| `status` | bridge health, screen reader connection, native input, MCP, current session |
| `config` | the stored bridge URL and output format; works without a reachable bridge |
| `session` | start, end, list and delete sessions |
| `mark` | insert a marker as a step's starting point |
| `speech`, `text` | read entries (with `seq`), or the joined text |
| `wait`, `wait-silence` | wait for an announcement, or for a pause; `wait-silence --since` first waits for speech (`no-speech` exits `0`) |
| `focus` | bring Playwright MCP's browser to the front; `--script` / `--geometry` is the click fallback |
| `press`, `click` | native keys and mouse; `--capture` returns the speech they caused; `window` names the window that was in front; `press --expect mcp` sends only while that browser is in front; the bridge marks each in the log (`keys: Tab`, shown with `speech --include-markers`) |
| `walk` | one movement key again and again until `--until` is said or `--max` presses, with the speech of each press; [how](speech.md) |
| `dossier validate` | check an app dossier folder against the format |
| `guard declare`, `guard end` | declare and end a run for the [run guard](run-guard.md); never `approve`: only a person runs it |
| `clear` | delete recorded speech; agents use sessions instead |
| `tail` | live feed for people; agents use waits or `--capture` |

## Exit codes

| Code | Meaning | stdout with `--json` |
|---|---|---|
| `0` | Success | the result |
| `1` | An expected non-success: a wait timed out, the bridge wasn't ready, speech didn't pause | the result with a `status` (`timeout`, `not-ready`) and the data seen |
| `2` | Bridge unreachable, HTTP error (`INPUT_DISABLED`, `NOT_FOUND`, `FOCUS_FAILED`, `WRONG_WINDOW`, …), incompatible version | `{"error":{"type","message","status"?,"code"?,"inputMayHaveBeenSent"?}}` |
| `3` | Bad usage, unknown key name, missing marker, bad client config | error object |
| `4` | A bug in the client | error object |

## State and scope

The CLI keeps no state between calls: `--since mark:<label>` finds a step's start again (the newest
marker with that label; none = exit 3). Reads and waits default to the current session, or the
whole buffer when none is current; `SR_SPEECH_SESSION=<id>` makes that session the default, also for
`session end`. `session end <id>` ends only that session (`"ended": false`, exit 0, if it isn't
current). `SR_SPEECH_CLIENT_NAME` names you to the bridge, so it warns when someone else's session is
replaced.

Full reference: <https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client-cli.md>,
<https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/native-input.md>,
<https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/agents.md>.
