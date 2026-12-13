# Phrasing capture

Records how NVDA and JAWS phrase roles, states, landmarks, lists, tables and announcements, for the
skills' phrasing reference (issue #692). Not a test: it asserts nothing.

- `pages/en.html`, `pages/de.html`: the same elements, in English and German (`page.js` is shared).
- `phrasing.spec.ts`: reads each page in browse mode (arrow down), by `Tab`, by quick navigation, and
  changes states, live regions, a dialog and the modes. A fresh URL per part, so the screen reader
  doesn't resume.
- `results/<screen reader>-<lang>/`: one JSON file per part and a `README.md` with every press and
  what was said.

Set up as for the screen reader tests (`e2e/README.md#screen-reader-tests`), switch the VM to the
screen reader and language to record, then:

```bash
pnpm --filter @screenreader-speech-capture/client build
cd e2e
SR_SPEECH_SCREEN_READER=jaws npx playwright test -c playwright.phrasing.config.ts --project en
```

The project picks the page's language; the speech language is the screen reader's setting on the VM.
Leave the screen reader at its default verbosity.
