# Comparison with other tools

When another tool is enough or fits better, and when this project does:

- [Speech Viewer and Speech History](#speech-viewer-and-speech-history): what NVDA and JAWS show by themselves
- [Assistive-Webdriver](#assistive-webdriver): the project this one got its voice and the idea from
- [Guidepup](#guidepup): another project that tests with real screen readers

## Speech Viewer and Speech History

NVDA can already show its speech as text: **Speech Viewer** (NVDA menu, **Tools**, **Speech Viewer**) is
a window that follows what NVDA says. To read along without the sound, choose the synthesizer
"No speech". JAWS has **Speech History** (`Insert+Space`, then `H`), a list of its recent messages.

**They are enough if you** test by hand, on the machine of the screen reader, and want to read or copy
what was just said. They need no setup.

**Use this project if you:**

- want to check the speech in a test, or give it to an AI agent
- want to read it on another machine
- want to keep the speech of each test apart, with timestamps

### How Speech Viewer differs

**As of January 2027**, from the
[user guide](https://download.nvaccess.org/documentation/userGuide.html#SpeechViewer) and the source of
NVDA 2026.3.3, not from running both side by side:

| | This project | Speech Viewer |
|---|---|---|
| **Symbols** | As NVDA words them for the voice: "plus" | As they are in the text: "+". NVDA replaces them only later, so the window doesn't show which symbols are spoken |
| **Single characters**, such as when NVDA spells a word | Lost with NVDA ([What can be lost or differ](limitations.md#what-can-be-lost-or-differ)) | Shown |
| **Reading back** | The log goes on while you read | While the mouse is over the window or the focus is in it, new speech isn't added, also not afterwards |
| **Sound** | NVDA is silent, because the socket voice makes no sound | NVDA speaks, unless you choose "No speech" |

## Assistive-Webdriver

[Assistive-Webdriver](https://github.com/AmadeusITGroup/Assistive-Webdriver) by Amadeus IT Group runs
end-to-end tests with a real screen reader in a virtual machine. This project uses its voice,
[`text-to-socket-engine`](https://github.com/AmadeusITGroup/Assistive-Webdriver/tree/master/components/text-to-socket-engine),
and got the idea there ([Credits](../../README.md#credits)). Everything around the voice is a separate
implementation.

The same repository has two tools: Assistive-Webdriver, a WebDriver server, and **Assistive-Playwright**
for Playwright, which its README recommends. The table compares Assistive-Playwright.

**As of January 2027**, from its documentation and source, not from running both side by side. The last
commit on its main branch is from December 2022, and the last npm release (0.2.2) from June 2022.

**Assistive-Webdriver fits better if you:**

- test with WebDriver, for example Selenium
- want each test run to clone, start and remove its virtual machine by itself
- want to run tests in parallel: each Playwright worker gets its own clone

**This project fits better if you:**

- use a current Playwright version
- have a Windows machine that isn't a VirtualBox or QEMU VM
- want to check that something was **not** said, or wait until the speech pauses
- want to try a page by hand and read the speech live, or have an AI agent audit it

### How Assistive-Playwright differs

| | This project | Assistive-Playwright |
|---|---|---|
| **Screen readers** | NVDA and JAWS | NVDA and JAWS |
| **Machine** | Any Windows machine you set up and start ([VM setup](vm-setup.md)) | A VirtualBox or QEMU VM. You prepare it once, with a snapshot, and each worker runs on a clone |
| **Playwright** | The version you configure ([Version](playwright-server.md#version)) | 1.20 in the npm release, 1.28 in the source |
| **Keys and clicks** | Sent by the bridge inside Windows ([Native input](native-input.md)) | Sent by VirtualBox or QEMU, from outside Windows |
| **Checking speech** | Waiting for a phrase, or recording a step until the speech pauses and checking what was and wasn't said | Waiting for a phrase. The messages are in an array for checks of your own |
| **Besides tests** | [Web UI](web-ui.md), [HTTP API](http-api.md), [CLI](client-cli.md), [agent skills](agents.md) | The VM control can be used by itself (`vm-providers`) |

Both get the text from the same voice, so
[what can be lost or differ](limitations.md#what-can-be-lost-or-differ) in the voice applies to both.

## Guidepup

[Guidepup](https://github.com/guidepup/guidepup) is another open source project that tests with real
screen readers from JavaScript.

**As of January 2027**, from Guidepup's documentation, source (0.41.1) and issues, not from running both
side by side. Guidepup changes quickly, so check its documentation before you decide.

### Which one fits

**Guidepup fits better if you:**

- test with VoiceOver on macOS or Orca on Linux
- want NVDA tests on the CI provider's own machines: Guidepup runs its NVDA tests on GitHub's Windows
  runners
- can run the tests on the machine of the screen reader, and want it installed and started for you
- want fast unit tests with a simulated screen reader
  ([Virtual Screen Reader](https://github.com/guidepup/virtual-screen-reader))

**This project fits better if you:**

- test with JAWS
- run tests or agents on another machine, of any OS, against a Windows VM
- check announcements that come late or by themselves, such as a status message after a slow request
- want to try a page by hand and read the speech live, or have an AI agent audit it

You can use both, for example Guidepup for VoiceOver and this project for JAWS. Don't run both on one
Windows machine at the same time: Guidepup quits the running NVDA and starts its own.

### Differences

| | This project | Guidepup |
|---|---|---|
| **Screen readers** | NVDA and JAWS | NVDA, VoiceOver and Orca. JAWS is an [open request](https://github.com/guidepup/guidepup/issues/125) |
| **Where tests run** | Any OS that reaches the VM | The screen reader's machine. Remote control is an [open request](https://github.com/guidepup/guidepup/issues/76) |
| **Setup** | A Windows VM with the socket voice and the bridge ([VM setup](vm-setup.md)) | Two commands of `@guidepup/setup`; on macOS some manual steps can be needed |
| **Screen reader** | The one you installed, with your settings. You start it, and it keeps running between tests | For NVDA, a fixed version with its own settings. The Playwright fixture starts it anew for each test |
| **What is recorded** | Everything that arrives, all the time, with timestamps ([Speech capture](speech-capture.md)) | The speech during a call and a short time after it. [Other speech is discarded](https://github.com/guidepup/guidepup/issues/183) |
| **How much of a step** | `record` waits until the speech pauses | By default the first phrase. With `capture: true` until nothing was said for 1 s (NVDA) |
| **Where NVDA's speech is taken** | At the voice | Before NVDA queues it for the voice ([below](#where-nvdas-speech-is-taken)) |
| **Moving through a page** | Keys, with the [commands of both screen readers](client.md#screen-reader-keys) by name, and [walks](client.md#walking-with-a-key) | One API for all screen readers, such as `nextHeading()` and `navigateNextHeadingUntil()` |
| **Besides tests** | [Web UI](web-ui.md), [HTTP API](http-api.md), [CLI](client-cli.md), [agent skills](agents.md) | Virtual Screen Reader, Jest matchers, a Docker image |
| **Network** | The bridge's port is open to the network, without authentication ([Security](security.md)) | NVDA's speech and keys stay on the machine |

### Where NVDA's speech is taken

Both get the text after NVDA has worded it, so a phrase that reaches both has the same words with the
same NVDA version and settings. They take it at different places (read in the source of NVDA 2026.3.3):

- **Guidepup** uses NVDA's Remote Access, which sends each phrase before NVDA queues it. NVDA can still
  drop a phrase after that, such as an outdated focus announcement, so the log can hold one that no voice
  was given. Single characters, such as the echo of typed ones, are included.
- **This project** gets what NVDA hands to its voice, after the queue. The socket voice then loses some
  of it: NVDA's single characters and characters outside the VM's ANSI code page
  ([What can be lost or differ](limitations.md#what-can-be-lost-or-differ)).

Neither shows what a user heard: speech that was cut off can be in both logs in full.
