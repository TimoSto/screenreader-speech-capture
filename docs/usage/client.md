# Test client

How to write tests and scripts with `@screenreader-speech-capture/client`: setting up a test
project, the cursor, the Playwright fixture and CI. Every function and command in detail:

- [Library reference](client-api.md): functions and their options, times, cancelling, errors.
- [CLI reference](client-cli.md): commands, exit codes, `--json` output.

Flows: [HTTP](flows/http.md), [live feed and waits](flows/sse.md), [truncation](flows/truncation.md), [agents](flows/agents.md).

The package talks to the bridge's HTTP API and contains:

- a **TypeScript library** (`SpeechCaptureClient`) for Playwright or any other Node test runner.
  Its type declarations use Node's types, so your project needs `@types/node`.
- a **Playwright fixture** (the `@screenreader-speech-capture/client/playwright` subpath, see the
  [example tests](../../examples/playwright)).
- a **CLI** (`screenreader-speech-capture-client`) with the same functions, for AI agents and shell
  scripts.

The [agent skill](agents.md#agent-skill) that teaches an agent to test with the CLI is in the repo,
not in the npm package.

```bash
pnpm add -D @screenreader-speech-capture/client@<version>
```

Up to version 1.0.1 the package was called `screenreader-speech-capture-client`, which gets no more
releases. To move over, replace the dependency and the import paths. For a global install, run `npm
rm -g screenreader-speech-capture-client` first: npm refuses to overwrite the old package's command.
The command, its options and the stored settings are the same.

## Setting up a test project

For Playwright tests against a bridge on a VM ([VM setup](vm-setup.md#checklist) done):

1. Node ≥ 20 on the machine that runs the tests.
2. Install the client, pinned (`npm view @screenreader-speech-capture/client version` prints the
   newest): `pnpm add -D @screenreader-speech-capture/client@<version> @types/node`.
3. Point the client at the bridge: `npx @screenreader-speech-capture/client config set url http://<vm>:5151`,
   or `SR_SPEECH_URL` in CI ([Bridge URL](#bridge-url)). Then
   `npx @screenreader-speech-capture/client status --wait-ready --timeout 600000` checks it and waits
   for the bridge's first start, which installs Playwright and Chromium.
4. Install `@playwright/test` with the same major and minor version as the bridge's Playwright, the
   version on the `playwright` line of `status` (`playwright.version` with `--json`, set with
   `--playwright-version` on the bridge), 1.62.0 or later ([Version](playwright-mcp.md#version)):
   `pnpm add -D @playwright/test@<playwright-version>`. No browser install on the test machine:
   the browser runs on the VM.
5. `playwright.config.ts`: `workers: 1`, and `channel: 'chrome'` or `'msedge'` if those are installed on
   the VM ([Playwright fixture](#playwright-fixture)).
6. The browser runs on the VM, so `localhost` there is the VM. For an app on the test machine (a
   dev server), set `speechCaptureExposeNetwork: '<loopback>'` or use an address the VM reaches
   ([Reaching the app under test](playwright-mcp.md#reaching-the-app-under-test)).
7. Import `test` and `expect` from `@screenreader-speech-capture/client/playwright` instead of
   `@playwright/test`. The [example project](../../examples/playwright) has all of this.

For CI, see [Running in CI](#running-in-ci).

## Bridge URL

Set the bridge URL once per user, and the CLI, the library and the fixture all use it:

```bash
npx @screenreader-speech-capture/client config set url http://my-test-vm:5151
```

The library, the fixture and the CLI use the first of these that is set:

1. passed explicitly: `baseUrl` (library), `speechCaptureUrl` (fixture) or `--url` (CLI)
2. env `SR_SPEECH_URL` (handy in CI)
3. `url` in the client config file
4. `http://localhost:5151`

The client config file is separate from the [bridge's config file](configuration.md), so a bridge
and a client on the same machine never share settings:

| OS | Path |
|---|---|
| Windows | `%APPDATA%\screenreader-speech-capture\client.json` |
| Linux, macOS | `$XDG_CONFIG_HOME` (or `~/.config`), then `screenreader-speech-capture/client.json` |

Env `SR_SPEECH_CLIENT_CONFIG` points the client at a different file.

| Command | Description |
|---|---|
| `config set url <url>` | Store the URL. Only `http://` and `https://` are accepted, and a trailing slash is removed. It does not contact the bridge: use `status` for that. |
| `config get url` | Print the URL in use and where it comes from (`--url`, `SR_SPEECH_URL`, config file or default). With `--json`: `{ key, value, source }`. |
| `config unset url` | Remove the stored URL. |
| `config set output json` | Store the [output format](client-cli.md#output-format); `config get output` / `config unset output` as for the URL. |
| `config list` | All settings with their source. |
| `config path` | The path of the config file. |

An invalid URL, a broken config file or one that can't be written gives exit code `3`
(`ClientConfigError`) and an error that says what was wrong.

## The cursor

Speech often arrives **before** your code starts waiting for it: the screen reader reacts to
`focus()` within milliseconds. So waiting can't start "from now". Instead every client keeps a
**cursor**: the `seq` of the last entry it consumed. `seq` is the ID of one entry
([data model](http-api.md#data-model)), and the cursor is the client's read position. Every function
with a `since` option uses the cursor as its default `since`, so it looks at entries with
`seq > cursor` (the exceptions: `onSpeech` and `waitForSilence`, where no `since` means from now).
Diagrams: [Cursor flows](flows/cursor.md).

- A new client starts at `0`. `startSession(name)` starts a [session](speech-capture.md#sessions)
  and moves the cursor to the session's start (its `startSeq`), so everything after it belongs to
  the session. The
  fixture does this before each test. Earlier sessions stay in the buffer for the
  [web UI](web-ui.md#context-pane).
- `clear()` wipes the whole buffer and sets the cursor back to `0`. It is meant for manual use;
  tests and agents start a session instead.
- `waitForOutput` / `waitForSequence` search **from the cursor**, so speech that already arrived
  is found. On a match the cursor moves to the matched entry, so the next wait only sees
  what came after it.
- `record`, `recordKeys` and `recordClick` move the cursor to the end of what they recorded, also
  when nothing was said, so a later wait can't match it. After a `SpeechTimeoutError` the cursor
  stays.
- `mark()` and an explicit `since` option let you control the range yourself.
- `cursor()` returns the current value, `setCursor(seq)` sets it.
- **Concurrent calls** on one client (`Promise.all` of two waits, a wait during `record`) are
  safe: each call reads the cursor when it is called, a finished wait or recording only moves the
  cursor **forward**, and an explicit move (`setCursor`, `clear`, `startSession`) wins over calls
  that were already running. Pass `since` when a call must read a fixed range.
- The cursor survives a bridge restart: `seq` keeps rising across runs
  ([data model](http-api.md#data-model)), so after a restart the next read or wait starts at the
  new run's first entry. The speech of the old run is gone, and the client says so:
  `getSpeech` and `getText` throw `SpeechTruncatedError` until the cursor moves (a match,
  `startSession`, `setCursor`, `clear`).

### Asserting on what a step said

Searching from the cursor also means that speech **no call has consumed yet** can satisfy a wait:
after `pressKeys('h')` or a Playwright action, `waitForOutput(/heading/)` passes on a heading
announced earlier, for example while the page loaded. By default, record the step and assert on
what it returns:

```ts
const { entries } = await speech.record(() => page.keyboard.press('Tab')); // Playwright input
const heading = await sr.recordKeys('h'); // native input
```

Where the action and the assertion are apart (another process, several actions), set a `mark`
before and read from it:

```ts
const { seq } = await speech.mark('submit');
await page.getByRole('button', { name: 'Submit' }).click();
await speech.waitForOutput(/Thank you/, { since: seq });
```

A recording returns its speech and consumes it. To wait for it afterwards, pass `since`
(`startSeq` of `recordKeys` / `recordClick`).

### Which call to use

| You want to check | Use |
|---|---|
| What a Playwright action made the screen reader say (focus, `Tab`, a click) | `speech.record(() => action)`, then assert on its `entries` |
| What a screen reader command or another native key said (`h`, `Insert+T`) | `recordKeys(keys)` (CLI: `press <keys> --capture`) |
| An announcement that comes after the action's speech has paused (a live region after a save) | `mark()` before the action, then `waitForOutput(match, { since: seq })` |
| A step whose action and assertion are apart (several actions, another process) | `mark()` before, then `waitForOutput` / `getText` with `since` |
| That nothing more is said | `waitForSilence({ since: seq })` ([late speech](client-api.md#waiting-for-speech-that-comes-late)) |
| Everything a test said | The transcript the fixture attaches to the report, or `getText()` |

Avoid a bare `waitForOutput` right after an action: it may match speech from before the action
that nothing consumed. The [library reference](client-api.md#functions) has every option, and
[Writing robust tests](writing-tests.md) covers page loads, screen reader modes and assertions.

## Playwright fixture

```ts
// tests/form.spec.ts
import { test, expect } from '@screenreader-speech-capture/client/playwright';

test('submit button is announced', async ({ page, speech, recordKeys }) => {
  await page.goto('https://example.org/form');

  // Playwright input: focus changes are announced. Record each step and assert on its speech.
  const focused = await speech.record(() => page.getByRole('button', { name: 'Submit' }).focus());
  expect(focused.entries.map((e) => e.text)).toContain('Submit, button');

  const { entries } = await speech.record(() => page.keyboard.press('Tab'));
  expect(entries.map((e) => e.text)).toContain('Name, edit, blank');

  // Native input: a screen reader command (NVDA browse mode, next heading), and what it said
  const heading = await recordKeys('h');
  expect(heading.entries.map((e) => e.text).join(' ')).toMatch(/heading, level 2/);
});
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  workers: 1,
  use: {
    speechCaptureUrl: 'http://my-test-vm:5151', // optional, see Bridge URL
    channel: 'chrome',                          // or 'msedge': the browsers real users run
    speechCaptureExposeNetwork: '<loopback>',   // optional: the VM's browser reaches your localhost
  },
});
```

The fixture:

- sets Playwright's `connectOptions.wsEndpoint` to the bridge's Playwright server
  (`ws://<bridge>/playwright`, [Remote Playwright & MCP](playwright-mcp.md)) and forces
  `headless: false`, so `page` opens visibly in the VM's desktop session where the screen reader runs.
  It adds `exposeNetwork` from `speechCaptureExposeNetwork`, so the browser can reach hosts of the
  test machine ([Reaching the app under test](playwright-mcp.md#reaching-the-app-under-test)),
- checks before it connects that this Playwright matches the bridge's, and fails with
  `PlaywrightVersionError` if not ([Version](playwright-mcp.md#version)),
- gives the browser window OS-level focus before each test, so native keys reach the page: the
  bridge [brings it to the front](native-input.md#bringing-the-browser-to-the-front) (it started the
  browser), then `page.bringToFront()` moves the keyboard focus from the browser's toolbar into the
  page. Where it can't, the fixture reads where the page content starts, clicks its top-left
  corner with a [native click](native-input.md), and reloads the page, so the click leaves no trace
  in it (turn off with `speechCaptureFocus: false`, needed where the bridge has no native input).
  Pages the test opens later need `setFocus()` again,
- then waits until what the focusing said has paused (as `record`: first speech within 2 s, then
  500 ms of quiet) and moves the cursor past it, so the test's waits and reads don't see it. It
  stays in the transcript. If speech doesn't pause within 10 s, the test runs anyway, with a
  warning. The `setFocus()` fixture doesn't do this: wrap it in `speech.record` to consume or
  check its speech,
- provides the [native input](native-input.md) as fixtures: `click(point, options?)` (screen
  coordinates in physical pixels), `pressKeys(keys, options?)`, `recordKeys(keys, options?)` and
  `recordClick(point, options?)` (the input plus the speech it causes, recorded on the bridge, like
  [`recordKeys` / `recordClick`](client-api.md#functions) of the library) and `setFocus()` (the same, for the test's `page`),
- sends the keys of `pressKeys` and `recordKeys` only while a browser of the bridge's Playwright
  server is in front (`expectedTarget: 'playwright'`,
  [Requiring a target window](native-input.md#requiring-a-target-window)), where the bridge can
  check that (API 1.32, Windows); elsewhere they are sent unchecked. A test that types into another
  window, such as the screen reader's elements list, passes `expectedTarget: 'any'` to that call, or
  turns it off with `speechCaptureGuard: false`, as one that runs its own browser must. The
  `speech` object's own methods require nothing,
- starts a [session](speech-capture.md#sessions) per test before it runs (`startSession`, named
  after the test's title path, with one [`run` label](#run-label) per Playwright run) and ends it
  after the test.
  It doesn't clear the buffer, so earlier tests stay visible in the [web UI](web-ui.md#context-pane),
- attaches the speech transcript of the test (its session) to the Playwright report (always, or only on failure,
  set with `speechCaptureAttach: 'always' | 'on-failure' | 'off'`, default `'always'`). A transcript
  cut off by the bridge's full buffer starts with `[incomplete: …]` and holds what is left,
- never fails a test over the transcript or the cleanup: only a session that can't be **started**
  fails it. If the transcript can't be read, the attachment says why; that, and a session that can't
  be ended or an attachment the report refuses, is a warning in the test output,
- reports trouble with the screen reader's one session in the test (an annotation and a warning):
  `speech-session-replaced` when the test's session replaced another client's, and
  `speech-session-lost` when its session was no longer current at the end (replaced, ended, or the
  bridge restarted). It ends only its own session, or one the test started through the same client,
  so another client's keeps running. With `workers` above 1 each worker warns once.

> Tests that use the screen reader must run **serially** (`workers: 1`). There is only one screen
> reader, and only one window can be in the foreground.

> Use **Chrome / Edge** (`channel`) or Playwright's Chromium. For Firefox and WebKit, see
> [Limitations](limitations.md#browsers).

### Run label

Every session of the fixture carries a `run` label, which groups the sessions of one run. It is
`playwright pid <process id of the runner>`, so each `playwright test` gets its own. Set
`SR_SPEECH_RUN` to choose it, for example the CI job's number, or the same value for several shards
or jobs that belong to one run. It is trimmed, an empty value counts as unset, and one over 1000
characters fails the test with a `ClientConfigError`.

### Running in CI

A CI job that runs screen reader tests against a VM, in this order:

1. Make sure the VM is fresh where it needs to be: an unlicensed JAWS stops talking after about 40
   minutes, so reset the snapshot or restart Windows before the run
   ([Screen reader licensing](vm-setup.md#screen-reader-licensing)). The bridge runs in the
   logged-in, unlocked user session ([Running on the VM](vm-setup.md#running-on-the-vm)).
2. Set `SR_SPEECH_URL=http://<vm>:5151` in the job's environment ([Bridge URL](#bridge-url)).
3. Wait for the bridge: `npx @screenreader-speech-capture/client status --wait-ready` (exit `1`: not
   ready in time, `2`: not reachable). `ready` only means [startup finished](operations.md#startup):
   its output shows whether the child services run (`playwright`, `mcp`) and whether native input
   works (`input`). An empty `tcp.connections` is normal until the screen reader has
   [spoken](speech-capture.md#wire-format).
4. Run Playwright with `workers: 1` and a Playwright version that matches the bridge's
   ([Version](playwright-mcp.md#version)). The fixture starts a session per test with one `run`
   label for the whole run ([Run label](#run-label)).
5. Keep the Playwright report as a job artifact: every test has its speech transcript attached
   (`speechCaptureAttach`).

As a GitHub Actions job. The runner must reach the VM's port 5151, so it is usually a self-hosted
runner in the VM's network; resetting the VM depends on your hypervisor and is left out:

```yaml
jobs:
  screenreader:
    runs-on: [self-hosted]
    env:
      SR_SPEECH_URL: ${{ vars.SR_SPEECH_URL }} # http://<vm-ip>:5151
      SR_SPEECH_RUN: ci-${{ github.run_id }}-${{ github.run_attempt }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm ci
      - run: npx @screenreader-speech-capture/client status --wait-ready --timeout 600000
      - run: npx playwright test
      - uses: actions/upload-artifact@v7
        if: ${{ !cancelled() }}
        with:
          name: playwright-report
          path: playwright-report/
```

The report folder needs the HTML reporter in `playwright.config.ts`
(`reporter: [['html', { open: 'never' }]]`); it shows each test's `speech-transcript` attachment.

## CLI for agents

The package `@screenreader-speech-capture/client` installs the CLI command `screenreader-speech-capture-client`.

### Running the CLI

| Where | Install | Call |
|---|---|---|
| An agent's machine (recommended for agents) | `npm i -g @screenreader-speech-capture/client@<version>`, once | `screenreader-speech-capture-client …` |
| A project that has the client already (tests) | `pnpm add -D @screenreader-speech-capture/client@<version>` | `npx @screenreader-speech-capture/client …` (runs the project's copy) |
| One-off, nothing installed | none | `npx -y @screenreader-speech-capture/client@<version> …` |

Always pin an exact version. An unpinned `npx` looks the package up on every call and runs whatever
is newest: while the package is at `0.x`, a minor release may change the CLI (`@0` doesn't prevent
that), and a new major API version fails with `IncompatibleBridgeError` against an older bridge
([Versioning](http-api.md#versioning)). Update a global install by installing again. Its API major
version must be the bridge's: `--version` prints the client's version, `status` the bridge's API
version.
`-y` skips npx's install prompt, which would block an agent. The examples in these docs use the
`npx` form, which also finds a global install.

The commands, their exit codes and their `--json` output are in the [CLI reference](client-cli.md).
For the loop an agent runs with them, see [Agents](agents.md#agent-loop).
