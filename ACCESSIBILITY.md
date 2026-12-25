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

The command line interfaces and the documentation have no target level of their own yet. The CLIs print
plain text, and the commands of the test client also JSON (`--json`). The documentation is Markdown, read
on GitHub.

## Current status

As of December 2026, the web UI **does not fully meet** WCAG 2.2 AA. What we know:

- On the machine the bridge runs on, the phrases captured by the speech test on **Setup** are hidden from
  screen readers, and that page has no way to show them. This does not meet 1.3.1 Info and Relationships (A)
  ([#1054](https://github.com/TimoSto/screenreader-speech-capture/issues/1054)).
- On that machine, the live speech log on **Monitor** is hidden from screen readers too, until you choose
  **Pause log**. Whether that meets 1.3.1 is debatable: a paused log can be read in full, but not followed
  live. We don't claim that it does. The [known limitations](#known-limitations) say why it is hidden.
- With JAWS, the new focus or a button's new name can be missed after a confirm dialog closes
  ([#1022](https://github.com/TimoSto/screenreader-speech-capture/issues/1022)).

There may be barriers we don't know of. The documentation and the CLIs have not been checked
systematically.

## What we do

- The web UI is built to be used with a keyboard and a screen reader
  ([details](docs/usage/web-ui.md#accessibility-of-the-ui-itself)).
- Its component tests check for violations with [axe-core](https://github.com/dequelabs/axe-core) in
  every color theme.
- The web UI is built to work at 400% browser zoom. [Automated tests](e2e/ui/stubbed/small-window.spec.ts)
  check it in Chromium with windows as small as that zoom makes them.
- The web UI supports Windows contrast themes (high contrast mode). We checked it by hand in Chrome with one
  of the built-in themes, in December 2026, and know of no remaining problems.
  [Automated tests](e2e/ui/stubbed/forced-colors.spec.ts) emulate a light and a dark contrast theme.
- [Screen reader tests](e2e/README.md) operate the web UI with NVDA or JAWS and check what is announced. They
  need a Windows VM, so they don't run in CI.

## Browsers and assistive technology

- The web UI needs a current browser with JavaScript.
- Its automated tests run in Chromium.
- The screen reader tests use Chrome on Windows. They were written with NVDA; running them with JAWS
  is [in progress](https://github.com/TimoSto/screenreader-speech-capture/issues/752).
- Versions used for them in December 2026: Chrome 159 (`159.0.8154.109`), NVDA 2026.3.3
  (`2026.3.3.58941`) and JAWS 2027 (`2027.2610.428`).
- Firefox, Safari and other screen readers, and other assistive technology are not tested.

## Known limitations

- **On the machine the bridge runs on, a screen reader can read the live speech log only while it is paused.**
  While the socket voice is selected, everything the screen reader reads in the log is captured and
  appears as new entries, so reading it would never end. So when you open the web UI on that machine, the live
  log on **Monitor** is hidden from screen readers, including their braille output. A warning above the log
  says so.

  **Instead:** choose **Pause log** above the log. A paused log gets no new entries, so you can read
  it; the button is then **Resume log**, to go on. The log of an ended session can always be read. With the socket voice
  selected, what you read is still recorded, in the current session or outside sessions, and you
  hear nothing: [get an audible voice back](docs/usage/vm-setup.md#getting-an-audible-voice-back) first,
  or use braille. Or open the web UI from another computer (`http://<bridge-address>:5151/ui/`), where the
  live log can be read too. Going through a proxy or tunnel that connects from the bridge's machine
  doesn't help: the UI treats that as the same machine.

  The live log can still be reached with Tab and scrolled by keyboard. It is marked as an
  application, so NVDA switches to focus mode there and passes the arrow keys on.
  The screen reader's text recognition (OCR) still reads the rows on the screen.
  [How this works](docs/usage/web-ui.md#accessibility-of-the-ui-itself).
- **On that machine, a screen reader can't read the phrases the speech test on Setup captured.** It only says
  whether speech arrived, and the page doesn't say that the phrases are hidden
  ([#1054](https://github.com/TimoSto/screenreader-speech-capture/issues/1054)).

  **Instead:** the phrases are in the speech log too. Open **Monitor**, choose the running session, or the
  records outside sessions if none is running, and then **Pause log**. Or open the web UI from another
  computer.
- **Some numbers in the list of sessions are not read out:** a session's duration and number of entries,
  and the number of records outside sessions while no session is running. They change all the time, and a
  screen reader would read the focused row again each time ([details](docs/usage/web-ui.md#context-pane)).
- **In a small window or with high zoom, some text is not shown:** the log's `seq` numbers, and the text of the
  status chips in the header, which are then only a colored dot with a tooltip. A screen reader still reads both,
  and the **Setup** page shows the status as text.
- The socket voice produces no audio, so the screen reader goes silent while it is selected. If you
  rely on speech, [create a separate profile first](docs/usage/vm-setup.md#before-you-select-the-socket-voice), and
  know how to [get an audible voice back](docs/usage/vm-setup.md#getting-an-audible-voice-back).

## Reporting a barrier

There are two ways to report a barrier:

- **On GitHub:** [open an issue](https://github.com/TimoSto/screenreader-speech-capture/issues/new) and add
  the `accessibility` label if you can. Issues are public.
- **By email, without a GitHub account:** write to
  [screenreader.speechcapture@gmail.com](mailto:screenreader.speechcapture@gmail.com).

Describe what you tried to do, what got in the way, and which browser, operating system and assistive
technology you use. You don't need to know which guideline is affected.

We aim to answer within two weeks. A fix can take longer; the answer says what we plan to do.

## Contributing

Changes to the user interface must keep it accessible: use it with a keyboard, and add or update the
tests. See [CONTRIBUTING.md](CONTRIBUTING.md).

---

Last updated: December 2026
