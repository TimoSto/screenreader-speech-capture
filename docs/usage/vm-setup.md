# VM setup

How to prepare the Windows machine or VM: requirements, the socket voice, the screen reader, and how to run the bridge there.

> Tested with NVDA and JAWS: the [setup steps](#checklist) and the [setup script](#setup-script) were
> followed on a fresh VM, and the [example tests](../../examples/playwright) run with both,
> except those for the W3C page, which are NVDA only. The project's own
> [screen reader tests](../../e2e/README.md) are written for NVDA, because
> [one test rarely passes with both](nvda-and-jaws.md#why-one-test-rarely-passes-with-both).

## Setup script

[`scripts/setup-vm.ps1`](https://github.com/TimoSto/screenreader-speech-capture/blob/@screenreader-speech-capture/bridge@0.15.0/scripts/setup-vm.ps1) does steps 2 and 3 of the
[checklist](#checklist) (except starting the bridge). Install
[Node.js](#requirements) first, then run this in a new **normal** (non-elevated) PowerShell. The
first command downloads the script, the second opens it: read it before you run it, because it asks
for administrator rights.

```powershell
irm 'https://raw.githubusercontent.com/TimoSto/screenreader-speech-capture/refs/tags/@screenreader-speech-capture/bridge@0.15.0/scripts/setup-vm.ps1' -OutFile setup-vm.ps1
notepad .\setup-vm.ps1
```

Then run it:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-vm.ps1
```

The link names a release, so changes to the script don't reach you unnoticed. That doesn't pin the
bridge: on a new VM the script installs the newest one, unless you choose a version
(`-BridgeVersion 0.15.0`).

The script runs under any execution policy and leaves it as it is. For commands you type yourself
afterwards, see [Node.js in PowerShell](#nodejs-in-powershell).

**`setup-vm.ps1 cannot be loaded. The file … is not digitally signed`:** you ran
`./setup-vm.ps1` on a copy downloaded in a browser. Windows marks it as coming from the internet,
and the `RemoteSigned` policy from [Node.js in PowerShell](#nodejs-in-powershell) refuses unsigned
files with that mark. Either run it as above (`powershell -ExecutionPolicy Bypass -File
.\setup-vm.ps1`), or remove the mark and run it directly:

```powershell
Unblock-File .\setup-vm.ps1
./setup-vm.ps1
```

It asks for these, or takes them as parameters:

| Question | Parameter | Left empty |
|---|---|---|
| Socket voice port | `-VoicePort` | the port in the bridge's config file, else `4449` |
| Socket voice name | `-VoiceName` | the name the `ssc` voices already share, else `Text To Socket 127.0.0.1:<port>`; each voice adds its language: `Text To Socket 127.0.0.1:4449 (German)` |
| Languages to make a voice for | `-VoiceLanguages` | German and English (`407,409`), plus the Windows display language if it is neither |
| Bridge version | `-BridgeVersion` | the installed one, else the newest (`newest` updates) |
| Test machine's address or subnet | `-RemoteAddress` | no firewall rule |
| Stop Chrome from offering to translate pages (not asked when it is off already) | `-ChromeTranslate` (`off` or `keep`) | `off` |

Then it:

- installs the bridge in that version,
- installs and registers the [socket voice](#socket-voice-setup), and makes one voice per language,
  `sscEnglish` and `sscGerman` (more with `-VoiceLanguages`), each sending to the port you chose.
  The voice id is what JAWS lists, and JAWS lists a voice only for the **first** language it carries,
  so a voice with two languages would be offered to one of them ([A voice for each
  language](#a-voice-for-each-language)),
- marks each voice with its own language only, which `add-voice` cannot do itself: it makes every voice
  English. On an English Windows the German voice matters: without it a German screen reader never
  lists a voice,
- removes the other socket voices: the `textToSocketVoice` that `register` made, and any other
  `ssc<something>` name an earlier run of the script left behind (`sscVoice`, `ssc<port>`). They
  would sit in the screen reader's list sending somewhere the bridge does not listen, which captures
  nothing and reports nothing. Voices under other ids are left alone,
- adds the [firewall](#firewall) rule. It only adds: existing rules are never changed or removed,
  and Block rules for `node.exe` are only reported,
- turns off [Chrome's offer to translate](#chromes-offer-to-translate), unless you said no,
- saves the port as the bridge's `tcp.port`
  ([`--save-config`](configuration.md#saving-flags-to-the-config-file); a port other than `4449`
  needs a bridge version that has this flag),
- creates the desktop shortcut **Screenreader speech capture**, which starts the bridge, with the
  project's icon (written to `%LOCALAPPDATA%\screenreader-speech-capture\shortcut.ico`),
- creates the desktop shortcut **Update screenreader speech capture** (the same icon with a green
  arrow up), which [updates the bridge](#updating-the-bridge). It runs a copy of the script, kept in
  the same folder as the icon.

It asks for administrator rights (UAC) only when the voice, the rule or the Chrome policy is
missing, so running it again with the same answers changes nothing. If you enter another account's password there, the
voice is installed in that account's npm folder, which your screen reader must be able to read:
better make your own account an administrator for the setup. It doesn't install Node.js or a screen
reader, and it doesn't start the bridge at sign-in.

**Running it again** is safe: it proposes what it finds (the saved port, the voice's name, the
installed bridge version), so pressing Enter at every question changes nothing, and it writes the
port to the config file only when it differs. Run it again to add the firewall rule later or to
repair a missing voice, language or shortcut. To update the bridge, use the shortcut
[**Update screenreader speech capture**](#updating-the-bridge) instead.

## Checklist

In this order (*admin* = an elevated prompt, everything else as the normal user):

1. Install [Node.js](#requirements) ≥ 24.13.1 (the LTS installer from nodejs.org, or
   `winget install OpenJS.NodeJS.LTS`), then
   [get PowerShell ready and check it](#nodejs-in-powershell).
2. *Admin:* [install and register the socket voice](#socket-voice-setup), and
   [open the firewall](#firewall) for port 5151.
3. [Install the bridge](#install-the-bridge), pinned, and start it once: the first start downloads
   Playwright and Chromium.
4. Install NVDA or JAWS and [select the socket voice](#screen-reader-setup).
5. [Check the setup](#checking-the-setup): speech arrives, and `status`, run on the test machine,
   shows a voice connection and native input. If it times out, see [Firewall](#firewall).
6. [Prepare the VM](#prepare-the-vm): no sleep or lock, 100 % scaling, no notifications, no
   [offer to translate](#chromes-offer-to-translate). For unattended runs also
   [auto-logon and autostart](#sign-in-and-autostart).
7. Optional: take a VM snapshot, to reset to before every CI run.

No Windows machine yet? Start with [Getting a Windows VM](#getting-a-windows-vm).

## Getting a Windows VM

Any x64 Windows 10 or 11 works, physical or virtual. A VM is easier: you can reset it to a
snapshot before every run, and the screen reader never talks over your own desktop.

- **Windows image:** Microsoft's free
  [Windows 11 Enterprise evaluation](https://www.microsoft.com/evalcenter/evaluate-windows-11-enterprise)
  runs for 90 days, long enough to try the project. For lasting CI, use a licensed Windows.
- **Hypervisor:** the project is developed with libvirt / KVM (virt-manager) on Linux. The bridge
  needs a desktop session, not a particular hypervisor.
- **Resources:** about 4 GB of memory, 2 CPUs and 64 GB of disk are enough for Windows, a browser and
  a screen reader.
- **Network:** the test machine must reach the VM's port 5151
  ([per hypervisor](#networks-per-hypervisor)).
- **Working on it:** the hypervisor's console or VNC is the simplest. Remote Desktop works too if
  you follow [its rules](#remote-desktop).

Then follow the [Checklist](#checklist) above.

### Networks per hypervisor

`<vm-ip>` is where the tests reach the VM. `<test-machine-ip>` in the [firewall rule](#firewall)
(the setup script's `-RemoteAddress`) is the address the test machine's requests **come from, as
Windows sees them**: behind NAT, that is not its usual network address. Only the libvirt row is
what the project uses; the others follow from how these networks normally work and are not tested.

| Where Windows runs | `<vm-ip>` | `<test-machine-ip>` |
|---|---|---|
| libvirt / KVM, `default` (NAT) network, tests on the host | The VM's address, such as `192.168.122.177` | The host on that network, `192.168.122.1` |
| Hyper-V, *Default Switch*, tests on the host | The VM's address (may change when the host restarts) | The host's address on `vEthernet (Default Switch)` (`ipconfig` on the host) |
| VMware Workstation or Fusion, NAT, tests on the host | The VM's address | The host's address on the NAT network (`VMnet8` on Windows), which is not the VM's gateway |
| VirtualBox, *NAT* (its default), tests on the host | `localhost`, after adding a [port forwarding](#virtualbox-nat) | `10.0.2.2` |
| Parallels or UTM, shared network, tests on the Mac | The VM's address | The Mac's address on that network |
| A bridged network, or another Windows PC in your network | The Windows machine's address | The test machine's address |

Run `ipconfig` on Windows for its address. On a virtual network that only your host and its VMs
are on, you can give the whole subnet instead of one address (such as `192.168.122.0/24`).

#### VirtualBox NAT

With VirtualBox's default *NAT*, nothing reaches the VM, not even the host. Either switch the
adapter to a bridged network, or add a rule under the adapter's **Port Forwarding**: protocol TCP,
host IP `127.0.0.1`, host port `5151`, guest port `5151`. Keep the host IP: without it, other
machines reach the unauthenticated port through your host.

#### Cloud or remote machines

The port has [no authentication](security.md), so never open it to the internet. Reach a cloud VM
through a VPN or a private network, or through an SSH tunnel (needs the OpenSSH server on
Windows). With the tunnel, the bridge is at `http://localhost:5151` on the test machine and needs
no firewall rule for 5151:

```bash
ssh -N -L 5151:localhost:5151 <user>@<windows-machine>
```

### From a Mac

- **Windows somewhere else** (a PC, a server, a cloud VM): work on it with Microsoft's **Windows
  App**, which is a [Remote Desktop](#remote-desktop) client. The tests reach the bridge over the
  network ([above](#networks-per-hypervisor)), not through Windows App.
- **Windows in a VM on the Mac:** a Mac with Apple silicon runs only Windows on ARM, which the
  project has **not tested** (the same goes for ARM PCs). The socket voice ships x86 and x64 DLLs
  only. Use an x64 Windows elsewhere if you want a tested setup.
- **No `Insert` key:** send screen reader keys from the Mac through the bridge
  (`npx -y @screenreader-speech-capture/client@<version> press Insert+T --url http://<vm-ip>:5151`),
  or turn on *Caps Lock* as an NVDA modifier key (NVDA → **Settings…** → **Keyboard**).

## Requirements

On the Windows machine or VM that runs the screen reader:

| Requirement | Notes |
|---|---|
| Windows 10 / 11 | Physical or VM. Needs an interactive, unlocked desktop session (see [Running on the VM](#running-on-the-vm)). |
| A firewall rule for the bridge's ports | **Required.** Windows may block the ports without asking (see [Firewall](#firewall)). |
| Node.js ≥ 24.13.1 | Includes `npx`. The bridge doesn't start on older versions. (The [client](client.md) on your own machine needs the same Node ≥ 24.13.1.) |
| JAWS **or** NVDA | Both can use SAPI 5 voices. JAWS without a license runs in 40-minute demo mode (see [Running on the VM](#running-on-the-vm)). |
| [`text-to-socket-engine`](https://www.npmjs.com/package/text-to-socket-engine) | The SAPI 5 voice that forwards speech text over TCP. Registering it needs an administrator prompt (see [Socket voice setup](#socket-voice-setup)). |
| Playwright browsers | Playwright's Chromium is installed automatically ([Install](playwright-server.md#install)). Branded Chrome / Edge are recommended; install them yourself (their installers need administrator rights). |
| Internet access on the first start | The bridge installs the configured Playwright version from the npm registry and downloads Chromium for the Playwright server (a few hundred MB). Behind a proxy, set npm's proxy settings and `HTTPS_PROXY`. Later starts need no network. |
| [`@jitsi/robotjs`](https://www.npmjs.com/package/@jitsi/robotjs) | Native keys and clicks. An **optional** dependency with prebuilt Windows binaries, installed with the bridge; no build tools needed. Without it the bridge still runs, and the input endpoints answer `INPUT_DISABLED`. |
| [`koffi`](https://koffi.dev/) | Bringing a browser window to the front (`focus`, `setFocus`), naming the [window that received input](native-input.md#which-window-received-the-input) and the keys [numpad Enter and Divide](native-input.md#numpad-keys). Also **optional** and installed with the bridge, prebuilt. Without it clients fall back to a native click, and those two keys answer `INPUT_DISABLED`. |

Whether the two optional packages loaded shows in `input` of `npx @screenreader-speech-capture/client status`
(`native` and `focus`, each with the `reason` when it is off) and in the `[native-input]` line of the bridge log.

**Administrator rights** are needed only for registering the voice, the firewall rule and installing
Chrome / Edge. The bridge itself must run **without** them ([why](#run-in-the-user-session-not-as-a-service)).

For development you also need [pnpm](https://pnpm.io/) (see [Development](../implementation/development.md)).

## Node.js in PowerShell

After installing Node.js, open a **new** PowerShell: one that was already open doesn't find `node`
and `npm`.

On a fresh Windows 10 or 11, PowerShell's execution policy blocks scripts, and `npm`, `npx` and the
commands installed with `npm -g` (the bridge, `text-to-socket-engine-register`) each start through a
`.ps1` script. They fail with `… cannot be loaded because running scripts is disabled on this
system`. Allow local scripts for your user (no administrator rights needed):

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

`RemoteSigned` runs scripts created on this machine, as npm's are, and still refuses unsigned
downloaded ones. It changes the policy of the current user only: if your administrator prompt uses
another account, run it there too.

If you'd rather not change it, or a Group Policy overrides it, run the `npm` and bridge commands in
a **Command Prompt**, or in PowerShell by their `.cmd` names (`npm.cmd`,
`text-to-socket-engine-register.cmd`). `New-NetFirewallRule` ([Firewall](#firewall)) needs
PowerShell.

Check it:

```powershell
node -v   # v24.13.1 or newer
npm -v    # prints a version, no error
```

## Install the bridge

In a **normal** (non-elevated) prompt, install a pinned version globally and start it:

```powershell
npm i -g @screenreader-speech-capture/bridge@<version>
screenreader-speech-capture-bridge
```

`npm view @screenreader-speech-capture/bridge version` prints the newest version (also on the
[npm page](https://www.npmjs.com/package/@screenreader-speech-capture/bridge)). The first start
installs Playwright and Chromium in the background, which takes a few minutes (the bridge log shows
`[playwright-server]` output; `status --wait-ready --timeout 10m` waits
for it), and prints the URLs it can be reached at. A global install, not `npx`: `npx` looks the package up on every start and picks up new versions
without notice. The `npm warn install-scripts` line is expected
([below](#the-install-scripts-warning)).

Coming from `screenreader-speech-capture`? See
[Migrating from older versions](#migrating-from-older-versions).

### Updating the bridge

With the desktop shortcut **Update screenreader speech capture**, which the [setup
script](#setup-script) creates: it installs the newest version. It doesn't start the bridge: use the
shortcut **Screenreader speech capture** for that afterwards.

- If the bridge is running, it asks you to stop it first (close its window) and waits. That
  [deletes the recorded speech and sessions](operations.md#restarting-the-bridge), so make sure nobody
  is testing. It doesn't stop the bridge itself.
- It stops before installing if the new version needs a newer Node.js.
- Afterwards it warns if native input can't be loaded or the Playwright version changed.
- If the update fails, the window shows the error. If the install had already begun, it also shows
  the command that brings the old version back.
- With nothing newer to install, it says so and changes nothing. A running bridge keeps running.

If the setup script ran before it created this shortcut, download the script and run it once more.

Without the shortcut, or for a certain version: stop the bridge (close its window), install the new
version the same way as the first one, and start it again:

```powershell
npm i -g @screenreader-speech-capture/bridge@<version>
```

For the newest version, without looking it up:

```powershell
npm i -g @screenreader-speech-capture/bridge@latest
```

The config file, the socket voice, the firewall rule and the desktop shortcuts stay as they are, so
the [setup script](#setup-script) isn't needed for an update. A new version can bring a new
[Playwright version](playwright-server.md#version): install that one in the test projects and on the
agents' machines too.

## Socket voice setup

[`text-to-socket-engine`](https://github.com/AmadeusITGroup/Assistive-Webdriver/tree/master/components/text-to-socket-engine)
is a SAPI 5 text-to-speech engine that produces no audio. It sends every piece of text it is asked
to speak to a TCP address that is set per voice.

### Install

In an **administrator** prompt:

```powershell
npm install -g text-to-socket-engine@0.0.3
text-to-socket-engine-register
```

The version is pinned because the package's DLLs are registered with administrator rights
([security](security.md#the-socket-voice)).

The package ships a 32-bit and a 64-bit DLL (`TextToSocketEngine-x86.dll`,
`TextToSocketEngine-amd64.dll`). `text-to-socket-engine-register` registers both, in both registry
views, so 32-bit and 64-bit screen readers can use the engine, and it makes one voice of its own,
`textToSocketVoice`, on port `4449`.

That voice is then replaced by two this project names, one per language, in the same
**administrator** prompt (the `foreach` marks the German voice, [see below](#a-voice-for-each-language)):

```powershell
text-to-socket-engine-add-voice sscEnglish "Text To Socket 127.0.0.1:4449 (English)" 127.0.0.1 4449 voice=sscEnglish
text-to-socket-engine-add-voice sscGerman "Text To Socket 127.0.0.1:4449 (German)" 127.0.0.1 4449 voice=sscGerman
foreach ($root in 'HKLM\SOFTWARE\Microsoft', 'HKLM\SOFTWARE\WOW6432Node\Microsoft') {
  reg add "$root\Speech\Voices\Tokens\sscGerman\Attributes" /v Language /t REG_SZ /d 407 /f
  reg add "$root\Speech\Voices\Tokens\sscGerman" /v 407 /t REG_SZ /d "Text To Socket 127.0.0.1:4449 (German)" /f
}
text-to-socket-engine-remove-voice textToSocketVoice
```

**One voice per language, whatever the port.** `sscEnglish` is the voice to select in an English
screen reader and `sscGerman` in a German one; which port they send to is in the display name and in
the `Port` value, not in the id. `remove-voice` only drops the voice `register` made, the engine
stays registered (`unregister` would take the DLLs' registration with it).

It matters that only these are left: a screen reader lists every voice that sends somewhere, and
only these reach the bridge. Both voices send to the same port, so the bridge captures speech from
either.

### Check the installation

The register command prints nothing, also when it fails. Check both registry views (no
administrator rights needed):

```powershell
reg query "HKLM\SOFTWARE\Microsoft\Speech\Voices\Tokens\sscEnglish"
reg query "HKLM\SOFTWARE\WOW6432Node\Microsoft\Speech\Voices\Tokens\sscEnglish"
```

Each lists the voice's display name, its `Host` and its `Port`, and `Attributes` holds the languages
it is marked with. `ERROR: The system was unable to find the specified registry key or value` means
the voice is missing in that view: run the commands of
[Install](#install) again in an **administrator** prompt. The German voice and a voice someone added
under another id are checked the same way, with that id in place of `sscEnglish`. That speech arrives is
[checked](#checking-the-setup) once a screen reader uses the voice.

### More voices / other ports

```powershell
# text-to-socket-engine-add-voice <id> "<display name>" <host> <port> [tcpHeader]
text-to-socket-engine-add-voice sscEnglish "Text To Socket 127.0.0.1:5000 (English)" 127.0.0.1 5000 voice=sscEnglish
text-to-socket-engine-add-voice sscGerman "Text To Socket 127.0.0.1:5000 (German)" 127.0.0.1 5000 voice=sscGerman
foreach ($root in 'HKLM\SOFTWARE\Microsoft', 'HKLM\SOFTWARE\WOW6432Node\Microsoft') {
  reg add "$root\Speech\Voices\Tokens\sscGerman\Attributes" /v Language /t REG_SZ /d 407 /f
  reg add "$root\Speech\Voices\Tokens\sscGerman" /v 407 /t REG_SZ /d "Text To Socket 127.0.0.1:5000 (German)" /f
}
text-to-socket-engine-remove-voice textToSocketVoice
text-to-socket-engine-unregister      # removes the engine and the voice it made
```

A new port is not a new voice: run `add-voice` for each voice again with the other port, which
rewrites the token in place, and keep the names to select. `add-voice` needs no un-install of
anything, but it does write a voice as English again, so mark the German voice again as well
([A voice for each language](#a-voice-for-each-language)).

`unregister` takes the engine's COM registration away and drops only *its own* voice, so the
`ssc` tokens are left listed and unable to load; register and add the voices again to undo it.

The optional `tcpHeader` is sent once as the first line of every new connection. Give it the
form **`voice=<id>`**, so the bridge can tell it apart from speech (see
[Speech capture](speech-capture.md)). The bridge stores `<id>` as `voice` on each
speech entry, which tells you which voice it came from when several are in use — so renaming a voice
changes what your tests see there.

A voice for a third purpose at the same time is fine, for two screen readers on one machine say. Give
it an id that does **not** start with `ssc`: [the setup script](#setup-script) treats
`ssc<something>` as its own naming and removes the ones it does not use.

A voice you add here needs its language marked as well, or a screen reader in another language does
not list it: see [A voice for each language](#a-voice-for-each-language) below.
[The setup script](#setup-script) marks the voices it creates.

### A voice for each language

`add-voice` always registers a voice as English (en-US, language `409`). A German JAWS only lists
SAPI 5 voices whose language matches its voice profile, so it doesn't offer an English-only voice
(seen with JAWS in German on a German Windows).

**Give each language a voice of its own, and mark it with that language only.** A voice can carry
several languages (SAPI allows a `;`-separated list such as `407;409`), but JAWS reads only the
**first** one: with `407;409` an English JAWS did not list the voice, and with `409;407` a German
one did not. So `sscEnglish` stays as `add-voice` made it, and `sscGerman` is marked as German,
in an **administrator** prompt, in both the 64-bit and the 32-bit registry view:

```powershell
text-to-socket-engine-add-voice sscGerman "Text To Socket 127.0.0.1:4449 (German)" 127.0.0.1 4449 voice=sscGerman
foreach ($root in 'HKLM\SOFTWARE\Microsoft', 'HKLM\SOFTWARE\WOW6432Node\Microsoft') {
  reg add "$root\Speech\Voices\Tokens\sscGerman\Attributes" /v Language /t REG_SZ /d 407 /f
  reg add "$root\Speech\Voices\Tokens\sscGerman" /v 407 /t REG_SZ /d "Text To Socket 127.0.0.1:4449 (German)" /f
}
```

- `407` is the hex language id of German (Germany). For another language, use its id (`40c` for
  French) and an id such as `sscFrench`; the setup script's `-VoiceLanguages` does this.
- SAPI reads a voice's display name from a value named after the language id. Registration only
  writes `409` (English), so the second `reg add` adds a `407` value with the same name. Without it,
  some voice lists show the voice without a name or skip it
  ([what registration writes](../implementation/text-to-socket-engine/voice-registration.md#creating-the-token)).
- Restart the screen reader completely afterwards.
- Running `add-voice` for the id again (to move the voice to another port, say) writes it anew as
  English, and so does `text-to-socket-engine-register` for its own voice: run the commands again
  after either. [The setup script](#setup-script) does the marking itself, in both views, and marks
  the name under each language id.
- All voices send to the **bridge's port** (`tcp.port`, default `4449`). A different port sends
  nothing, silently: the bridge only listens on one port.
- The package ships 32-bit and 64-bit DLLs. If the voice only shows in a 32-bit screen reader, check
  the values under `HKLM\SOFTWARE\WOW6432Node\Microsoft\Speech\Voices\Tokens\sscGerman`.

A German JAWS also needs *Detect Language Changes* turned off
([JAWS language detection](#jaws-language-detection)).

> **Voice not listed?** See [Troubleshooting](troubleshooting.md#speech).

## Screen reader setup

The web UI's [Setup page](web-ui.md#setup) repeats the short steps of this page (socket voice, screen
reader, firewall, connecting the test machine) with the bridge's live values: change both together.
In both screen readers, select the socket voice. They
[list it under different names](#voice-names-in-nvda-and-jaws).

Check the screen reader's **bitness**: a 64-bit screen reader only sees the 64-bit voice
registration, a 32-bit one only the 32-bit one. `text-to-socket-engine-register` registers both,
but a voice added later with `add-voice` or a registry change (as for the German voice) may need
both views ([bitness](../implementation/text-to-socket-engine/quirks.md#bitness)).

### Before you select the socket voice

The socket voice produces no audio: the screen reader's speech goes silent as soon as you select it
(its [sounds are a separate matter](limitations.md#what-is-captured)). A test VM can stay that way.
On a machine where you rely on speech, **first** create a separate profile and select the voice only
there (NVDA step 1, JAWS step 2), and know the way back.

### Getting an audible voice back

- **NVDA with a profile:** `NVDA+control+p`, select the profile, **Manual deactivate**.
- **NVDA without one:** `NVDA+control+s` and choose your previous synthesizer. If the
  configuration wasn't saved since the change, `NVDA+control+r` reverts to the saved one. NVDA by
  default also saves when it exits. As a last resort, `NVDA+control+r` three times resets **all**
  settings to factory defaults.
- **JAWS:** `Control+Insert+S` (laptop layout: `CapsLock+Control+S`) and select your previous voice
  profile.

You don't hear these dialogs while the socket voice is active. Windows Narrator doesn't use it:
`Windows+Control+Enter` starts and stops Narrator.

### Voice names in NVDA and JAWS

| Voice | NVDA lists | JAWS lists |
|---|---|---|
| `sscEnglish`, on the default port | `Text To Socket 127.0.0.1:4449 (English)` | `sscEnglish` |
| `sscGerman`, on the default port | `Text To Socket 127.0.0.1:4449 (German)` | `sscGerman` |
| the same, on another port | `Text To Socket 127.0.0.1:<port> (English)` and `(German)` | `sscEnglish`, `sscGerman` |

A voice is registered with both a display name and an id, which `add-voice` also stores as the
voice's `Name` attribute
([what gets written](../implementation/text-to-socket-engine/voice-registration.md#what-gets-written-where)).
NVDA shows the display name, so the port you set is the thing you can read there. JAWS shows the id,
apparently because it reads the `Name` attribute (inferred from what its voice list shows), so
the id is what to look for in its profile. One id per language for every port is deliberate: the
profile has a voice per language, and each one is a single thing to get right.

### NVDA

1. On a machine where you rely on speech: `NVDA+control+p` → **New**, name the profile, keep
   manual activation, then select it and choose **Manual activate**. What you change from now on
   is saved in it. Skip this on a test VM: NVDA's source suggests that a manually activated profile
   isn't active any more after a restart, so NVDA would come back with the audible voice.
2. Open the NVDA menu (`NVDA+N`) → **Preferences** → **Settings…** → **Speech**.
3. Under **Synthesizer**, choose **Change…** → **Microsoft Speech API version 5** → OK.
4. Under **Voice**, select the socket voice.
5. Optional, for less noisy recordings:
   - **Keyboard** category: turn off *Speak typed characters* and *Speak typed words*.
   - **Speech** category: set *Punctuation/symbol level* to the level your tests expect.
6. **General** category: turn on *Start NVDA after I sign in*, so NVDA runs after a VM restart.

### JAWS

With a German (or other non-English) JAWS, the voice of that language has to exist
([A voice for each language](#a-voice-for-each-language)): otherwise JAWS doesn't list one in step 3.

1. Open JAWS → **Options** → **Voices** → **Voice Adjustment…**.
2. Create or select a **voice profile** and set its **Synthesizer** to **SAPI 5** (the exact label
   can differ between JAWS versions). On a machine where you rely on speech, note the name of the
   profile in use and create a new one: don't change the old one.
3. Select the socket voice of each language (`sscEnglish`, `sscGerman`, listed
   [by their id](#voice-names-in-nvda-and-jaws)) as the **Voice** of the profile **for every
   language it lists**, and apply it to all contexts (PC Cursor,
   Keyboard, Message, …) so that all speech is captured. A language left on another voice is spoken
   aloud and reaches the bridge not at all.
4. Save the profile. Make it the default only on the test VM.
5. Turn off *Detect Language Changes* ([below](#jaws-language-detection)), or web pages are read
   by another voice.
6. Optional: lower verbosity (**Settings Center** → *Verbosity*) to match what your tests expect.
7. Let JAWS start at sign-in (**Settings Center** or the Startup Wizard: *Automatically start JAWS*
   after signing in; the label differs between JAWS versions), so it runs after a VM restart.

#### JAWS language detection

With *Detect Language Changes* (German: *Sprachwechsel erkennen*) on, JAWS reads a page with the
voice its profile assigns to the page's language (`lang="de"`, `lang="en"`), not with the socket
voice. That voice is usually an audible one: the page is read aloud and never reaches the bridge,
while JAWS's own messages (window titles, menus) still do. This happens with any JAWS language,
whenever a page's `lang` differs from the profile's.

1. Open **Settings Center** (`Insert+F2`).
2. Search for *Detect Language Changes* (*Sprachwechsel erkennen*) and turn it off (some versions
   offer *Never* instead of a checkbox).

If your tests need language switching, keep it on and instead select the socket voice for every
language in the voice profile (**Voice Adjustment…**, see step 3 above; *Stimmenprofile* in a
German JAWS).

Either way, JAWS speaks the page's own text in the page's language and its own words (roles, states,
messages) in JAWS's language, so a German JAWS announces an English field as `Eingabefeld`
([names come from the page, roles and messages from the screen reader](limitations.md#screen-readers-and-platforms)).

### Checking the setup

The [Setup page](web-ui.md#setup) of the web UI (`http://localhost:5151/ui/setup` on the VM) shows
what the bridge knows about the setup and tests that speech arrives. By hand:

With the bridge running, press a key that makes the screen reader speak (for example
`Insert+T` to read the window title). The text should appear within a few milliseconds on the
Monitor page of the [web UI](web-ui.md) (`http://localhost:5151/ui/` on the VM).

Don't watch it with the client's `tail` in a console on the VM: the screen reader would read the
printed speech, which is recorded and printed again
([a feedback loop](operations.md#speech-text-stays-off-the-console)).

Then, from the machine that runs the tests (where `tail --url http://<vm-ip>:5151` is safe for
watching in a terminal):

```bash
npx -y @screenreader-speech-capture/client@<version> status --url http://<vm-ip>:5151
```

It should show at least one voice connection (`tcp.connections`), native input and focus as
available (`input`), and the Playwright server as `running` once its first install is
done. A native key press through the bridge checks the whole chain, keyboard hook included:

```bash
npx -y @screenreader-speech-capture/client@<version> press Insert+T --capture --url http://<vm-ip>:5151
```

The exact text depends on the screen reader, its version and its verbosity settings. Phrases like
`"Submit, button"` in these docs are only examples.

## Running on the VM

### Run in the user session, not as a service

Windows services run in **session 0**. Browsers started there are invisible to the
screen reader on the user's desktop, and native input can't reach the desktop. Run the bridge
**in the logged-in user session** instead, **non-elevated**:

- **Task Scheduler**: trigger *At log on*, action `cmd /c screenreader-speech-capture-bridge`,
  with *Run only when user is logged on* selected and *Run with highest privileges* **not** selected.
- or a shortcut in the **Startup** folder (`shell:startup`).

Install a **pinned version** globally (`npm i -g @screenreader-speech-capture/bridge@<version>`) instead of
using `npx` at log on. At log on the network may not be ready yet, and `npx` would pick up new
versions without notice.

#### The `install-scripts` warning

Recent npm versions print this when you install globally:

```text
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   @jitsi/robotjs@0.6.24 (install: node-gyp-build)
```

It is expected and harmless. `@jitsi/robotjs` is the only dependency with an install script
(`node-gyp-build`); Playwright has none, so they don't show up. npm only
warns that a future version will block such scripts by default. The script still runs, and the
package ships prebuilt Windows binaries that load either way, so native input works. To silence
the warning, allow the script: `npm i -g --allow-scripts=@jitsi/robotjs @screenreader-speech-capture/bridge@<version>`
(once) or `npm config set allow-scripts=@jitsi/robotjs --location=user` (for all global installs).
The bridge's own Playwright install runs with `--ignore-scripts` and prints nothing.

### Prepare the VM

While tests run, the VM needs a logged-in, unlocked desktop with the bridge and the screen reader
running, and nothing that pops up in front of the browser.

> These steps have not been tried on a fresh VM yet. Menu names are those of Windows 11 and can
> differ between versions.

#### Keep the desktop usable

- **No sleep, display stays on** (`0` minutes: never; for the power plan in use, on AC power):

  ```powershell
  powercfg /change standby-timeout-ac 0
  powercfg /change hibernate-timeout-ac 0
  powercfg /change monitor-timeout-ac 0
  ```

- **No lock:** set **Settings** → **Accounts** → **Sign-in options** → *If you've been away, when
  should Windows require you to sign in again?* to **Never**, and the screen saver to *(None)*
  (search for *screen saver* in the Start menu). Windows Hello or a company policy can grey out or
  override these.
- **A fixed screen resolution with 100 % scaling** (for native clicks): **Settings** → **System** →
  **Display**. Turn off your hypervisor's automatic resizing of the guest display, if it has one:
  it changes the resolution with the window.
- **No notifications:** turn them off under **Settings** → **System** → **Notifications**. A toast
  takes the focus, gets spoken and lands in the recording.
- **No update restarts during a run:** install the pending updates, then pause updates
  (**Settings** → **Windows Update**). A pause ends after a while, also in a restored snapshot, so
  update the VM and take a new snapshot from time to time.
- **Remote Desktop:** don't just disconnect, because a disconnected session has no active desktop
  ([Remote Desktop](#remote-desktop)).

#### Chrome's offer to translate

Chrome offers to translate a page in another language than its own, such as an English page in a
German Chrome. The screen reader reads the offer, sometimes instead of the page's title. The
[setup script](#setup-script) turns it off; by hand, run these in an elevated prompt and restart
Chrome:

```bat
reg add "HKLM\SOFTWARE\Policies\Google\Chrome" /v TranslateEnabled /t REG_DWORD /d 0 /f
reg add "HKLM\SOFTWARE\Policies\Google\Chrome for Testing" /v TranslateEnabled /t REG_DWORD /d 0 /f
```

It has to be this policy: Playwright starts Chrome with a new profile each time, so a change in
Chrome's settings doesn't reach it. The policy holds for every user of the machine, and Chrome then
says that it is managed by your organization. The first key is for installed Chrome
(`channel: 'chrome'`), the second for Playwright's own Chromium, which is Chrome for Testing. Edge is
not covered. To undo it:

```bat
reg delete "HKLM\SOFTWARE\Policies\Google\Chrome" /v TranslateEnabled /f
reg delete "HKLM\SOFTWARE\Policies\Google\Chrome for Testing" /v TranslateEnabled /f
```

#### Sign-in and autostart

This part is only needed for unattended runs, such as CI on a VM that restarts or is reset.
**Doing it by hand works just as well:** log in, start the bridge and the screen reader, and leave
the desktop unlocked while the tests run. You repeat this after every restart.

- **Log on automatically:** run
  [Sysinternals Autologon](https://learn.microsoft.com/en-us/sysinternals/downloads/autologon),
  enter the account that runs the bridge and the screen reader, and choose **Enable** (**Disable**
  undoes it). It stores the password encrypted, but an administrator of the VM can retrieve it,
  and whoever sees the VM's console gets an open desktop. Use it on a test VM only.
- **Start the bridge at sign-in** with a shortcut in the Startup folder. After the
  [setup script](#setup-script), copy its desktop shortcut there:

  ```powershell
  Copy-Item "$([Environment]::GetFolderPath('Desktop'))\Screenreader speech capture.lnk" `
    -Destination ([Environment]::GetFolderPath('Startup'))
  ```

  Without the script, press `Windows+R`, open `shell:startup`, and create a shortcut there
  (right-click → **New** → **Shortcut**) to `cmd /k screenreader-speech-capture-bridge`. Task
  Scheduler works too ([Run in the user session](#run-in-the-user-session-not-as-a-service)).

  Leave `http.host` at its default then, and limit access with the [firewall rule](#firewall): a
  specific address may not exist yet at sign-in, and the bridge would
  [listen on `127.0.0.1` only](configuration.md#a-saved-host-that-cant-be-bound).
- **Start the screen reader at sign-in:** the last step for [NVDA](#nvda) and [JAWS](#jaws).

#### Check the preparation

1. With autostart: restart the VM and don't touch it. By hand: restart, log in, and start the
   bridge and the screen reader.
2. From the test machine, wait for the bridge
   (`npx -y @screenreader-speech-capture/client@<version> status --wait-ready --url http://<vm-ip>:5151`),
   then run the `status` and `press Insert+T --capture` commands of
   [Checking the setup](#checking-the-setup).
3. Leave the VM alone for longer than its old sleep and lock times, and run the `press` command
   again.

### Remote Desktop

A hypervisor's console (virt-manager, VirtualBox, VMware, Parallels, UTM) or VNC shows the VM's own
screen: connecting and disconnecting changes nothing. Hyper-V's *Virtual Machine Connection* does
so only with **Enhanced session** turned off (View menu); with it on, it is a Remote Desktop
connection.

Remote Desktop (**Remote Desktop Connection** on Windows, **Windows App** on a Mac, and other RDP
clients) takes the session to the client. These rules come from how Windows behaves with other UI
automation; the project has not tested them:

- **Sign in as the user whose session runs the bridge and the screen reader.**
- **While tests run, keep the window open and not minimized.** Windows stops drawing the desktop of
  a minimized session, so focus and native input fail. With Windows' Remote Desktop Connection you
  can prevent that with a setting on the machine you connect **from** (then reconnect):

  ```powershell
  reg add "HKCU\Software\Microsoft\Terminal Server Client" /v RemoteDesktop_SuppressWhenMinimized /t REG_DWORD /d 2 /f
  ```

- **Before you leave, hand the session back to the VM's console** instead of closing the window.
  In an **administrator** PowerShell inside the session:

  ```powershell
  tscon $env:SESSIONNAME /dest:console
  ```

  This ends your connection and leaves the desktop unlocked, also for anyone who can see the VM's
  console.
- **Keep the scaling at 100 %** for native clicks. A Remote Desktop session takes it from the
  client: in Windows App on a Mac, turn off *Optimize for Retina displays*. Check **Settings** →
  **System** → **Display** inside the session.
- Afterwards, [check the setup](#checking-the-setup) from the test machine.
- A licensed JAWS may need its license to cover remote sessions.

For unattended runs, log on automatically at the console and leave Remote Desktop out.

### Screen reader licensing

- **NVDA** is free and has no time limit.
- **JAWS** without a license runs in **40-minute demo mode** and then needs a Windows restart.
  For CI, either license JAWS for the VM or restart / reset the VM snapshot before each run.

### Firewall

**This step is required.** Without it, the bridge works on the VM itself (`localhost`), but other
machines can't reach it, and you get no error message: their requests just time out.

Don't wait for Windows to ask. The "Allow access" prompt often doesn't appear:

- **Windows Server** doesn't show it by default,
- it can be turned off (`Get-NetFirewallProfile | Select-Object Name, NotifyOnListen`),
- it appears only once per program path, so a new Node or `npx` path is blocked without a prompt.

In an **administrator** PowerShell, open the HTTP port, the only one reached remotely: the
Playwright server is reached through it, and it and the speech TCP port stay on
loopback. `-Profile Any` includes the *Public* profile, which Windows usually uses for a
hypervisor's virtual network:

```powershell
New-NetFirewallRule -DisplayName "screenreader-speech-capture" `
  -Direction Inbound -Protocol TCP -LocalPort 5151 -Action Allow -Profile Any `
  -RemoteAddress <test-machine-ip>
```

The port has [no authentication](security.md): replace `<test-machine-ip>` with the test machine's
address as Windows sees it ([per hypervisor](#networks-per-hypervisor)) or its subnet (such as
`192.168.122.0/24`), and don't leave `-RemoteAddress` out.

If someone answered the prompt with *Cancel*, Windows created **Block** rules for `node.exe`.
Block wins over Allow, so remove them:

```powershell
Get-NetFirewallRule -Direction Inbound -Action Block |
  Where-Object DisplayName -like '*node*' | Remove-NetFirewallRule
```

**Check it from the machine that runs the tests**, not from the VM. Use one of the URLs from the
bridge's `HTTP API` row in the `ready` summary:

```bash
curl http://<vm-ip>:5151/api/v1/status
```

| Result | Meaning |
|---|---|
| JSON | Works. Store the URL with `config set url` ([Bridge URL](client.md#bridge-url)). |
| Times out | The firewall drops the request: the rule is missing, or a Block rule wins. |
| Connection refused | Nothing listens there: the bridge isn't running, or it listens on `127.0.0.1` only (`--http-host`, or [a saved host that can't be bound](configuration.md#a-saved-host-that-cant-be-bound)). |

With libvirt / KVM, the VM's address is something like `192.168.122.177`. `192.168.122.1` is the
**host's** address on that network (the VM's gateway), not the VM's. Run `ipconfig` on the VM or
`virsh net-dhcp-leases default` on the host to find the VM's address.

## Migrating from older versions

Up to version 0.11.3 the package was called `screenreader-speech-capture`, which gets no more
releases. Stop that bridge and remove it before installing the new package:

```powershell
npm rm -g screenreader-speech-capture
```

The command is now `screenreader-speech-capture-bridge`; up to version 0.0.1 of the new package it
was `screenreader-speech-capture`. Change it in a scheduled task or startup shortcut
([Run in the user session](#run-in-the-user-session-not-as-a-service)). The options and the config file stay the same.
