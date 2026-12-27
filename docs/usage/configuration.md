# Configuration

All settings of the bridge: CLI flags, environment variables and the config file.

Flows: [changing settings](flows/http.md#change-the-configuration), [through the layers](../implementation/flows/config.md).

Precedence: **CLI flags > environment variables > config file > defaults**.

- Config file: `%APPDATA%\screenreader-speech-capture\config.json` (on Linux and macOS, for
  development: `$XDG_CONFIG_HOME` or `~/.config`, then `screenreader-speech-capture/config.json`).
  `--config <path>` / `SR_SPEECH_CONFIG` selects another file; an empty `--config` is an error. The
  file holds only the settings saved so far; everything else comes from the defaults.
- A section or setting in the file that the bridge doesn't know (a typo, or a file saved by a later
  release before a downgrade) is ignored, with a warning in the bridge log:
  `[config] WARN tcp.prot: unknown setting in …\config.json, ignored`. Saving keeps it in the file.
  An invalid value of a known setting still stops the start.
- The file may start with a UTF-8 byte order mark (Notepad and PowerShell add one). Each save is
  flushed to disk, and the previous file stays next to it as `config.json.bak`. If something else
  holds the file for a moment (on Windows, an antivirus scan), the save tries again for about half
  a second.
- A file that isn't valid JSON (a trailing comma, say) stops the start with an error that names the
  file, what is wrong and the `.bak`. Only a blank file (empty, or just white space or NUL bytes, as
  a hard reset can leave it) is replaced by the `.bak`, with a `[config]` warning. Without a `.bak`,
  a blank file counts as a missing one: the bridge warns and starts with the defaults.
- A save over a file that was broken while the bridge ran keeps it as `config.json.broken` (the one
  before it is overwritten) and warns in the log.
- Environment variables: `SR_SPEECH_` + the flag name in upper snake case, for example
  `SR_SPEECH_TCP_PORT=4449`, `SR_SPEECH_HTTP_PORT=5151`, `SR_SPEECH_NO_PLAYWRIGHT=1`. Switches
  (`SR_SPEECH_NO_PLAYWRIGHT`, `SR_SPEECH_CONSOLE_SPEECH`, …) are on with `1`, `true`, `yes` or `on`;
  `0`, `false`, `no` or `off` count as not set. An empty variable of any kind counts as not set too
  (an empty flag doesn't: `--allowed-hosts=` clears the config file's list).
- The **Settings** page of the [web UI](web-ui.md#settings) edits the TCP port, the text encoding, the speech buffer size, the Playwright server, the Playwright version and the log level through `PUT /api/v1/config`; [the other settings](web-ui.md#settings-without-a-field) have no field.
- `--http-host` / `SR_SPEECH_HTTP_HOST` replace `--host` / `SR_SPEECH_HOST`. The old names stop the
  start with an error that names the new one.
- An invalid value stops the start with an error that names the flag, the variable or the config
  file, and the setting (exit code `2`).
- If a flag or variable sets something the config file also sets, the bridge log warns at startup:
  `[config] WARN tcp.port: the config file sets 4449, but SR_SPEECH_TCP_PORT sets 4450, which wins`.

```jsonc
{
  "tcp":        { "host": "127.0.0.1", "port": 4449, "encoding": "windows-1252", "maxLineBytes": 16384 },
  "http":       { "host": "0.0.0.0",   "port": 5151, "allowedHosts": [] },  // more host names, see Security
  "playwright": { "enabled": true, "port": 3000, "version": null },  // loopback port; exact version, null = bundled
  "buffer":     { "maxEntries": 10000 },
  "log":        { "level": "info", "file": null, "consoleSpeech": false }  // bridge log, file null = default path
}
```

The TCP listener reads CRLF-terminated lines, with an optional header line, as described in
[Wire format](speech-capture.md#wire-format). `tcp.encoding` (any `TextDecoder` label except `utf-16*`, since lines are split on bytes) is the code page used to decode them
(default `windows-1252`).
The ports of `tcp`, `http` and the enabled child services (`playwright`) must differ, and
the child service needs a real port (`1`–`65535`, not `0`): the bridge refuses such a
configuration at start and in `PUT /config` (`INVALID_REQUEST`, naming the second setting).
`log` is explained in [Operations](operations.md#logging). `http.allowedHosts` lists host names
the API answers to besides IP addresses, `localhost`, the machine's name and `http.host`, see
[Host and origin](security.md#host-and-origin).

## Changing settings

`PUT /api/v1/config` takes any subset of the settings, as JSON:

```sh
curl -X PUT $VM/api/v1/config -H 'content-type: application/json' -d '{"buffer":{"maxEntries":50000}}'
```

- The whole patch is checked first. An invalid value or an unknown setting changes nothing and
  answers `400` with `details.field`.
- The patch is saved to the config file and takes effect on the **next start** of the bridge: the
  running bridge keeps its settings, so `GET` shows the ones in use. The answer of `PUT` shows
  what the next start will use. The file keeps its own settings plus the patch, never values from
  flags or environment variables. If the file can't be written, nothing changes, and the answer
  is `409 CONFIG_FILE_UNUSABLE` with the reason.
- A save starts from the file as it is **now**, so changes made to it since the start (by hand,
  `--save-config`, a setup script) stay. If the file can't be read or has an invalid setting, the
  save is refused with `409 CONFIG_FILE_UNUSABLE`, which names the file and says why, and nothing is
  written.
- A changed `tcp.host` or `http.host` is checked by listening on it for a moment. A host this
  machine can't listen on answers `400` with its field: the next start would fail on it. The same
  check runs for `--save-config`. If a saved host stops working later (a changed VM address),
  the bridge doesn't exit: see [A saved host that can't be bound](#a-saved-host-that-cant-be-bound).
- The ports are checked as the next start sees them, with the flags and variables of this start on
  top of the file: a port that one of them keeps for another listener answers `400`, also if the
  same patch moves that listener away.
- Updates run one at a time, and every setting that differs from the one in use is logged under
  `[config]` as `tcp.port: 4449 → 4450 on the next start`.
- `GET /api/v1/config?view=saved` reads what the next start will use: the config file as it is now, so also an edit by hand or by `--save-config`, with the flags and variables of this start on top. While the file can't be read or has an invalid setting, it shows what was last read or saved, and the log says why. `GET /api/v1/config/overrides` lists the settings a flag or variable sets, which the file can't change. A setting that differs between `GET` and `GET ?view=saved` is waiting for a restart.
- A flag or variable still wins on the next start. The log warns: `[config] WARN tcp.port: saved
  to …\config.json, but --tcp-port overrides it on the next start`.
- The one setting that changes at once: a TCP port entered at startup because the configured one
  can't be used is saved and used right away
  ([TCP capture](../implementation/tcp-capture.md#listening-and-connections)).

## CLI flags

| Flag | Default | Description |
|---|---|---|
| `--tcp-host <addr>` | `127.0.0.1` | Interface for the speech TCP listener. The voice runs locally, so keep it on loopback. |
| `--tcp-port <n>` | `4449` | Port the socket voice connects to (the default voice of `text-to-socket-engine` uses 4449). |
| `--tcp-encoding <enc>` | `windows-1252` | Character encoding of the incoming text: the VM's ANSI code page (see [Wire format](speech-capture.md#wire-format)). |
| `--http-host <addr>` | `0.0.0.0` | Interface for HTTP, which is reached remotely. The Playwright server is reached through it ([Remote Playwright](playwright-server.md)). |
| `--http-port <n>` | `5151` | HTTP API, the path `/playwright` (see [Remote Playwright](playwright-server.md)), and the [web UI](web-ui.md). |
| `--allowed-hosts <names>` | | More host names the HTTP port answers to, comma-separated (`bridge.lab.example,vm42`), `*` for any ([Host and origin](security.md#host-and-origin)). |
| `--playwright-port <n>` | `3000` | Internal port of the Playwright server, on `127.0.0.1`. Clients use `/playwright` on the HTTP port. |
| `--playwright-version <v>` | *(bundled)* | Playwright version of the server, exact (`1.66.1`). Must match the clients (see [Version](playwright-server.md#version)). |
| `--no-playwright` | | Don't start the Playwright server. |
| `--log-level <level>` | `info` | Level of the bridge's own log: `error`, `warn`, `info`, `debug`. |
| `--bridge-log <path>` | `%LOCALAPPDATA%\screenreader-speech-capture\logs\bridge.log` | File for the bridge's own log (see [Operations](operations.md#logging)). |
| `--console-speech` | off | Also write the received speech to the console. Causes a feedback loop when the console is on the VM ([Operations](operations.md#speech-text-stays-off-the-console)). |
| `--config <path>` | `%APPDATA%\screenreader-speech-capture\config.json` | Use a different config file. |
| `--save-config` | | Save the settings given as flags to the config file and exit, without starting ([below](#saving-flags-to-the-config-file)). |
| `-h`, `--help` / `-v`, `--version` | | Show the options / the version. |

### A saved host that can't be bound

At start, a `tcp.host` or `http.host` from the config file that this machine can't listen on is
replaced by `127.0.0.1` for that run, and the bridge logs a warning under `[config]` naming the
field and the cause. With `http.host`, other machines then can't reach the bridge. If the address
was only missing at the start (the network wasn't up yet), restart the bridge. Otherwise correct
the host on the VM: in the file, which is not changed, with `PUT /api/v1/config` or with
`--save-config`. `GET /api/v1/config` shows the host in use,
`GET /api/v1/config?view=saved` the saved one. A host set
by a flag or an environment variable is not replaced: the start fails, as for any explicit setting.

### Saving flags to the config file

`--save-config` writes the settings given as flags to the config file (`--config` selects it) and
exits without starting the bridge:

```powershell
screenreader-speech-capture-bridge --tcp-port 5000 --save-config
```

The values are checked like those of [`PUT /config`](#changing-settings), and the file's other
settings stay. Environment variables are not saved, but the next start uses them too: a port that one
gives to another listener is refused, and the bridge warns if one overrides a saved setting. An invalid setting exits with `2` and changes nothing.

## Config UI

You can also change the bridge configuration in the UI:

![The web UI's Settings page: fields for the TCP port, the text encoding and the speech buffer size, then a checkbox for the Playwright server and a field for its version. Each section has its own Save and Revert buttons.](images/config-ui.png)

> Note that changes here might require a bridge restart.
