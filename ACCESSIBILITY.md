# Accessibility

Accessibility is a priority of this project. The whole purpose of these tools is accessibility: they
help to build and test interfaces that work with a screen reader. The tools themselves must be usable
by people with disabilities too, and a barrier in them is a bug.

## Scope

This applies to everything the project offers to people: the web UI, the command line interfaces,
the documentation and the setup on the Windows VM.

## What we aim for

We aim for the web UI to meet [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. This is a goal,
not a claim of conformance: there has been no independent audit.

## What we do

- The web UI is built to be used with a keyboard and a screen reader
  ([details](docs/usage/web-ui.md#accessibility-of-the-ui-itself)).
- Its component tests check for violations with [axe-core](https://github.com/dequelabs/axe-core) in
  every color theme.
- [Screen reader tests](e2e/README.md) operate the web UI with NVDA and check what is announced. They
  need a Windows VM, so they don't run in CI.

## Known limitations

- The socket voice produces no audio, so the screen reader goes silent while it is selected. If you
  rely on speech, [create a separate profile first](docs/usage/vm-setup.md#before-you-select-the-socket-voice).
- The screen reader tests don't cover JAWS yet.

## Reporting a barrier

[Open an issue](https://github.com/TimoSto/screenreader-speech-capture/issues/new) and add the
`accessibility` label if you can. Describe what you tried to do, what got in the way, and which
browser, operating system and assistive technology you use. You don't need to know which guideline
is affected.

## Contributing

Changes to the user interface must keep it accessible: use it with a keyboard, and add or update the
tests. See [CONTRIBUTING.md](CONTRIBUTING.md).
