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

We aim for the same level for the documentation: the text, images and diagrams we write. It is
Markdown, read on GitHub, and the page around it is GitHub's.

For the command line interfaces (CLIs) we don't name a WCAG level, because many of its criteria are written
for web pages ([why](docs/implementation/decisions.md#the-docs-aim-for-wcag-the-clis-for-rules-of-their-own)).
We aim for this instead:

- The output is plain text that makes sense when it is read line by line.
- Nothing is said by color alone, and `NO_COLOR` turns colors off.
- Nothing is animated, and no line is overwritten after it was printed: no spinners or progress bars.
- Everything can be done with the keyboard, and every question the CLI asks is text.

## Current status

As of December 2026, the web UI **does not fully meet** WCAG 2.2 AA. What we know:

- On the machine the bridge runs on, the live speech log on **Monitor** is hidden from screen readers until you choose
  **Pause log**. Whether that meets 1.3.1 is debatable: a paused log can be read in full, but not followed
  live. We don't claim that it does. The [known limitations](#known-limitations) say why it is hidden.
- On that machine, the progress of the speech test on **Setup** is shown but not announced. This does not meet
  4.1.3 Status Messages (AA)
  ([#1058](https://github.com/TimoSto/screenreader-speech-capture/issues/1058)).
- In the list of sessions on **Monitor**, a row's accessible name starts with its visible title, but words the
  details below it differently ("Session 6" for "#6") or leaves some out. Automated checkers report this
  under 2.5.3 Label in Name (A). We consider the title to be the label, so we think the criterion is met, but
  a stricter reading is possible ([why](docs/implementation/decisions.md#the-ui-builds-its-own-lists-instead-of-using-md-list)).
- The captured speech on **Monitor** and **Setup** is not marked with its language. The page is in English, so a
  screen reader may read German speech, for example, with English pronunciation. This probably does not meet
  3.1.2 Language of Parts (AA). The [known limitations](#known-limitations) say why.
- In the list of sessions on **Monitor**, the dot of a running session pulses for as long as the session runs.
  It stays still if your operating system is set to reduce motion, and collapsing the list hides it. We think
  this meets 2.2.2 Pause, Stop, Hide (A), but a stricter reading is possible, because the page doesn't say so.

There may be barriers we don't know of. The documentation is only checked for what a test can find
([below](#what-we-do)). The CLIs have not been checked systematically with a screen reader
([#1085](https://github.com/TimoSto/screenreader-speech-capture/issues/1085)).

## What we do

- The web UI is built to be used with a keyboard and a screen reader
  ([details](docs/usage/web-ui.md#accessibility-of-the-ui-itself)).
- Its component tests check for violations with [axe-core](https://github.com/dequelabs/axe-core) in
  every color theme. One rule is off, `label-content-name-mismatch`: it also reports icon text and the rows
  of the sessions list ([why](docs/implementation/decisions.md#the-ui-builds-its-own-lists-instead-of-using-md-list)).
- The web UI is built to work at 400% browser zoom. [Automated tests](e2e/ui/stubbed/small-window.spec.ts)
  check it in Chromium with windows as small as that zoom makes them.
- The web UI supports Windows contrast themes (high contrast mode). We checked it by hand in Chrome with one
  of the built-in themes, in December 2026, and know of no remaining problems.
  [Automated tests](e2e/ui/stubbed/forced-colors.spec.ts) emulate a light and a dark contrast theme.
- [Screen reader tests](e2e/README.md) operate the web UI with NVDA or JAWS and check what is announced. They
  need a Windows VM, so they don't run in CI.
- [An automated test](tools/docs-accessibility/src/docs.test.ts) checks that the documentation skips no heading
  level, and that every image has an alt text and every diagram a title and a description. Whether
  these texts are helpful is checked in review.
- The bridge's log names each level in words, and unit tests check that `NO_COLOR` turns its colors off. The
  test client prints no colors, and its commands also have JSON output (`--json`).

## Browsers and assistive technology

- The web UI needs a current browser with JavaScript.
- Its automated tests run in Chromium.
- The screen reader tests use Chrome on Windows. They are written for NVDA. Many were also run with JAWS,
  not all of them passing: the two word their speech, move and wait differently, so one test rarely passes with both
  ([why](docs/usage/nvda-and-jaws.md#why-one-test-rarely-passes-with-both)).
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
- **On that machine, the progress of the speech test on Setup is not announced.** "Listening…" and "Connection
  lost, reconnecting…" are only shown, because the screen reader's speech about them would pass the test. The
  result is announced, and what arrived can be read
  ([#1058](https://github.com/TimoSto/screenreader-speech-capture/issues/1058)).
- **Some numbers in the list of sessions are not read out:** a session's duration and number of entries,
  and the number of records outside sessions while no session is running. They change all the time, and a
  screen reader would read the focused row again each time ([details](docs/usage/web-ui.md#context-pane)).
- **In a small window or with high zoom, some text is not shown:** the log's `seq` numbers, and the text of the
  status chips in the header, which are then only an icon, with the text as its tooltip. The icons differ in
  shape, not only in color, but one icon stands for both `crashed` and `failed`. A screen reader still reads both
  texts, and the **Setup** page shows the status as text.
- **Captured speech may be read with the wrong pronunciation.** The bridge receives only text, without its
  language, and one phrase can mix the language of the page under test with that of the screen reader. A
  guessed language could make correct speech sound wrong, so the web UI sets none.
- The socket voice produces no audio, so the screen reader's speech goes silent while it is selected. If you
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
tests. Changes to the documentation and the CLIs must keep to [what we aim for](#what-we-aim-for). See
[CONTRIBUTING.md](CONTRIBUTING.md#guidelines).

---

Last updated: December 2026
