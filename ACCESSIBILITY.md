# Accessibility statement

Accessibility is a priority of this project. The whole purpose of these tools is accessibility: they
help to build and test interfaces that work with a screen reader. The tools themselves must be usable
by people with disabilities too, and a barrier in them is a bug.

## Scope

This applies to everything the project offers to people: the web UI, the command line interfaces,
the documentation and the setup on the Windows VM.

## What we aim for

We aim for the web UI to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. This is a goal,
not a claim of conformance: there has been no independent audit.

Last reviewed: 21 December 2026.

## What we do

- The web UI is built to be used with a keyboard and a screen reader
  ([details](docs/usage/web-ui.md#accessibility-of-the-ui-itself)).
- Its component tests check for violations with [axe-core](https://github.com/dequelabs/axe-core) in
  every color theme.
- [Screen reader tests](e2e/README.md) operate the web UI with NVDA and check what is announced. They
  need a Windows VM, so they don't run in CI.

## Browsers and assistive technology

- The web UI needs a current browser with JavaScript.
- Its automated tests run in Chromium.
- The screen reader tests use NVDA with Chrome on Windows.
- Firefox, Safari, JAWS and other screen readers, and other assistive technology are not tested.

## Known limitations

- **You can't read the speech log with a screen reader on the machine the bridge runs on.**
  Otherwise the screen reader would read each new entry aloud, the bridge would capture that, and it
  would appear as another entry, without end. So when you open the web UI on that machine, the log on
  **Monitor** and the captured phrases of the speech test on **Setup** are hidden from screen
  readers, including their braille output. A warning above the log says that it is hidden.

  The log itself can still be reached with Tab and scrolled by keyboard. With a screen reader
  running, switch it to focus mode first (NVDA: NVDA+Space), or it keeps the arrow keys for itself.
  The screen reader's text recognition (OCR) still reads the rows on the screen.

  **Instead:** open the web UI from another computer (`http://<bridge-address>:5151/ui/`). Going
  through a proxy or tunnel that connects from the bridge's machine doesn't help: the UI treats that
  as the same machine. If you have only one machine, there is currently no accessible way to read the
  log in the web UI. [How this works](docs/usage/web-ui.md#accessibility-of-the-ui-itself).
- The socket voice produces no audio, so the screen reader goes silent while it is selected. If you
  rely on speech, [create a separate profile first](docs/usage/vm-setup.md#before-you-select-the-socket-voice).

## Reporting a barrier

[Open an issue](https://github.com/TimoSto/screenreader-speech-capture/issues/new) and add the
`accessibility` label if you can. Describe what you tried to do, what got in the way, and which
browser, operating system and assistive technology you use. You don't need to know which guideline
is affected.

## Contributing

Changes to the user interface must keep it accessible: use it with a keyboard, and add or update the
tests. See [CONTRIBUTING.md](CONTRIBUTING.md).
