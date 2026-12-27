# Troubleshooting

Common problems, what causes them and how to fix them. Start with
`npx @screenreader-speech-capture/client status` and the [bridge log](operations.md#logging).

## Installing

| Symptom | Likely cause | Fix |
|---|---|---|
| `npm.ps1 cannot be loaded because running scripts is disabled on this system`, or the same for another command's `.ps1` | PowerShell's execution policy blocks scripts, the default on a fresh Windows. | Allow local scripts for your user, or use a Command Prompt ([Node.js in PowerShell](vm-setup.md#nodejs-in-powershell)). |
| `node` or `npm` is not recognized right after installing Node.js | The prompt was open before the installation. | Open a new one. |

## Connection

| Symptom | Likely cause | Fix |
|---|---|---|
| `status` exits with code `2`, or `curl http://<vm-ip>:5151/...` times out, but `http://localhost:5151` works on the VM | The Windows firewall drops the requests, often without ever showing a prompt. | Add the firewall rule and remove `node.exe` Block rules ([Firewall](vm-setup.md#firewall)). |
| The bridge URL doesn't answer, even on the VM | It is the hypervisor host's address (for example `192.168.122.1` with libvirt), not the VM's. | Use an address from the `HTTP API` row of the bridge's `ready` summary or from `ipconfig` on the VM ([Firewall](vm-setup.md#firewall)). |
| `403 FORBIDDEN`: `Host "…" is not allowed` | The client reaches the bridge through a DNS name that isn't the VM's own name. The bridge refuses unknown names against DNS rebinding. | Add the name with `--allowed-hosts` or `http.allowedHosts`, or use the VM's IP address ([Host and origin](security.md#host-and-origin)). |
| Requests hang (timeout), even on the VM, and `netstat` shows `ESTABLISHED` and `CLOSE_WAIT` connections on the bridge's port | Older bridges stopped completely while text was selected in their console window (QuickEdit): console writes block on Windows. | Press `Enter` or `Esc` in the console window to continue. Update the bridge: it now writes to the console from a separate thread ([Logging](operations.md#logging)). |
| The web UI doesn't load in a new tab, without an error, while other tabs show the Monitor | Every open Monitor keeps a connection for its live log, and a browser allows only six to the same address. | Close some of the Monitor tabs. |
| `connection refused` | The bridge isn't running, or listens on `127.0.0.1` only. | Start it, check `--http-host` and `http.host` ([a saved host that can't be bound](configuration.md#a-saved-host-that-cant-be-bound)), and read the [bridge log](operations.md#logging). |
| The bridge doesn't start at all | Node.js is older than 24.13.1. | Install a current Node.js LTS ([Requirements](vm-setup.md#requirements)). |

## Speech

| Symptom | Likely cause | Fix |
|---|---|---|
| No speech arrives, and `tcp.connections` is still empty after the screen reader should have spoken (for example after `Insert+T`; before its first words an empty list [is normal](speech-capture.md#wire-format)) | The screen reader doesn't use the socket voice. | Select the socket voice: NVDA lists it as **"Text To Socket 127.0.0.1:4449 (English)"** or **"… (German)"**, JAWS as **`sscEnglish`** or **`sscGerman`** ([names](vm-setup.md#voice-names-in-nvda-and-jaws), [Screen reader setup](vm-setup.md#screen-reader-setup)). |
| | The voice sends to another port than the bridge listens on. | Compare the port in the voice's display name with `--tcp-port`. |
| | The bridge started after the screen reader spoke, and the engine gave up on that text. | Nothing to fix: the next `Speak` call opens a new connection. Start the bridge before the screen reader if you need the first words. |
| The socket voice is not in the screen reader's voice list | SAPI keeps separate voice lists for 32-bit and 64-bit programs, and the voice is only registered for one. | Check both control panels (`%windir%\SysWOW64\Speech\SpeechUX\sapi.cpl` for 32 bit, `%windir%\System32\Speech\SpeechUX\sapi.cpl` for 64 bit). Run `text-to-socket-engine-register` again in an **administrator** prompt and restart the screen reader ([Socket voice setup](vm-setup.md#socket-voice-setup)). |
| The socket voice is not listed in a German (or other non-English) JAWS | The voice is registered as English (`409`), and JAWS only lists voices matching the profile's language. | Give German its own voice, marked `407` only (`sscGerman`), and restart JAWS. JAWS reads only the first language of a voice, so a voice marked `407;409` is listed for one language only ([A voice for each language](vm-setup.md#a-voice-for-each-language)). |
| The profile's German entry and its English entry offer different socket voices | Each language lists only the voices that carry its id, so a marked voice shows in both and an unmarked one in English only. | One voice per language is the fix: the [setup script](vm-setup.md#setup-script) removes every socket voice but `sscEnglish` and `sscGerman` and marks each with its own language, then select the voice of **each** language of the profile ([JAWS language detection](vm-setup.md#jaws-language-detection)). Two voices can also send to two ports, and only one of them reaches the bridge. |
| JAWS's own messages are captured, but web pages are read aloud | *Detect Language Changes* switches to another voice for the page's `lang`. | Turn it off in Settings Center, also for the browser, or set the socket voice for every language in the profile ([JAWS language detection](vm-setup.md#jaws-language-detection)). Happens with any JAWS language. |
| Characters are wrong, or arrive as `?` | The text is decoded with the wrong code page, or the code page can't represent the character. | Check `tcp.encoding` in `status`. Set the VM's code page on the [Settings](web-ui.md#settings) page or with `--tcp-encoding`. Characters outside the ANSI code page can't be fixed on the bridge side ([Wire format](speech-capture.md#wire-format)). |
| The first line of a connection is missing | It looked like `voice=<id>` and was taken as the header. | Rare. Give voices a header so the first line is always the header. |
| `truncated: true` in a response | The buffer was full and dropped entries you asked for, or the bridge restarted after the `since` you passed. | After a [restart](operations.md#restarting-the-bridge), start a new session. Otherwise raise `buffer.maxEntries` (on the [Settings](web-ui.md#settings) page or in the config), or wipe old sessions with `clear()` when you no longer need them. |
| A test passes with NVDA and fails with JAWS (no speech after a load, the element's name missing after a script focus, a button the button key never reaches) | JAWS speaks, waits and moves differently. | [NVDA and JAWS](nvda-and-jaws.md) lists what was recorded and what the tests do about it. |
| Text differs from what you expected (`"Submit button"` instead of `"Submit, button"`) | Wording depends on screen reader, version, language and verbosity. | Use `normalize`, a regex, or record the real text once and assert on that. See [Limitations](limitations.md). |
| A wait fails with `BridgeUnreachableError` | The bridge stopped, or the connection to it was lost while the wait ran. | Check `status`. The failed wait says nothing about what was said ([Before a wait says no](client-api.md#before-a-wait-says-no)): repeat the step if that is harmless. |
| Waits only find a match when their `timeout` ends | The live feed doesn't arrive, for example because a proxy holds the stream back. The waits still read the buffer at the end. | Connect to the bridge directly, or turn off buffering for `/api/v1/speech/stream` in the proxy. |
| Speech you never heard is recorded | Speech that the screen reader interrupted is still recorded. | Expected. Use `waitForSilence()` and assert on the last entries. |

## Browser and input

| Symptom | Likely cause | Fix |
|---|---|---|
| The browser opens, but the screen reader says nothing about the page | The browser runs **headless** (no window). | Pass `headless: false` (the fixture does it) ([Playwright server](playwright-server.md#playwright-server)). |
| | The browser window is not the **foreground** window. | `setFocus(page)` or CLI `focus` ([Native input](native-input.md#bringing-the-browser-to-the-front)). The answer to a key names the [window in front](native-input.md#which-window-received-the-input). |
| `page.goto('http://localhost:…')` fails with `net::ERR_CONNECTION_REFUSED`, or opens the wrong app | The browser runs on the VM, so `localhost` is the VM, not the machine that runs the tests. | Set `speechCaptureExposeNetwork: '<loopback>'` (or `exposeNetwork` in `connectOptions`), or use an address the VM reaches ([Reaching the app under test](playwright-server.md#reaching-the-app-under-test)). |
| `press … --capture` prints nothing, `"status": "no-speech"` | The keys went to another window (a dialog, a new window, the bridge console), or the screen reader is slow to announce this step. | Read what came late with `speech --since <startSeq>`, or wait for it with `wait-silence --since <startSeq>`. Otherwise `focus` again and repeat the step if that is harmless; for slow steps raise `--first-within` ([When a step fails](agents.md#when-a-step-fails)). |
| `wait-silence` returns before the announcement | Without `--since` it counts the quiet from its call. With it, other speech came first (typing echo, a button's name). | Pass `--since` the step's marker. For an expected announcement `wait` for it first; else raise `--quiet-for` ([Waiting for speech that comes late](client-api.md#waiting-for-speech-that-comes-late)). |
| CLI `focus` fails with `NOT_FOUND` | No headed browser is open on the bridge's Playwright server yet. | Open the page first (`npx playwright open` or a test), then `focus`. |
| `FOCUS_FAILED` from `focus` or `setFocus` | Windows refused to bring the window forward: a locked or disconnected desktop, or an elevated window in front. | Unlock the desktop in the VM's console and close elevated windows ([Bringing the browser to the front](native-input.md#bringing-the-browser-to-the-front)). |
| `WRONG_WINDOW` from `press` or `pressKeys` | A window of the expected browser wasn't in front: a notification, a terminal, the screen reader's own dialog, a browser the bridge didn't start, or a locked desktop. Rarely: the VM's clock was set back after the Playwright server started, so its browser looks older than the server (the `debug` log says `left out … older than its parent`). | The error names the window. Focus the browser again and check how many keys were sent; for another window's keys drop `--expect` / pass `expectedTarget: 'any'` ([Requiring a target window](native-input.md#requiring-a-target-window)). After a clock change, restart the bridge. |
| Nothing works after an RDP session, or while its window is minimized | A disconnected or minimized RDP session has no active desktop: no input, no foreground window. | Sign in at the VM's console, or follow the rules for [Remote Desktop](vm-setup.md#remote-desktop). |
| Screen reader commands (`H`, `Insert+T`) do nothing | They were sent with Playwright (`page.keyboard`), which the screen reader never sees. | Use `pressKeys()` / CLI `press` ([Native input](native-input.md)). |
| A double press (`Insert+T` twice, to spell the title) counts as two single presses | Probably too much time between the two: NVDA allows 500 ms by default, and the bridge [holds and releases modifiers](native-input.md#key-names) for over 300 ms per chord. A second modifier or a busy VM adds to it. | Send both chords in one request without a pause (`delayMs: 0`, CLI `press … --delay 0`). If that isn't enough, raise the multiple key press timeout in NVDA's keyboard settings. |
| `press` / `click` fails with "The input may have been sent" | No answer came: the connection was lost, or the request waited too long behind other input. | Check what the screen reader and the page did (`speech`, `press Insert+Tab --capture`) before sending it again ([Input requests](client-api.md#input-requests)). |
| Only the first keys of a sequence arrived | The client gave up or was stopped, or the bridge shut down; the bridge log says how many chords it sent. | Send long sequences in several requests ([When the client gives up](native-input.md#when-the-client-gives-up)). |
| `pressKeys` / `click` returns `409 INPUT_DISABLED` | The bridge couldn't load `@jitsi/robotjs`; for `numpadEnter` and `numpadDivide` also `koffi`. | Native input only works on Windows. `error.message` and the `[native-input]` line of the bridge log name the reason. |
| `npm warn install-scripts … @jitsi/robotjs` while installing | npm flags the package's `node-gyp-build` install script. | Harmless; native input works. See [the warning](vm-setup.md#the-install-scripts-warning). |
| Native clicks land in the wrong place | Display scaling, browser zoom, or several monitors. | See the caveats in [Native input](native-input.md). |
| Native input does nothing at all | The bridge runs elevated or as a service, or the screen is locked. | Run non-elevated in the logged-in, unlocked user session. |

## Versions and services

| Symptom | Likely cause | Fix |
|---|---|---|
| `PlaywrightVersionError`, or `browserType.connect` fails with a version error | The client's Playwright major or minor differs from the server's. | Set `--playwright-version` to the version of your test project, or install the server's in the project. `status` shows the server's version ([Version](playwright-server.md#version)). |
| `BridgeHttpError` `INVALID_REQUEST` for an option the docs list (such as `mark: false`) | The bridge has an older minor API version that lacks it. | Update the bridge ([Versioning](http-api.md#versioning)). |
| The client throws `IncompatibleBridgeError` (CLI exit code `2`) | Bridge and client have different API major versions. | Compare `apiVersion` in `status` with the client's and update the older one. The package versions of bridge and client don't have to match ([Versioning](http-api.md#versioning)). |
| `browserType.connect` fails with `Executable doesn't exist at …chrome-headless-shell` | The browser was launched headless, and the bridge doesn't install the headless-only build. A headless browser has no window for the screen reader anyway. | Launch with `headless: false` ([Playwright server](playwright-server.md#playwright-server)). |
| The Playwright server stays `starting`, then `crashed`, and the log shows npm errors | The automatic install can't reach the npm registry or the browser download (offline, proxy). | Configure npm's proxy (`npm config set proxy …`) and `HTTPS_PROXY` for the browser download, or copy the cache folders from another machine ([Install](playwright-server.md#install)). |
| `status` shows the Playwright server as `failed` | The service crashed 5 times in a row, or its port stayed in use (`lastError` says which). | Look at the bridge log for its output, fix the cause, then restart the bridge, which empties the speech buffer ([Operations](operations.md#child-service-crashes)). |
| The bridge exits right after start: port in use | Another bridge (or another program) already uses the port. | Stop the other process or change the port. For the TCP port, the bridge asks for another one when it runs in a console ([TCP capture](../implementation/tcp-capture.md#listening-and-connections)); change the voice too. |
| `listen EACCES: permission denied` or "the system does not allow this port" | On Windows, Hyper-V, WSL or Docker reserve port ranges, which may include the port. | List them with `netsh interface ipv4 show excludedportrange protocol=tcp` and choose a port outside them. For the TCP port the bridge asks for another one when it runs in a console; change the voice too. |

## Screen reader

| Symptom | Likely cause | Fix |
|---|---|---|
| `WRONG_WINDOW` names "JAWS" or "JAWS Professional" about 30 minutes after JAWS started | In demo mode, JAWS counts down its last minutes in a dialog that comes to the front. | As in the next row. |
| JAWS stops talking after about 40 minutes | JAWS runs in demo mode without a license. | Restart Windows, reset the VM snapshot before each CI run, or license JAWS ([Screen reader licensing](vm-setup.md#screen-reader-licensing)). |
| Lots of extra speech while typing | Typing echo is on. | Turn off *Speak typed characters / words* in NVDA, or the JAWS equivalent. |
| The screen reader keeps reading the bridge console, in a loop | The console shows the speech (`--console-speech` is on), or a voice reconnects for every phrase so `connection … opened` lines keep coming. | Turn `--console-speech` off (other lines, such as `native-input … click`, are still printed, so a console that has the focus is read), keep the focus away from the console (start it minimized), or use `--log-level warn`. Read the speech in the log file instead ([Operations](operations.md#speech-text-stays-off-the-console)). |
| The UI's own log rows get recorded | The UI is open on the VM and the bridge doesn't see it as local (for example through a proxy or a port forward), so the log rows aren't hidden from the screen reader. | Open the UI from another machine, or on the VM through `http://127.0.0.1:5151/ui/` or its own IP ([Web UI](web-ui.md#accessibility-of-the-ui-itself)). |
