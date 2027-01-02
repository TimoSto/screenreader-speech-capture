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

The [agent skill](agents.md#agent-skills) that teaches an agent to test with the CLI is in the repo,
not in the npm package.

```bash
npm i -D @screenreader-speech-capture/client@<version>
```

Coming from `screenreader-speech-capture-client`? See
[Migrating from older versions](#migrating-from-older-versions).

## Setting up a test project

For Playwright tests against a bridge on a VM ([VM setup](vm-setup.md#checklist) done):

1. Node ≥ 24.13.1 on the machine that runs the tests.
2. Install the client, pinned: `npm i -D @screenreader-speech-capture/client@<version> @types/node`.
   `npm view @screenreader-speech-capture/client version` prints the newest version.
3. Point the client at the bridge: `npx @screenreader-speech-capture/client config set url http://<vm>:5151`.
   In CI, set `SR_SPEECH_URL` instead ([Bridge URL](#bridge-url)).
4. Wait until the bridge is ready: `npx @screenreader-speech-capture/client status --wait-ready --timeout 10m`.
   Its first start installs Playwright and Chromium, which takes a few minutes.
5. Install `@playwright/test` at the bridge's Playwright version: the `playwright` line of
   `status`. Major and minor must match; the patch may differ
   ([Version](playwright-server.md#version)): `npm i -D @playwright/test@<playwright-version>`.
   Don't install browsers on the test machine: the browser runs on the VM.
6. `playwright.config.ts`: `workers: 1`, and `channel: 'chrome'` or `'msedge'` if those are installed on
   the VM ([Playwright fixture](#playwright-fixture)).
7. `localhost` in the browser is the VM, not the test machine. For a dev server on the test
   machine, set `speechCaptureExposeNetwork: '<loopback>'`
   ([Reaching the app under test](playwright-server.md#reaching-the-app-under-test)).
8. Import `test` and `expect` from `@screenreader-speech-capture/client/playwright` instead of
   `@playwright/test`. The [example project](../../examples/playwright) has all of this. With tests
   and fixtures of your own, see [Adding it to an existing suite](#adding-it-to-an-existing-suite).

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

A user name or password in the URL is not supported: `http://user:password@my-test-vm:5151` is a
`ClientConfigError`.

The client config file is separate from the [bridge's config file](configuration.md), so a bridge
and a client on the same machine never share settings:

| OS | Path |
|---|---|
| Windows | `%APPDATA%\screenreader-speech-capture\client.json` |
| Linux, macOS | `$XDG_CONFIG_HOME` (or `~/.config` if empty or unset), then `screenreader-speech-capture/client.json` |

Env `SR_SPEECH_CLIENT_CONFIG` points the client at a different file. A setting the client doesn't
know is ignored with a warning on stderr, and `config set` keeps it. An invalid value only fails the
calls that use it: a wrong `url` doesn't matter with `--url`, and a wrong `output` never matters to
the library and the fixture.

| Command | Description |
|---|---|
| `config set url <url>` | Store the URL. Only `http://` and `https://` are accepted, and a trailing slash is removed. It does not contact the bridge: use `status` for that. |
| `config get url` | Print the URL in use and where it comes from (`--url`, `SR_SPEECH_URL`, config file or default). With `--json`: `{ key, value, source }`. |
| `config unset url` | Remove the stored URL. |
| `config set output json` | Store the [output format](client-cli.md#output-format); `config get output` / `config unset output` as for the URL. |
| `config list` | All settings with their source. If any value in use is invalid, it fails with an error that names each of them. |
| `config path` | The path of the config file. |

An invalid value in use, a broken config file or one that can't be written gives exit code `3`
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
- `getSpeech` and `getText` only read: they don't move the cursor, so calling them again gives the
  same speech (and more, if more arrived). To go on after what `getSpeech` answered:
  `const last = entries.at(-1); if (last) sr.setCursor(last.seq);`
- `mark()` and an explicit `since` option let you control the range yourself.
- `cursor()` returns the current value, `setCursor(seq)` sets it.
- **Concurrent calls** on one client (`Promise.all` of two waits, a wait during `record`) are
  safe: each call reads the cursor when it is called, a finished wait or recording only moves the
  cursor **forward** (back only from another run's numbers, below), and an explicit move (`setCursor`, `clear`, `startSession`) wins over calls
  that were already running. Pass `since` when a call must read a fixed range.
- The cursor survives a bridge restart: `seq` keeps rising across runs
  ([data model](http-api.md#data-model)), so after a restart the next read or wait starts at the
  new run's first entry. The speech of the old run is gone, and the client says so:
  `getSpeech` and `getText` throw `SpeechTruncatedError` until the cursor moves (a match,
  `startSession`, `setCursor`, `clear`).
- If the clock went back before the restart, the cursor is above every new `seq`. A wait or
  recording notices that and moves it back, also a wait that times out, so that speech matches only
  once.

### Asserting on what a step said

Searching from the cursor also means that speech **no call has consumed yet** can satisfy a wait:
after `pressKeys('h')` or a Playwright action, `waitForOutput(/heading/)` passes on a heading
announced earlier, for example while the page loaded. By default, record the step and assert on
what it returns:

```ts
const { entries } = await speech.record(() => page.keyboard.press('Tab')); // Playwright input
const heading = await sr.recordKeys('h'); // native input
```

In a Playwright test, assert on the recording with
[`expect(…).toSay(…)`](#asserting-what-was-said).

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
| What a Playwright action made the screen reader say (focus, `Tab`, a click) | `speech.record(() => action)`, then [`expect(recording).toSay(…)`](#asserting-what-was-said) |
| What the screen reader says of a page that loads | [`gotoAndListen(url)`, `recordNavigation(() => action)`](#recording-a-page-load) of the Playwright fixture |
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

test('form fields are announced', async ({
  page,
  screenReader: { speech, recordKeys, gotoAndListen },
}) => {
  // The screen reader reads the page after it has loaded: record that as a step of its own,
  // or that speech can satisfy the next assertion.
  await gotoAndListen('https://example.org/form');

  // Playwright input: focus changes are announced. Record each step and assert on the names the
  // page sets, not on the screen reader's exact wording.
  const name = await speech.record(() => page.getByRole('textbox', { name: 'Name' }).focus());
  expect(name).toSay({ words: 'Name' });

  const submit = await speech.record(() => page.keyboard.press('Tab'));
  expect(submit).toSay({ words: 'Submit' });

  // Native input: screen reader commands (browse mode), and what they said. From the top, `h`
  // only reaches headings, so hearing the name shows it is one, in any screen reader language.
  await recordKeys('Control+Home');
  const heading = await recordKeys('h');
  expect(heading).toSay({ words: 'Delivery address' });
});
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  workers: 1,
  timeout: 90_000, // reading a loaded page aloud can take longer than the default 30 s
  use: {
    speechCaptureUrl: 'http://my-test-vm:5151', // optional, see Bridge URL
    channel: 'chrome',                          // or 'msedge': the browsers real users run
    speechCaptureExposeNetwork: '<loopback>',   // optional: the VM's browser reaches your localhost
  },
});
```

> Tests that use the screen reader must run **serially** (`workers: 1`). There is only one screen
> reader, and only one window can be in the foreground.

> Use **Chrome / Edge** (`channel`) or Playwright's Chromium. For Firefox and WebKit, see
> [Limitations](limitations.md#browsers).

### What the fixture does for you

- **Connects** `page` to the bridge's Playwright server
  ([Remote Playwright](playwright-server.md)) with `headless: false`, so the browser opens
  visibly on the VM, where the screen reader runs. Before it connects, it checks that your
  Playwright matches the bridge's, and fails with `PlaywrightVersionError` if not.
- **Focuses the browser window** before each test, so native keys reach the page. Then it waits
  until what the focusing said has paused and moves the cursor past it, so your test starts clean.
- **Starts a [session](speech-capture.md#sessions) per test** and ends it afterwards.
- **Marks a failed test** in its session, so the [web UI](web-ui.md)'s speech log shows where it
  failed ([Sessions and the transcript](#sessions-and-the-transcript)).
- **Attaches the transcript** of the test's session to the Playwright report.

Everything a test does with the screen reader is in one fixture, `screenReader`:

| Member | What it is |
|---|---|
| `speech` | The [library](client-api.md#library) in the test's session: `record`, `waitForOutput`, `mark`, … |
| `keys` | The [screen reader's keys](#screen-reader-keys). |
| `pressKeys`, `click` | [Native input](#native-input). |
| `recordKeys`, `recordClick` | Native input plus the speech it causes. |
| `gotoAndListen`, `recordNavigation` | [Record a page load](#recording-a-page-load). |
| `walkKeys`, `walkTo` | [Walk with a key](#walking-with-a-key). |
| `expectWalk` | [Assert a walk](#asserting-a-walk). |
| `sayAtFocus` | [Ask for the focus](#asking-for-the-focus). |
| `setFocus` | [Focus the browser window](#focusing-the-browser). |

Its members work when destructured, in the test's parameters or in its body, and the examples below
use them that way:

```ts
test('the heading', async ({ page, screenReader: { speech, recordKeys } }) => { … });
```

`screenReader` doesn't depend on `page`: a test that never asks for `page` opens no browser page for
it. Ask for `page` where the keys go to the page under test
([why](../implementation/decisions.md#one-screenreader-fixture-that-does-not-depend-on-page)).

Because the fixture keeps that session, `speech` has no `startSession`, `endSession`, `clear` or
`deleteSession`. Use [markers](client-api.md#library) to divide a test's speech.

Its `expect` is Playwright's, with the speech matchers `toSay` and `toSayInOrder`
([Asserting what was said](#asserting-what-was-said)).

`recordKeys`, `recordClick`, `gotoAndListen`, `recordNavigation`, `setFocus` and the walks are [steps in the report](#steps-in-the-report).

Diagram: [A test with the fixture, step by step](flows/playwright-server.md#a-test-with-the-fixture-step-by-step).

### Fixture options

Set them in `use` of `playwright.config.ts`, or per file with `test.use({ … })`.

| Option | Default | What it does |
|---|---|---|
| `speechCaptureUrl` | Not set: the [Bridge URL](#bridge-url) order applies | The bridge's URL. |
| `speechCaptureExposeNetwork` | Not set | Playwright's `exposeNetwork`: hosts of the test machine the VM's browser may reach, such as `'<loopback>'` ([Reaching the app under test](playwright-server.md#reaching-the-app-under-test)). |
| `speechCaptureFocus` | `true` | Focus the browser window before each test that uses `page`. Set `false` where the bridge has no native input. With `false`, a test that doesn't use `page` opens no browser page. |
| `speechCaptureGuard` | `true` | Send the keys of `pressKeys` / `recordKeys` only while the bridge's browser is in front ([Keys and the target window](#keys-and-the-target-window)). |
| `speechCaptureRecordDefaults` | `{}`: the bridge's times | The times (`firstWithin`, `quietFor`, `timeout`, `settle`) of `recordKeys`, `recordClick` and the walks where a call gives none of its own, such as `{ firstWithin: 5000, quietFor: 1500 }` ([Default timings](#default-timings)). |
| `speechCaptureSteps` | `true` | Show `recordKeys`, `recordClick`, `gotoAndListen`, `recordNavigation`, the walks and `setFocus` as steps in the report, with what they said ([Steps in the report](#steps-in-the-report)). |
| `speechCaptureScreenReader` | `SR_SPEECH_SCREEN_READER`, then `'nvda'` | The screen reader on the VM: `'nvda'` or `'jaws'`. It decides the keys of `keys` ([Screen reader keys](#screen-reader-keys)) and the pause that ends a [page load](#recording-a-page-load). |
| `speechCaptureAttach` | `'always'` | When to attach the transcript: `'always'`, `'on-failure'` or `'off'`. |
| `speechCaptureMarkFailures` | `true` | Put a marker into the session of a test that failed ([Sessions and the transcript](#sessions-and-the-transcript)). |

`speechCaptureUrl` and `speechCaptureExposeNetwork` are worker options: they apply to the whole
run, not to single tests.

### Screen reader keys

`screenReader.keys` holds the keys that ask the screen reader for something, for the one that
`speechCaptureScreenReader` names. A command is a chord for `recordKeys`, `walkTo` and the rest, so a
test doesn't hard-code `d` (NVDA) where JAWS needs `r`:

```ts
test('the landmarks', async ({ page, screenReader: { recordKeys, walkTo, keys } }) => {
  await recordKeys(keys.top);
  await walkTo(keys.nextLandmark, /Status/, { max: 4 });
  await walkTo(keys.nextHeadingAt(2), /Sessions/);
});
```

The commands: `readTitle`, `stopSpeech`, `readFocus`, `sayAll`, `toggleMode`, `top`, `nextHeading`,
`previousHeading`, `nextHeadingAt(level)`, `nextLandmark`, `previousLandmark`, `nextLink`,
`nextUnvisitedLink`, `nextButton`, `nextField`, `nextTable`, `nextList`, `nextColumn`,
`previousColumn`, `nextRow`, `previousRow`, `elementsList`, `listLinks` and `listButtons`. They are
the desktop layout with `Insert` as the screen reader key; the table is `SCREEN_READER_KEYS` in
`packages/client/src/adapters/in/playwright/screen-reader-keys.ts`, and the agent skill's
[screen reader keys](../../packages/client/skills/references/screen-reader-keys.md)
has the sources and more keys.

A screen reader without a key for a command (JAWS: `nextLink`, which only has unvisited and visited
links, `toggleMode`, as JAWS has no toggle between the virtual cursor and forms mode, and NVDA's
elements list) throws `ScreenReaderKeyError` when the test reads it, instead of
pressing another screen reader's key. `keys.supports('nextLink')` asks first, to skip the test:
`test.skip(!keys.supports('elementsList'), 'JAWS has no elements list')`.

To run one suite with both, make a Playwright project per screen reader. Many tests then need separate
expectations ([why](nvda-and-jaws.md#why-one-test-rarely-passes-with-both)):

```ts
projects: [
  { name: 'nvda', use: { speechCaptureScreenReader: 'nvda' } },
  { name: 'jaws', use: { speechCaptureScreenReader: 'jaws' } },
],
```

JAWS's keys were tried on a VM with JAWS 2027 in December 2026, except for the heading levels 4 to 6
([which keys were tried](../../packages/client/skills/references/screen-reader-keys.md)). What the screen reader
*says* (its words for the end of a list, a role or a landmark) isn't part of `keys`: it depends on the version, the verbosity and the language
([Assert on what the page controls](writing-tests.md#assert-on-what-the-page-controls)). The recorded
words of NVDA and JAWS in English and German are in [NVDA and JAWS](nvda-and-jaws.md#what-they-say).

### Adding it to an existing suite

Give the screen reader tests a config of their own, next to the one you have, which then skips them
(`testIgnore: '**/*.sr.spec.ts'`):

```ts
// playwright.screenreader.config.ts: npx playwright test -c playwright.screenreader.config.ts
import { defineConfig } from '@playwright/test';
import type {
  SpeechCaptureOptions,
  SpeechCaptureWorkerOptions,
} from '@screenreader-speech-capture/client/playwright';

export default defineConfig<SpeechCaptureOptions & SpeechCaptureWorkerOptions>({
  testDir: 'tests',
  testMatch: '**/*.sr.spec.ts',
  workers: 1,
  timeout: 90_000, // waiting for speech to pause takes time
  use: {
    channel: 'chrome',
    baseURL: 'http://localhost:3000',
    speechCaptureExposeNetwork: '<loopback>', // the VM's browser reaches your localhost
  },
  webServer: { command: 'npm run dev', url: 'http://localhost:3000' }, // as in your config
});
```

A config of their own is simpler than a project in your existing one: `workers: 1` doesn't slow
your other tests down, and their settings, such as other [browsers](limitations.md#browsers), stay
out of the screen reader tests.

Combine your fixtures with the speech fixture through
[`mergeTests`](https://playwright.dev/docs/test-fixtures#combine-custom-fixtures-from-multiple-modules).
`page` is then the browser on the VM, so page objects and locators work as before. A fixture that
signs in makes the screen reader talk, and that speech could satisfy the test's first assertion.
Playwright sets it up after the fixture has [focused the browser](#focusing-the-browser), so wait
for the speech to pause and move the cursor past it. Here `appTest` is your `test`, whose `app`
fixture signs in and holds the selectors:

```ts
// tests/fixtures.sr.ts
import { mergeTests } from '@playwright/test';
import { test as speechTest } from '@screenreader-speech-capture/client/playwright';
import { test as appTest } from './app-fixtures.js';

export const test = mergeTests(speechTest, appTest).extend({
  app: async ({ app, screenReader: { recordNavigation } }, use) => {
    // An empty step: it waits for the sign-in's speech to pause and moves the cursor past it.
    await recordNavigation(() => {});
    await use(app);
  },
});
// The client's `expect`: Playwright's with the speech matchers. Combine it with one of your own
// through Playwright's `mergeExpects`.
export { expect } from '@screenreader-speech-capture/client/playwright';
```

```ts
// tests/orders.sr.spec.ts
import { test, expect } from './fixtures.sr.js';

test('the new order button is announced', async ({ app, screenReader: { speech } }) => {
  const focused = await speech.record(() => app.newOrder.focus());
  expect(focused).toSay({ words: 'New order' });
});
```

The [example project](../../examples/playwright) has this as `tests/existing-fixture.spec.ts`.

Put `speechTest` first. Where both sides define something, the later argument of `mergeTests` wins,
and automatic fixtures (`auto: true`) are set up in the order of the arguments: an automatic
sign-in listed first runs before the test's [session](#sessions-and-the-transcript) starts.

An exception is a fixture that **overrides `page`**. Playwright chains such overrides in the order of
`mergeTests`, and each one gets the previous one as its `page`. The speech fixture focuses the browser in
its override, so list it **after** yours (`mergeTests(appTest, speechTest)`): your setup then runs
before the focusing, and the focusing's drain also covers the speech your setup caused. Listed first,
your setup runs after the focusing, and its speech can satisfy the test's first assertion.

Some fixtures merge without an error and still don't work:

- **They start a browser of their own** (`chromium.launch`, `launchPersistentContext`,
  `connectOverCDP`): it isn't the browser on the VM that the speech fixture connects to. Use the
  `browser`, `context` or `page` fixture instead; instead of a persistent profile, try a
  `storageState`.
- **They override `headless` or `connectOptions`:** after `speechTest`, theirs replace the speech
  fixture's, and a headless browser has no window for the screen reader. Remove the override for
  these tests.

If your suite differs:

- **The sign-in overrides `page`:** override `page` in the same way instead of `app`.
- **It signs in in a `beforeEach`:** make the same `recordNavigation` call at the end of the hook.
- **It reuses a `storageState`:** nothing to change, and no sign-in is read out.
- **It opens its own page** (`browser.newContext()`), in the test or in an override of `page`: call
  `screenReader.setFocus(otherPage)`, which focuses it and makes walks report its focused element.
  A worker-scoped fixture can't use `screenReader`, which belongs to one test.
- **It has a fixture with the same name** as `screenReader` or one of `speech…` (the fixture's
  internals, `speechCapture…` the options). If its scope or `auto` differs, the tests don't load
  (`Fixture "…" has already been registered`); otherwise the later argument silently replaces the
  earlier one. Rename yours.

The attached [transcript](#sessions-and-the-transcript) includes what was read while signing in.
If reports must not hold account data, set `speechCaptureAttach: 'off'`.

### Details

#### Focusing the browser

The bridge started the browser, so it can
[bring it to the front](native-input.md#bringing-the-browser-to-the-front). Then
`page.bringToFront()` moves the keyboard focus from the browser's toolbar into the page. Where the
bridge can't bring it to the front, the fixture reads where the page content starts and clicks its
top-left corner with a [native click](native-input.md). Then it reloads the page, so the click
leaves no trace in it.

The fixture then waits as `record` does: first speech within 2 s, then 500 ms of quiet. It moves
the cursor past that speech, so the test's waits and reads don't see it; the transcript keeps it.
If the speech doesn't pause within 10 s, the test runs anyway, with a warning.

Pages the test opens later need `setFocus()`. That fixture doesn't consume the speech: wrap it in
`speech.record` to consume or check it.

`setFocus(otherPage)` focuses another page, such as a popup, and makes it the current page: walks
report its focused element until it closes. Where the bridge can't bring its window
to the front, it clicks the title bar and doesn't reload, so the page keeps its state.

#### Native input

- `click(point, options?)`: a native click at screen coordinates in physical pixels.
- `pressKeys(keys, options?)`: one chord (`'Insert+T'`) or a sequence (`['h', 'h']`).
- `recordKeys(keys, options?)` and `recordClick(point, options?)`: the input plus the speech it
  causes, recorded on the bridge, like [`recordKeys` / `recordClick`](client-api.md#functions) of
  the library.
- `setFocus(page?)`: gives the page passed, or the current one, OS-level focus
  ([Focusing the browser](#focusing-the-browser)).
- `walkKeys(key, options)`: `recordKeys(key)` once per press, `max` presses or until `until`
  ([Walking with a key](#walking-with-a-key)).
- `walkTo(key, until, options?)`: `walkKeys` until `until`; returns the press that said it, with
  the walk's `steps` ([Walking to a known end](#walking-to-a-known-end)).
- `expectWalk(key, stops, options?)`: `recordKeys(key)` (or the stop's own `key`) once per stop,
  each checked against its stop ([Asserting a walk](#asserting-a-walk)).
- `sayAtFocus(say, options?)`: `recordKeys(keys.readFocus)` until an answer says `say`
  ([Asking for the focus](#asking-for-the-focus)).

#### Default timings

`speechCaptureRecordDefaults` gives `recordKeys`, `recordClick`, `walkKeys`, `walkTo`, `expectWalk`
and `sayAtFocus` the times a call leaves out; a call's own value wins. Set it once for the run, where the
screen reader needs more time than the bridge's defaults (2000 ms for the first speech, 500 ms of
quiet), so the tests don't repeat the same numbers:

```ts
// playwright.config.ts
use: {
  speechCaptureRecordDefaults: { firstWithin: 5000, quietFor: 1500 },
},
```

`speech.record` doesn't use them: it is the library's own call, with the library's defaults.
`gotoAndListen` and `recordNavigation` have [times of their own](#recording-a-page-load).

#### Recording a page load

A page load is slower than a key: the screen reader reads the new page, with pauses. Two functions
record it with times that fit:

```ts
const opened = await gotoAndListen('/form'); // page.goto('/form') and what is said of the page
expect(opened).toSay({ words: 'Delivery address' });
expect(opened.result?.status()).toBe(200); // `result` is what `page.goto` returned

// Any other way to load a page: a reload, a link, a wait for what shows that the app is ready
await recordNavigation(() => page.reload());
await recordNavigation(() => pressKeys('Enter'));
await recordNavigation(async () => {
  await page.goto('/orders');
  await expect(page.getByRole('table')).toBeVisible();
});
```

- `gotoAndListen(url?, options?)` opens `url` in the current page: the test's `page`, or the one
  `setFocus` focused last. `{ page }` names another one. `url` is resolved against Playwright's
  `baseURL`; without `url` it opens the `baseURL` itself. Its `timeout` is the speech's, and it takes
  no options of `page.goto`: use `recordNavigation` for those, such as
  `page.goto(url, { waitUntil: 'domcontentloaded' })` for a page whose `load` event is held up.
- Whatever calls `gotoAndListen` has to ask for `page` itself, also a hook whose test does:
  `test.beforeEach(async ({ page: _page, screenReader: { gotoAndListen } }) => { … })`.
- `recordNavigation(action, options?)` returns what `action` returned as `result`. Send a key in it
  with `pressKeys`, not `recordKeys`, which would wait for the speech a second time.

Both return a recording and move the cursor past it, like `speech.record`. Their times, which
`options` override one by one:

| | `firstWithin` | `quietFor` | `timeout` |
|---|---|---|---|
| NVDA | 5000 ms | 3000 ms | 45,000 ms |
| JAWS | 5000 ms | 4500 ms ([why](nvda-and-jaws.md#after-a-page-loads)) | 45,000 ms |

`speechCaptureScreenReader` picks the row, so set it for JAWS. `speechCaptureRecordDefaults`
doesn't apply: a pause that ends a key's speech would cut off the reading of a page.

- **A failed load** (`net::ERR_…`, a failed `expect` in `action`) rejects with that error. An HTTP
  error page is no failure for Playwright: check `result`.
- **Nothing said** is no failure either: `text` is then `''`, and `toSay` fails.
- **Speech that goes on until `timeout`**, which counts from the end of `action`, rejects with
  `SpeechTimeoutError`. Playwright's own limit for a test is 30 s by default and may end the test
  first, with only `Test timeout of 30000ms exceeded.`, so raise `timeout` in `playwright.config.ts`,
  to 90 s for example.
- **Speech still going on from the step before** is recorded too. Record that step as well, such as a
  save with a message, so its speech has ended.
- **They don't focus the window.** To open another URL in a popup, call `setFocus(popup)` first, in a
  `speech.record` that takes in what focusing it says.

A link that opens a popup: return the popup from the action, and it is the `result`.

```ts
const { result: popup } = await recordNavigation(async () => {
  const opened = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Terms' }).click();
  return opened;
});
```

A page that takes too long to read to its end: stop the reading once its title was said. What came
until then is in the recording.

```ts
await recordNavigation(async () => {
  const { seq } = await speech.mark('open the page');
  await page.goto('/products');
  await speech.waitForOutput(/Products/, { since: seq, timeout: 15_000 });
  await pressKeys(keys.stopSpeech);
});
```

#### Steps in the report

Each call of `recordKeys`, `recordClick`, `gotoAndListen`, `recordNavigation`, `walkKeys`, `walkTo`, `expectWalk`, `sayAtFocus` and
`setFocus` is a
[`test.step`](https://playwright.dev/docs/api/class-test#test-step) in the HTML report, the trace
and UI mode. Inside it, an empty step shows what was said:

```text
press Control+Home
  → "Settings, heading, level 1"
walk Tab to words "Save"
  press Tab
    → "Port, edit, 4449"
  press Tab
    → "Save speech capture settings, button"
expect walk Tab, 2 stops
  press Tab
  …
```

A step's title is fixed when it starts, so what was said can't be part of it. The steps are
[boxed](https://playwright.dev/docs/api/class-test#test-step-step-options-box): a failure points at
the line of your test (or your helper) that called the fixture, not into the fixture. Turn them
off with `speechCaptureSteps: false`.

#### Typing helpers

A helper takes `screenReader`, or the members it needs, and names their types through
`ScreenReader`:

```ts
import type { Page } from '@playwright/test';
import type { ScreenReader, SpeechRecorder } from '@screenreader-speech-capture/client/playwright';

type Keys = Pick<ScreenReader, 'recordKeys' | 'walkTo'>;

async function openDialog({ recordKeys, walkTo }: Keys, button: string) {
  await walkTo('Tab', { words: button });
  return recordKeys('Enter');
}

async function heading(recordKeys: ScreenReader['recordKeys']) {
  return recordKeys('h');
}

async function save(speech: SpeechRecorder, page: Page) {
  return speech.record(() => page.getByRole('button', { name: 'Save' }).click());
}
```

`openDialog(screenReader, 'Save')` passes the whole fixture. `SpeechRecorder` is the part of
`speech` a helper that calls `speech.record` needs; `TestSpeech` is the type of `speech` itself. A
helper that takes `speech: SpeechCapture` doesn't accept the fixture's: name one of these, or a
`Pick<SpeechCapture, …>`.

#### Asserting what was said

The fixture's `expect` has two matchers for what a recording or a walk said. Each pattern is a
substring, a regular expression, or whole words (`{ words: 'Start a session' }`):

```ts
const save = await recordKeys('Tab');
expect(save).toSay({ words: 'Save settings' });
expect(save).not.toSay([{ words: 'Saved' }, /unavailable/]);
expect(save).toSay({ words: 'Warning' }, { times: 1 });

const read = await walkKeys('Down', { until: { words: 'step 2' } });
expect(read).toSayInOrder(['Marker: step 1', 'the first step speaks', 'Marker: step 2']);
```

- **What they check:** a recording (`speech.record`, `recordKeys`, `recordClick`, `gotoAndListen`,
  `recordNavigation`), a walk step, or
  a list of them, such as the steps of a walk or `[recording, ...steps]`. The texts of a list are
  joined with a space, so a pattern can span steps. Case and extra whitespace are ignored, like
  `normalize: true` of the waits.
- **Whole words** (`{ words }`) match only where no letter, combining mark, digit, `_` or `-`
  comes right before or after. So `{ words: 'Listen' }` doesn't match "Listening". Variation
  selectors and the enclosing keycap mark are allowed, so `{ words: 'Warning' }` matches
  "1️⃣Warning". Any whitespace may be between the words.
  A substring matches anywhere. `say` of `expectWalk` and `until` of `walkKeys` / `walkTo` take
  the same patterns, by the same rules. The [waits](client-api.md#functions) take `{ words }`
  too, but look for it in each entry, not in the joined text.
- **Strings and whole words** are compared in Unicode NFC, even in case-sensitive waits. So
  `'Größe'` matches `'Gro\u0308ße'`. The recording keeps the original text.
- **Regular expressions** keep their source. With normalization they run against lowercase text
  in NFC with whitespace collapsed and trimmed. Write `/i\u0307stanbul/` for "İstanbul", or use
  `{ words: 'İstanbul' }`. A wait without normalization tests the original text.
- **`toSay(patterns, { times? })`:** every pattern is said. With `.not`, **none** of them is.
  `times` counts one pattern: it is said exactly that often (with `.not`, any other count).
- **`toSayInOrder(patterns)`:** each pattern is said after the end of the one before it; the same
  text twice needs two matches.
- **Missing speech fails what it could change.** When a recording or step is `truncated` (the bridge
  restarted, its [buffer](speech-capture.md#buffer) was full, or the speech was cleared during a
  `record`), these checks fail and the message names the gap: a pattern that wasn't heard, with and without `.not`, and `times` unless the pattern
  was already said more often. What was heard still counts, so a `toSay` that matched passes. That
  includes a regular expression about absence or a boundary (`(?!…)`, `^`, `$`), which can match only
  because of the gap: use `.not.toSay` for what must not be said.
- **No retries.** The matchers check the speech the call already recorded, at once. They never
  press a key again or wait for more: speech is an event, not a state
  ([why](../implementation/decisions.md#speech-matchers-check-a-finished-recording)).

A failure names what was pressed and how long the recording waited, and lists what was said,
utterance by utterance, with the focus after each step of a walk:

```text
expect(said).toSay: pressed `Tab` did not say words "Save settings"
Said after pressed `Tab` (status: silent):
  #118 Revert settings
  #119 button
```

When nothing was said, the first line says so: `pressed `Tab` said nothing within 2000 ms`. That
line is also the failed test's [marker](#sessions-and-the-transcript). For `speech.record` the
fixture doesn't know the action, so the message lists only the speech.

#### Single utterances

`toSay` checks the speech as one text. Where it matters that something was said **on its own**, use
`utterances`: the text of each speech entry, in order, trimmed and with runs of whitespace as one
space. Recordings and walk steps have it. Check it with Playwright's own matchers:

```ts
// The new page's title, not the heading or a link with the same words
const opened = await recordKeys('Enter');
expect(opened.utterances, 'the title after Enter').toContainEqual(
  expect.stringMatching(/^Settings\W+Shop/),
);
```

- **`toSay` first.** How speech is split is up to the screen reader, its language and settings, and
  the window's width. Use `utterances` only where the boundary is the point, and don't assert the
  whole list, its length or an index ([why](writing-tests.md#dont-assert-how-speech-is-split)).
- **No `$` at the end of a title.** The screen reader may add to it, such as the browser's name.
- **Case counts**, unlike in `toSay`: use `/…/i` where it may differ.
- **Pass a message.** These matchers show only the pattern and the list, not the key or how long the
  recording waited, as `toSay` does.
- **A silent step passes a negative check.** `not.toContainEqual(…)` holds for an empty list, so
  first check what the step did say.
- **They don't see a gap.** Playwright's matchers ignore `truncated`. Before a negative check, also
  assert `expect(opened.truncated).toBe(false)`.
- The unchanged text, `seq` and time of each are in `entries`, at the same index.

#### Walking with a key

`walkKeys` presses one chord (`'Tab'`, `'Shift+Tab'`, `'d'`) again and again and returns what each
press said. It asserts nothing: you write the expected stops
([Write the expected Tab stops yourself](writing-tests.md#write-the-expected-tab-stops-yourself)).

```ts
await page.getByLabel('Email').focus();
const steps = await walkKeys('Tab', { until: { words: 'Sign in' } });
expect(steps.map((step) => step.text)).toEqual([
  expect.stringMatching(/Password/),
  expect.stringMatching(/Remember me/),
  expect.stringMatching(/Sign in/),
]);
```

- **Each press** is one `recordKeys(key)` of the fixture, so it waits the same way (no fixed time),
  leaves its own marker and is sent only while the test browser is in front
  ([Keys and the target window](#keys-and-the-target-window)). Every option but `max` and `until`
  goes to each press: `settle`, `firstWithin`, `quietFor`, `timeout`, `mark`, `expectedTarget`,
  `signal`.
- **`until`** (a substring, a regular expression or [whole words](#asserting-what-was-said), case
  and extra whitespace ignored like `say`) is the known end: the walk returns after the first press
  whose whole text matches, that press included. The text is the press's utterances joined with a
  space, so a pattern can span them.
- **`max`** (an integer of at least 1) bounds the walk, so it can't run into the browser's own
  controls. Without `until` it is required, and the walk returns after `max` presses. With `until`
  it defaults to 20, and `max` presses that never match it fail the walk; set it lower where the
  page's layout says the end is near (`max: 1`: the very next press).
- **Each step** has `text`, `utterances`, `entries`, `truncated`, `startSeq` and `window`, as a recording of
  `recordKeys`, and `focused`: the role and accessible name of the element that has focus in the
  current page (the test's `page`, the one [`setFocus`](#focusing-the-browser) focused last, or the
  walk's `page` option) after the press, such as `{ role: 'textbox', name: 'Email' }`, read from Playwright's ARIA
  snapshot. It is there to read a failure or review a walk, not to assert on. It is missing when
  nothing in that page has focus (the browser's toolbar, an iframe), it can't be read, or the test
  has no page.

A walk ends with a `KeyWalkError` at the first press that says nothing, whose speech doesn't pause,
or that fails otherwise (`WRONG_WINDOW`, an unreachable bridge), and when `until` isn't reached. It
doesn't skip a press and carry on. Its message lists the steps so far with what each said and the
focus after it, then the press that ended the walk:

```text
Walk with Tab stopped at press 3 of at most 5: it said nothing.
Steps (2):
  1 "Password, edit, protected" (focus: textbox "Password")
  2 "Remember me, check box, not checked" (focus: checkbox "Remember me")
  3 (no speech) (focus: generic)
```

`failure` says which (`silent`, `timeout`, `failed`, `end-not-reached`; `mismatch` from
[`expectWalk`](#asserting-a-walk)), `steps` holds the steps,
`press` the press that ended it, `entries` what that press said and `cause` its error. An aborted
`signal` rejects with its reason, not with a `KeyWalkError`. Why the walk works this way:
[A key walk stops at the first press that says nothing](../implementation/decisions.md#a-key-walk-stops-at-the-first-press-that-says-nothing).

#### Walking to a known end

Most tests walk to one element and check what it said. `walkTo(key, until, options?)` is
`walkKeys` with `until`: it returns the press that said `until`, and every press of the walk,
that one included, in `steps`:

```ts
await recordKeys('Control+Home');
const save = await walkTo('Tab', { words: 'Save settings' });
expect(save).toSay(/unavailable/);
expect(save.steps).not.toSay({ words: 'Delete' });
```

Its options are those of `walkKeys` without `until`; `max` defaults to 20. It fails like `walkKeys`.
Where the walk starts is up to the test: "from the top" is a key press the screen reader hears
(`Control+Home` above, or a landmark or heading key), so it stays a visible `recordKeys`, not an
option ([why](../implementation/decisions.md#a-walks-until-follows-the-rules-of-say)).

#### Asserting a walk

`expectWalk` takes the stops you wrote, presses the key once per stop and checks each press. It
returns the steps, as `walkKeys` does.

```ts
await page.getByLabel('Email').focus();
await expectWalk('Tab', [
  { say: /Password/, check: () => expect(page.getByLabel('Password')).toBeFocused() },
  { say: [{ words: 'Remember me' }, /not checked/], label: 'Remember me' },
  {
    say: { words: 'Sign in' },
    check: () => expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused(),
  },
]);
```

- **One press per stop.** The walk can't run past the last stop, so there is no `max` or `until`.
  The options are those of each press, as for `walkKeys`. An empty list presses nothing and
  returns `[]`, so a list built from the page's data needs no guard; the report still shows the
  step (`expect walk Tab, 0 stops`).
- **`key`** presses another chord at this stop, for a sequence such as Tab, Tab, Enter, Shift+Tab
  in one table. Default: the walk's key. The step's title and the error then name the keys.
- **`say`** is a substring, a regular expression, [whole words](#asserting-what-was-said)
  (`{ words: 'Sign in' }`), an array of them, or `null`. Every entry has to
  match the press's text (its utterances joined with a space), in any order, with case and extra
  whitespace ignored, like `normalize: true` of the waits. `null` or no `say` doesn't assert the
  speech, but a press that says nothing still ends the walk.
- **`sayNot`** takes the same patterns, none of which may match the press's text, like
  `not.toSay`: a state the control must not have, or no further heading after the last one. It also
  fails on a `truncated` step, [like `not.toSay`](#asserting-what-was-said). A
  pattern that is also in `say` is rejected before the first press. For a soft check, use
  `expect.soft(step).not.toSay(…)` in `check`.
- **`check`** runs after the press, with its step, and fails the stop when it throws or rejects. The
  focus is yours to check there, with Playwright (`toBeFocused`, in the frame it belongs to): the
  fixture checks only what was said. It runs also when the speech didn't match, so the error tells
  a wrong announcement from a wrong focus.
- **`label`** names the stop in the error. **`note`** is added to the error of that stop only: what
  explains a failure but isn't checked, such as the state the test data should be in. Neither
  changes what is checked.

The first stop not met ends the walk with a `KeyWalkError` whose `failure` is `mismatch`: `missing`
holds the patterns the press didn't match, `unwanted` those of `sayNot` it said, `checkError` (also
`cause`) what `check` threw, and `label` the stop's label. All three are checked, so one error
names every way the stop failed. `truncated` says that some of the press's speech is missing; a
`sayNot` that fails only because of that is in neither list, but the message names it. A press that
says nothing, times out or fails ends it as it ends `walkKeys`, with the stop's label and note in the
message:

```text
Walk with Tab stopped at press 2 of at most 3 ("Remember me"): the speech did not match /not checked/.
Steps (1):
  1 "Password, edit, protected" (focus: textbox "Password")
  2 "Remember me, check box, checked" (focus: checkbox "Remember me")
```

A failed `check` adds `the check failed: ` and the first line of its error to that line, and its
whole message under `Check:` after the steps.

Why the focus is a callback:
[expectWalk checks the speech; the caller checks the focus](../implementation/decisions.md#expectwalk-checks-the-speech-the-caller-checks-the-focus).

#### Asking for the focus

A recording holds the speech of one press and never grows. When the screen reader stays silent (it
is still speaking the step before, the page is still loading, the key was dropped), the check on it
fails although the page is right. Pressing that key again isn't safe: `Enter` twice navigates
twice. `sayAtFocus` asks the screen reader what has the focus instead, with `keys.readFocus`, which
changes nothing on the page:

```ts
await recordKeys('Escape'); // closes the menu; may stay silent
await sayAtFocus({ words: 'Menu' });
```

- It asks until one answer says every pattern of `say` (a substring, a regular expression,
  [whole words](#asserting-what-was-said) or a list of them, case and extra whitespace ignored) and
  returns that recording, so `toSay` can check more on it.
- An answer that says nothing, something else or whose speech doesn't pause is asked again. Any
  other failure, such as a [wrong window](#keys-and-the-target-window), rejects at once.
- `tries` is the most asks (default 3) and `pause` the milliseconds between two of them (default
  500), so one answer doesn't run into the next recording. A much shorter pause can make NVDA and
  JAWS take two asks for a double press, which spells the answer. The other options are those of
  `recordKeys`.
- After the last ask it rejects with `SayAtFocusError`, which lists what each said (`asks`).

It only reads the focus. What the press itself has to announce, such as an error message, is still
checked on that press's recording, and a page that is still loading may need
[more time for its speech](writing-tests.md#let-the-page-finish-loading).

#### Keys and the target window

`pressKeys` and `recordKeys` send their keys only while a browser of the bridge's Playwright server
is in front (`expectedTarget: 'playwright'`,
[Requiring a target window](native-input.md#requiring-a-target-window)). The bridge can check that
only where it can read the windows (`input.guardKeys` of `status()`); elsewhere the keys are
sent unchecked.

A test that types into another window, such as the screen reader's elements list, passes
`expectedTarget: 'any'` to that call. A test that runs its own browser sets
`speechCaptureGuard: false`. The methods of `screenReader.speech` require nothing.

#### Sessions and the transcript

The session is named after the test's title path (cut to 1000 characters) and carries one [`run` label](#run-label) per
Playwright run. The fixture doesn't clear the buffer, so earlier tests stay visible in the
[web UI](web-ui.md#context-pane). The transcript holds the session's speech and its markers
(`[marker] keys: Tab`), among them [those of native input](native-input.md#markers-in-the-speech-log).
A transcript cut off by the bridge's full buffer starts with
`[incomplete: …]` and holds what is left.

When a test fails, times out or is interrupted, the fixture puts an **error marker** (`level:
'error'`) into its session after the test, before it reads the transcript: `Test failed: ` (or
`Test timed out: `, …) and the test's first error, up to the speech, steps or call log it lists, such as
`Test failed: Error: expect(locator).toBeFocused() failed`. The transcript tags it
`[error marker]`, the [web UI](web-ui.md#live-log) shows it in red with an error icon, and the
session counts it (`errorMarkers`), so its row in the [sessions pane](web-ui.md#context-pane) says
"failed". A bridge before API 1.37 refuses the level: the failure isn't marked, which the test
output warns about.
It follows the last speech of the test, so the [web UI](web-ui.md)'s live log and the transcript
show what was said up to the failure. It marks only the test's own session, never another client's.
It comes after the test, not at the failing line: with soft assertions, it follows all of them.
`speechCaptureMarkFailures: false` turns it off.

The fixture never fails a test over the transcript or the cleanup: only a session that can't be
**started** fails it. If the transcript can't be read, the attachment says why. That, a session
that can't be ended, and an attachment the report refuses are warnings in the test output.
All bridge calls after a test share a limit of 10 s, so a bridge that stopped answering doesn't use
up the test's timeout. A session left open that way is replaced by the next test's.

The screen reader has one session at a time. The fixture reports trouble with it as an annotation
and a warning:

- `speech-session-replaced`: the test's session replaced another client's.
- `speech-session-lost`: at the end, the test's session was no longer current (replaced, ended, or
  the bridge restarted).

It ends only its own session, or one the test started through the same client, so another
client's keeps running. With `workers` above 1 each worker warns once.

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
   its output shows whether the Playwright server runs (`playwright`) and whether native input
   works (`input`). An empty `tcp.connections` is normal until the screen reader has
   [spoken](speech-capture.md#wire-format).
4. Run Playwright with `workers: 1` and a Playwright version that matches the bridge's
   ([Version](playwright-server.md#version)). The fixture starts a session per test with one `run`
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
          node-version: 24
      - run: npm ci
      - run: npx @screenreader-speech-capture/client status --wait-ready --timeout 10m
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
| A project that has the client already (tests) | `npm i -D @screenreader-speech-capture/client@<version>` | `npx @screenreader-speech-capture/client …` (runs the project's copy) |
| One-off, nothing installed | none | `npx -y @screenreader-speech-capture/client@<version> …` |

Always pin an exact version. An unpinned `npx` looks the package up on every call and runs whatever
is newest: a new major version may change the CLI
([Compatibility promise](compatibility.md)), and a new major API version fails with `IncompatibleBridgeError` against an older bridge
([Versioning](http-api.md#versioning)). Update a global install by installing again. Its API major
version must be the bridge's: `--version` prints the client's version, `status` the bridge's API
version.
`-y` skips npx's install prompt, which would block an agent. The examples in these docs use the
`npx` form, which also finds a global install.

The commands, their exit codes and their `--json` output are in the [CLI reference](client-cli.md).
For the loop an agent runs with them, see [Agents](agents.md#agent-loop).

## Migrating from older versions

### From the flat fixtures (client 0.17 and older)

The fixtures `speech`, `keys`, `click`, `pressKeys`, `recordKeys`, `recordClick`, `setFocus`,
`walkKeys`, `walkTo`, `expectWalk` and `sayAtFocus` are now members of one fixture, `screenReader`,
with the same names. In a test's parameters, move them into it; the body stays:

```ts
// before
test('…', async ({ page, speech, recordKeys, keys }) => { … });
// now
test('…', async ({ page, screenReader: { speech, recordKeys, keys } }) => { … });
```

- The types `RecordKeys`, `WalkTo` and the like, and `NativeInputFixtures`, are gone: use
  `ScreenReader['recordKeys']` or `Pick<ScreenReader, …>`.
- A test that walks or calls `setFocus()` asks for `page` itself: the walks no longer open it.

### The package's old name

The package was first called `screenreader-speech-capture-client`. That package ended with its own
version 1.0.1, which is older than every version of `@screenreader-speech-capture/client`, and gets no
more releases. To move over, replace the dependency and the import paths. For a global install, run
`npm rm -g screenreader-speech-capture-client` first: npm refuses to overwrite the old package's
command. The command, its options and the stored settings are the same.
