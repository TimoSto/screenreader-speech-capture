# Comparison with Guidepup

[Guidepup](https://github.com/guidepup/guidepup) is another open source project that tests with real
screen readers from JavaScript. This page helps you choose between the two.

**As of January 2027**, from Guidepup's documentation, source (0.41.1) and issues, not from running both
side by side. Guidepup changes quickly, so check its documentation before you decide.

## Which one fits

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

## Differences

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

## Where NVDA's speech is taken

Both get the text after NVDA has worded it, so a phrase that reaches both has the same words with the
same NVDA version and settings. They take it at different places (read in the source of NVDA 2026.3.3):

- **Guidepup** uses NVDA's Remote Access, which sends each phrase before NVDA queues it. NVDA can still
  drop a phrase after that, such as an outdated focus announcement, so the log can hold one that no voice
  was given. Single characters, such as the echo of typed ones, are included.
- **This project** gets what NVDA hands to its voice, after the queue. The socket voice then loses some
  of it: NVDA's single characters and characters outside the VM's ANSI code page
  ([What can be lost or differ](limitations.md#what-can-be-lost-or-differ)).

Neither shows what a user heard: speech that was cut off can be in both logs in full.
