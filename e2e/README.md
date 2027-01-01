# E2E tests

Tests of what ships, from the outside: they start the **built** bridge and UI as processes and know
them only by their ports, HTTP API, web pages, files and console output. The bridge's integration
tests, by contrast, start it in-process from source, with test seams
([testing](../docs/implementation/development.md)).

| Kind                                        | Runner     | Under test                                           | Speech comes from       | Runs in |
| ------------------------------------------- | ---------- | ---------------------------------------------------- | ----------------------- | ------- |
| [API](#api-tests)                           | Vitest     | `packages/bridge/dist/cli.mjs`                       | fake voice over TCP     | CI      |
| [UI, real bridge](#ui-real-bridge)          | Playwright | the SvelteKit build and bridge                       | fake voice over TCP     | CI      |
| [UI, stubbed bridge](#ui-stubbed-bridge)    | Playwright | the SvelteKit build                                  | the stub's answers      | CI      |
| [Screen reader](#screen-reader)             | Playwright | the UI and a second bridge, heard by a screen reader | a screen reader on a VM | by hand |

[M9](../docs/ROADMAP.md#m9-e2e-tests-) lists the single tests and which of them exist.

## Running

```bash
pnpm build        # always first: the tests run the built artifacts
pnpm e2e:api      # API tests
pnpm e2e:ui       # UI tests in Chromium

pnpm e2e:api status      # the files whose path contains "status"
pnpm e2e:ui sessions
pnpm e2e:ui --project stubbed    # one UI project: mounted, standalone or stubbed

# once, before the first UI run:
pnpm --filter @screenreader-speech-capture/e2e exec playwright install chromium
```

`pnpm test` doesn't include them, so it stays fast and needs no build. A failed UI test leaves a
trace in `test-results/`, which
`pnpm --filter @screenreader-speech-capture/e2e exec playwright show-trace <trace.zip>` opens. In CI
the jobs `E2E API` and `E2E UI` run against the `dist` that the `Build` job uploads; a failed
`E2E UI` job keeps the Playwright report as an artifact.

### Screen reader tests

They run by hand against a VM:

1. On the VM: [set it up](../docs/usage/vm-setup.md#checklist) with the socket voice, start the
   bridge with its Playwright server, and start NVDA. The browser is Chrome, or another one set with
   `E2E_CHANNEL`. Apart from the voice, leave NVDA's settings at their defaults: the tests rely on
   *Automatic Say All on page load* (browse mode), *Landmarks and regions* (document formatting),
   and the default punctuation/symbol level and verbosity, which decide how an utterance is split
   into parts ([landmark patterns](#screen-reader-tests-reference)). Take a snapshot of the VM once
   it is set up, and go back to it when a run fails for no reason in the page.
2. On the test machine: copy `.env.example` to `.env.local` (gitignored) and set the bridge's URL
   (`SR_SPEECH_URL`) and this machine's address as the VM sees it (`E2E_TEST_HOST`). A variable set
   in the shell wins.
3. Let the VM reach the UI under test through this machine's firewall: TCP port `5190`, or
   `E2E_TEST_PORT`.
4. Run `pnpm build`, then `pnpm e2e:screenreader`, and leave the VM's desktop alone until it ends.
   `pnpm e2e:screenreader:ui` opens the same tests in Playwright's UI mode, to pick and rerun single
   tests and step through their transcripts; it still sends keys to the VM.
   For a quick check, `pnpm e2e:screenreader:sample` runs 20 random tests, or as many as the number
   after it.

Before the first test, `screenreader/harness/preflight.ts` says what is missing: a variable, the test
address, the bridge, its Playwright server or its native input. A page that doesn't load usually
means the VM can't reach the test machine, and tests that hear nothing that the screen reader isn't
running with the socket voice. The report in `playwright-report/screenreader/` holds
what the screen reader said in each test.

## Test setups

Every API and UI test has processes of its own, on free loopback ports with their own files, so
those tests run in parallel and leave nothing behind.

### API tests

```mermaid
flowchart LR
  accTitle: API tests
  accDescr: Vitest starts the built bridge as a child process and calls its HTTP API and event stream. A fake voice sends speech to it over TCP. The test prepares and reads the bridge's config and log in a temp folder.
  subgraph vitest["Vitest: api/*.test.ts"]
    test["test"]
    voice["fake voice<br/>support/voice.ts"]
  end
  subgraph process["child process"]
    bridge["built bridge<br/>dist/cli.mjs"]
  end
  files[("temp folder<br/>config.json, bridge.log")]

  test -- "starts and stops it, passes flags and env,<br/>reads stdout, stderr and the exit code" --> bridge
  voice -- "TCP: voice= header, CRLF lines" --> bridge
  test -- "HTTP /api/v1 and SSE" --> bridge
  bridge --- files
  test -. "prepares and reads" .-> files
```

`support/bridge-process.ts` starts the CLI with `--no-playwright`, loopback hosts, port `0`
for both listeners, and a temporary `--config` and `--bridge-log`. It drops the shell's
`SR_SPEECH_*` variables, and reads the two ports from the bridge's start summary, which also tells
that the bridge is ready.

### UI, real bridge

```mermaid
flowchart LR
  accTitle: UI tests with the real bridge
  accDescr: Playwright drives Chromium, which opens either the UI the built bridge serves itself (project mounted) or a separate UI server that calls the bridge (project standalone). A fake voice sends speech to the bridge over TCP, and the test sets the bridge up and checks it directly.
  subgraph playwright["Playwright: ui/bridge/*.spec.ts"]
    test["test"]
    browser["Chromium"]
    voice["fake voice<br/>support/voice.ts"]
  end
  subgraph processes["child processes"]
    ui["UI server<br/>dist/ui/index.js"]
    bridge["built bridge<br/>dist/cli.mjs<br/>serves /ui/ too"]
  end

  test -- "clicks and reads the page" --> browser
  browser -- "project mounted:<br/>the bridge's own /ui/" --> bridge
  browser -- "project standalone:<br/>pages, data and the speech stream" --> ui
  ui -- "HTTP /api/v1 and SSE" --> bridge
  voice -- TCP --> bridge
  test -. "sets up and checks: ui/api.ts, config file" .-> bridge
```

Every spec of `ui/bridge` runs **twice**, in two Playwright projects. Both use the same build of the UI:

| Project      | The browser opens                                                       | Stands for                       |
| ------------ | ----------------------------------------------------------------------- | -------------------------------- |
| `mounted`    | the `/ui/` that **the bridge mounts** on its HTTP port                  | what ships                       |
| `standalone` | a **UI server of its own** (`support/ui-server.ts`, with `SR_UI_ORIGIN` set) | the UI seen from another machine |

The bridge loads its UI with code of its own (`adapters/in/web-ui/ui-mount.ts`), which tells it the protocol and
whether a page is opened on the bridge's machine. In a test it always is, so the mounted UI hides the
speech from the screen reader
([accessibility](../docs/usage/web-ui.md#accessibility-of-the-ui-itself)): the log is no region and
role locators skip it. The `speechLog` fixture finds it in both projects, and requires the region in
`standalone`. That is why the second project is needed: from the same machine, no test gets the
mounted UI to show the log to a screen reader. `mounted.spec.ts` runs in `mounted` only.

### UI, stubbed bridge

```mermaid
flowchart LR
  accTitle: UI tests with a stubbed bridge
  accDescr: Playwright drives Chromium, which opens a separate UI server. That server calls a stub bridge inside the test process, whose answers the test scripts and whose requests it checks.
  subgraph playwright["Playwright: ui/stubbed/*.spec.ts"]
    test["test"]
    browser["Chromium"]
    stub["stub bridge<br/>support/stub-bridge.ts<br/>HTTP + SSE"]
  end
  subgraph processes["child process"]
    ui["UI server<br/>dist/ui/index.js"]
  end

  test -- "clicks and reads the page" --> browser
  browser -- "pages, data and the speech stream" --> ui
  ui -- "HTTP /api/v1 and SSE" --> stub
  test -- "scripts the answers,<br/>checks the requests" --> stub
```

The UI server is the same, but the bridge behind it is a small server in the test that answers what
the test scripts. Its answers and request bodies are checked with the schemas in `packages/shared`,
and query parameters against the endpoints of the OpenAPI spec. Its behaviour is only what the tests
need; `api/stub-bridge.test.ts` runs the part they rely on (the stream's replay after
`Last-Event-ID`, a page of `GET /speech`, the refused parameters) against it and the real bridge.
`GET /speech` answers the buffered entries of a scope, so a session of the stub's list without any
reads as one whose entries left the buffer. No bridge process runs, so
nothing can type on the machine.

### Screen reader

These specs exist, in `e2e/screenreader/`:

| Spec                              | Covers                                                                                                                 |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `smoke.spec.ts`                   | the harness itself                                                                                                     |
| `<page>/structure.spec.ts`        | the page's title, landmarks, headings, reading, tab stops, elements list and narrow layout; also the unknown address's |
| `shell/navigation.spec.ts`        | choosing pages with the rail, the Setup tabs and the browser's history                                                 |
| `shell/status.spec.ts`            | the header's status                                                                                                    |
| `monitor/sessions-list.spec.ts`   | choosing a session                                                                                                     |
| `monitor/sessions-actions.spec.ts` | starting and ending one                                                                                               |
| `monitor/speech-log.spec.ts`      | reading the speech log                                                                                                 |
| `monitor/log-actions.spec.ts`     | the log toolbar's marker, clear and delete                                                                             |
| `monitor/hidden-log.spec.ts`      | the log hidden on the screen reader's machine                                                                          |
| `monitor/exposed-log.spec.ts`     | an experiment, off by default: whether reading a log that is not hidden there ever ends                                |
| `settings/fields.spec.ts`         | the Settings page's fields and saving                                                                                  |
| `setup/check.spec.ts`             | the Setup check                                                                                                        |
| `setup/speech-test.spec.ts`       | the Setup speech test                                                                                                  |
| `setup/instructions.spec.ts`      | the setup instructions                                                                                                 |
| `workflows.spec.ts`               | whole tasks from start to end                                                                                          |

They are written for NVDA and stay focused on it. The Monitor, Settings and not-found tests have also
run with JAWS, not all of them passing: [why one test rarely passes with both](../docs/usage/nvda-and-jaws.md#why-one-test-rarely-passes-with-both).
The specs sit in one
folder per page of the UI (`monitor/`, `settings/`, `setup/`, `not-found/`; `shell/` for the header
and the navigation rail every page has), so `pnpm e2e:screenreader monitor/` runs one page's tests.

Two bridges take part. The **recording bridge** is the one installed on the VM: it runs the browser,
takes the screen reader's keys and records what the screen reader says. The **bridge under test** is
a second one, which the test starts on the test machine and feeds with a fake voice, with a
standalone UI server in front of it. The [stub](#ui-stubbed-bridge) takes its place for what a real
bridge can't produce on demand. In the tests, the `bridge` fixture is the bridge under test and
`stub` the stub; the recording bridge has no fixture: the client's fixture reaches it at
`SR_SPEECH_URL`.

The second bridge lets a test start and delete sessions, save settings or stop the bridge without
touching the recording. Its UI also shows the log to the screen reader, and reading it adds nothing
to that log.

```mermaid
flowchart LR
  accTitle: Screen reader tests
  accDescr: The test drives a browser on the VM through a recording bridge, which also records what the VM's screen reader says. The browser shows the UI under test, which runs on the test machine with its own bridge or stub, fed by a fake voice. Only the feedback loop tests open the recording bridge's own UI.
  subgraph machine["test machine"]
    test["Playwright:<br/>screenreader/**/*.spec.ts"]
    voice["fake voice<br/>support/voice.ts"]
    ui["UI under test<br/>standalone UI server"]
    under["bridge under test<br/>dist/cli.mjs, or the stub"]
  end
  subgraph vm["VM"]
    browser["browser"]
    reader["screen reader"]
    recording["recording bridge<br/>installed, serves its own /ui/"]
  end

  test -- "drives the browser, sends keys,<br/>reads the speech" --> recording
  recording -- "runs" --> browser
  reader -- "reads" --> browser
  reader -- "TCP: socket voice" --> recording
  browser -- "pages, data and the speech stream" --> ui
  ui -- "HTTP /api/v1 and SSE" --> under
  voice -- TCP --> under
  test -. "sets up and checks" .-> under
  browser -. "only for the feedback loop:<br/>the recording bridge's /ui/" .-> recording
```

The browser on the VM has to reach the UI under test, so that server listens on the test machine's
address as the VM sees it (`E2E_TEST_HOST`); the bridge under test stays on loopback. Whoever
reaches the UI can use the bridge behind it, so run these tests in a private network. That bridge
can't type or move windows on the test machine: it is started with `nativeInput: 'off'`
(`support/no-native-input.mjs`), which keeps its native libraries from loading.

A UI [hides its log](../docs/usage/web-ui.md#accessibility-of-the-ui-itself) only when it is opened
on its bridge's own machine: the bridge marks such a request with a header (`LOCAL_HEADER` of
`shared`), which the UI reads. The UI installed on the VM is the VM's build, not the one under test,
so the tests of that view send the header themselves to the UI under test (`localTest`). Only the
feedback loop needs the real one: that test opens `<SR_SPEECH_URL>/ui/`, the UI installed on the VM,
and only reads it.

`monitor/exposed-log.spec.ts` asks what would happen without the hiding
([#1028](https://github.com/TimoSto/screenreader-speech-capture/issues/1028)): `exposedTest` puts the
UI server of the test machine in front of the recording bridge, so the log is shown and the screen
reader's own speech arrives in it. It is an experiment: "still reading after 45 s" means that the
loop is real. A loop fills the VM's buffer, and can push older speech out of it, until the test
leaves the page, so it only runs when asked to:

```bash
E2E_EXPOSED_LOG=1 pnpm e2e:screenreader monitor/exposed-log
```

One workflow needs the UI the bridge mounts: losing the bridge. With a UI server of its own, the
page's server stays while the bridge is gone, which never happens to the UI that ships. That test
starts the bridge under test on `E2E_TEST_HOST:E2E_TEST_PORT` (`--http-host`, `--http-port`) and
opens its own `/ui/`; opened from the VM, it shows the log.

`screenreader/harness/fixtures.ts` has a `test` for each, all with the client's fixture, so
`open(page)` opens that UI:

| `test`             | The UI in front of                                                  |
| ------------------ | ------------------------------------------------------------------- |
| `test`             | a bridge under test (`bridge`)                                      |
| `localTest`        | a bridge under test, as if opened on its machine: the log is hidden |
| `localStubbedTest` | the stub, as if opened on its bridge's machine: the log is hidden   |
| `stubbedTest`      | the stub (`stub`)                                                   |
| `installedTest`    | the recording bridge, its own `/ui/`                                |
| `exposedTest`      | the recording bridge, served from the test machine: not hidden      |
| `localRecordingTest` | the same, as if opened on the bridge's machine: the log is hidden   |

Their fixtures come from three places: `screenReader` from the client's fixture; `bridge`, `bridgeOptions`, `speechLog` and `mounted` from
the UI tests' `ui/fixtures.ts` (`bridge` without native input here); `stub` from
`ui/stubbed/fixtures.ts`.

#### A test, step by step

From `screenreader/monitor/log-actions.spec.ts`, shortened. Each comment names the
[rule](#screen-reader-tests) the step follows. `OUTSIDE` is that spec's pattern for the row of
records outside sessions; the helpers come from `screenreader/harness/`.

```ts
test('Clear speech is listed but unavailable on an empty log', async ({ page, bridge, screenReader: { speech, recordKeys, walkTo, keys } }) => {
  // Open the page and wait until NVDA has read all of it.
  await openAndListen(page, speech);

  // A walk starts somewhere visible: the top, then NVDA's key for the next button.
  await recordKeys(keys.top);
  const listed = await walkTo(keys.nextButton, { words: 'Clear speech' });
  // A state in NVDA's words (`STATE`); role words are never asserted.
  expect(listed).toSay(STATE.unavailable);

  // Each key is a step of its own, asserted with the client's matchers.
  const first = await tabToToolbar({ recordKeys, walkTo, keys }, OUTSIDE);
  expect(first).toSay({ words: 'Add marker' });
  const past = await recordKeys(pageKeys.tab);
  expect(past).not.toSay({ words: 'Clear speech' });

  // A change happens on the bridge under test; wait for the page's sign before the next key.
  await sayLine(bridge, 'something to clear');
  await expect(button(page, 'Clear speech')).not.toHaveAttribute('disabled');
  const back = await recordKeys(pageKeys.shiftTab);
  expect(back).toSay({ words: 'Clear speech' });
  // Not only speech: the page shows where the focus is.
  await expect(button(page, 'Clear speech')).toBeFocused();
});
```

## What we test, and how deeply

E2E tests are the smallest layer. They show that the built parts work together; they don't repeat
the cases the layers below cover.

| Layer              | Where                              | Covers                                                    |
| ------------------ | ---------------------------------- | --------------------------------------------------------- |
| Unit               | next to the source (`*.test.ts`)   | rules and services, against in-memory fakes               |
| Component          | `packages/ui` (`*.svelte.test.ts`) | the UI's states, validation and accessibility             |
| Bridge integration | `packages/bridge/test/`            | the bridge from source over real sockets, all error cases |
| **E2E**            | here                               | the built artifacts, in journeys                          |

### API

The shipped CLI, in journeys:

- every operation of the API is called at least once, `/input/*` against the
  [recording fake](#rules),
- answers are checked against the schemas in `shared`, as are the `entry` and `session` events of
  the stream,
- error cases only where they are a rule of the whole API or of the process (the error format,
  `Host` and `Origin`, exit codes). The full set stays in `packages/bridge/test/`.

| File                | Area                                                       |
| ------------------- | ---------------------------------------------------------- |
| `speech.test.ts`    | capture and decoding, paging, the full buffer, clearing    |
| `markers.test.ts`   | markers and the newest marker of a label                   |
| `wait.test.ts`      | waiting for speech                                         |
| `stream.test.ts`    | the speech stream: live, replay, truncation, events        |
| `sessions.test.ts`  | sessions and the `session=` scopes                         |
| `input.test.ts`     | native input against the recording fake                    |
| `config.test.ts`    | precedence, saving, restarts, invalid settings             |
| `status.test.ts`    | `GET /status`                                              |
| `http.test.ts`      | rules of every request: version header, errors, access     |
| `lifecycle.test.ts` | the process: shutdown (`SIGTERM`; Ctrl+Break on Windows), restart, failed starts, flags, logs, a closed output pipe |
| `stub-bridge.test.ts` | the [UI's stub](#ui-stubbed-bridge) behaves like the bridge |

### UI, real bridge

User journeys through the real server rendering, the UI server's calls to the bridge and its speech
stream. A test checks what the page shows and, for a change, what the bridge's API or config file
holds afterwards. A component's states belong in its component test.

| File               | Area                                                      |
| ------------------ | --------------------------------------------------------- |
| `monitor.spec.ts`  | the live log: history, new speech, marker, clear, delete  |
| `sessions.spec.ts` | the sessions pane: start, end, follow, selection          |
| `settings.spec.ts` | saving, waiting for a restart, set by a flag, the theme   |
| `setup.spec.ts`    | the check, **Listen**, the instructions                   |
| `not-found.spec.ts` | an unknown address, and the way back to Monitor          |
| `mounted.spec.ts`  | `mounted` only: `/`, navigation, the hidden log          |

### UI, stubbed bridge

The real bridge is the default. The stub is only for what a real one can't produce on demand, and
for everything that sends keys.

| File                    | Area                                                    |
| ----------------------- | ------------------------------------------------------- |
| `status.spec.ts`        | the status chips of starting or failed services         |
| `forced-colors.spec.ts` | Windows contrast themes: what is current, areas, states |
| `small-window.spec.ts`  | small windows and high zoom: the log, Tab, dialogs      |
| `unreachable.spec.ts`   | no bridge, and its return                               |
| `stream.spec.ts`        | a dropped or refused speech stream                      |
| `errors.spec.ts`        | error answers in dialogs and forms                      |
| `setup.spec.ts`         | Setup states a test machine can't produce               |
| `speech-test.spec.ts`   | **Send Insert+T**                                       |

## Rules

For all tests:

- **Black box.** `e2e` imports `shared` (and the client, for the screen reader fixture), never
  bridge or UI source. An ESLint rule enforces it.
- **Wait for a sign, not for time:** until the bridge has recorded a line, or the page shows a
  state. A fixed pause is only for what gives no sign, such as a `wait` request that has to be
  pending.

For API and UI tests:

- **No native input.** The harness never starts a bridge with the real one. `startBridge` preloads
  `support/fake-native-input.mjs`, which gives the bridge a fake robotjs that records what it is
  asked to type or click (`inputCalls()`), and no koffi, so no window moves. A start fails if the
  preload didn't take effect. `nativeInput: 'off'` makes native input unavailable instead. In the
  UI, **Send Insert+T** is tested against the stubbed bridge.
- **A bridge or stub per test.** Nothing is shared between tests, and each stops what it started.

For UI tests:

- Call `open()` (`ui/fixtures.ts`) before clicking or typing: the server renders the page first, and
  what happens before the app has started is lost.
- Find elements by role and accessible name, as a screen reader user would.
- A test of `ui/bridge` has to pass in both projects. Read the speech log through the `speechLog` fixture: the
  mounted UI hides a live one.
- Capture is asynchronous: after the voice speaks, wait for the line before building on it.

### Screen reader tests

The rules every screen reader test follows. The details of NVDA's output and of the tests every page
has are in the [reference](#screen-reader-tests-reference).

- **The client's fixture.** The tests use the client's
  [fixture](../docs/usage/client.md#playwright-fixture) with `workers: 1`; the browser runs on the VM.
- **No trace.** The config turns Playwright's trace off, as recording one
  [changes what JAWS says](../docs/usage/writing-tests.md#avoid-flaky-runs). Playwright's UI mode always records
  one: use it to look at a test, not to judge what JAWS says.
- **`Shift` first.** Each test starts by pressing `Shift` on the VM, which releases one that an
  earlier test left held down ([#1014](https://github.com/TimoSto/screenreader-speech-capture/issues/1014)).
- **Native keys, to the VM only.** Screen reader commands are native keys: `recordKeys` with a name
  of `screenReader.keys` ([Screen reader keys](../docs/usage/client.md#screen-reader-keys)) or of `screenreader/harness/page-keys.ts`. Playwright's keyboard doesn't reach the screen reader. Keys go
  through the recording bridge. The bridge under test has no native input, so what needs **Send
  Insert+T** to be available is tested in front of the stub.
- **Record every step.** Speech has no end sign, so each step is a recording (`recordKeys`,
  `speech.record`). Open a page with `openAndListen` (`screenreader/harness/fixtures.ts`), which
  waits until the screen reader has read the page.
- **Default timings.** The fixture's steps wait 5 s for the first speech and 1.5 s of quiet
  (`speechCaptureRecordDefaults` in `playwright.screenreader.config.ts`). Give a step its own times
  only where it needs others. A step that loads a page, or a say all, takes `PAGE_LOAD`
  (`screenreader/harness/fixtures.ts`). `speech.record` has the bridge's times, so it gets its own:
  `ANNOUNCEMENT` for a change in the page that the screen reader announces by itself.
- **Don't count on the page being read after loading.** NVDA does it with its browse mode setting
  **Automatic Say All on page load**; JAWS doesn't: it says the title and a page summary ("Page has
  4 Regions, 3 headings and 3 links") and waits. So a recording of loading holds the title, and
  maybe the rest. A test that asserts on what the page says uses `openAndRead`, which opens the page
  and starts say all from the top (`keys.sayAll`); `openAndListen` is for opening a page to
  go on from there. The keys differ per screen reader: `SR_SPEECH_SCREEN_READER=nvda|jaws` (default nvda)
  picks the client's `keys` fixture ([Screen reader keys](../docs/usage/client.md#screen-reader-keys));
  JAWS's keys were tried on a VM, except for the heading levels 4 to 6
  ([which keys were tried](../packages/client/skills/references/screen-reader-keys.md)). A test that needs a key
  the screen reader has none for skips itself with `keys.supports`. What else differs:
  [NVDA and JAWS](../docs/usage/nvda-and-jaws.md).
- **A bridge under test or stub per test.** Everything that changes something happens there. On the
  recording bridge, apart from what the fixture does, tests don't start, end, clear or delete
  sessions, add no markers and save no settings.
- **Names, not role words.** Assertions on speech check accessible names. Role words depend on the
  screen reader and its language, so a role is checked through its navigation key
  ([Assert on what the page controls](../docs/usage/writing-tests.md#assert-on-what-the-page-controls)).
  NVDA first.
- **The client's matchers.** Speech is asserted on the recording or the steps, not on their `text`:
  `expect(step).toSay({ words: 'Add marker' })`, `toSayInOrder` for an order, `{ times }` for a
  count ([Asserting what was said](../docs/usage/client.md#asserting-what-was-said)). Pick the
  pattern by what has to match:
  - `{ words }` for a name or a text of the page, the default: `{ words: 'Listen' }` doesn't match
    "Listening".
  - An anchored regular expression where the place matters, such as `/^Sessions\b/` for a landmark
    key, whose speech starts with the landmark's name ([landmarks](#screen-reader-tests-reference));
    a heading of that name inside it says it later. Also for what words can't say, such as NVDA's
    "number" for "#" (`numbered` in `harness/patterns.ts`) or a line that has to be only `space`.
  - A plain string matches anywhere, also inside a word, so it isn't used for a name.
- **A walk starts somewhere visible.** A walk to an element is `walkTo(key, until)` after a visible
  start: `recordKeys(keys.top)`, a landmark or a heading key. `until` ignores case like `toSay`, so
  it takes no `/…/i`. Leave `max` out (default 20) unless the layout says the end is near, such as
  `max: 1` for the next heading
  ([Walking to a known end](../docs/usage/client.md#walking-to-a-known-end)).
- **Silence after a change.** That the screen reader says nothing is shown by a recording that waits
  for the first speech (`firstWithin`) and ends empty, after the page has shown the change: a
  recording that ends before the change says nothing about it.
- **Browse and focus mode.** A page that loads starts in browse mode. Keys the page handles itself,
  such as the rail's arrow keys, reach it only in focus mode: NVDA keeps them in browse mode. And
  `Tab` into a list, a dialog or another widget that handles the arrow keys switches NVDA to focus
  mode by itself, where browse mode keys don't work. Either way, press the keys in
  `inOtherMode(recordKeys, …)`, which switches back afterwards, also on a failure. The switch is
  only a sound, so nothing of it is asserted, and a comment at the call says which mode the keys
  need.
- **Shared helpers in the harness.** A helper that more than one spec needs, or a page object of an
  area, goes into `screenreader/harness/` (`keys.ts`, `ui.ts` or the area's file), not into a copy
  in each spec.
- **Known bugs.** A bug the tests found and that isn't fixed yet gets a test of what should happen,
  marked `test.fail()` with a link to its issue, and the other tests go around it. Once the bug is
  fixed, that test fails, and loses its mark.
- **Not only speech.** A test may also use any other Playwright locator and check, or other sources
  such as the API and config file of the bridge under test or the stub's requests, for example for
  a state, the focus or what a change did. Such a check shows that a state is set, not that the
  screen reader says it.

### Screen reader tests: reference

**NVDA's output.** Where a pattern depends on how the screen reader says something, it is NVDA's
output, recorded on the VM with the default settings. Such a pattern says so in a comment. Check it
again after an NVDA update, and give another screen reader its own. The patterns:

- **Landmarks** (`harness/page-structure.ts`). The speech of a landmark key starts with the
  landmark's name. `expectWalk` matches a press's utterances joined, so this holds when the
  landmark's utterance comes first. A landmark without a name of its own may start with its role and
  two spaces before the text it is known by.
- **Headings.** A heading key says the landmark it enters before the heading, so a heading's name is
  matched anywhere in its press. Its level is checked with the number keys (`1` to `6`), which reach
  only headings of that level.
- **Reading a whole page** (`harness/reading.ts`) allows lines that only leave a container ("out of
  list"), and takes an icon's name with or without its underscores.
- **Single letters.** The socket voice passes on nothing for a single letter that NVDA spells
  (moving by character). Only characters NVDA says as a word ("space", "at" for `@`) reach the
  bridge, so a test of reading by character asserts those.

**Reading a whole page.** The test lists the page's texts in their visual order, by hand (the
`reading` of `harness/page-structure.ts`): every name, and something of every line the screen reader
reads. Between them only the screen reader's own words may be heard. So a name read twice, an icon's
name or a line without text of the page fails it, and a new text on the page has to be added to the
list.

**Tab stops.** The test lists each page's controls by hand too (`tabStops`), with their role to find
them and NVDA's words for their state (`STATE` in `harness/page-structure.ts`, recorded on the VM).
Each press has to say the name and the listed states and no other, and move the focus to that
control, shown. Past the last control and before the first, the focus leaves the page. A recording
bridge that releases a chord's modifiers at once (before
[#689](https://github.com/TimoSto/screenreader-speech-capture/issues/689) was fixed) at times sends
`Shift+Tab` as `Tab`, and the walk back then fails on a stop it passed.

**Elements list.** The test opens NVDA's elements list (`Insert+F7`) and lists each page's links and
buttons by hand (`elements`). The states the list says come after a `;`, in NVDA's words, such as
`same page` for a link to the address shown. Each type is chosen with its key and walked with
`Down`. Every item has to have its name, states and position, and the count the list says has to be
the number written. No two names may be the same and none vague ("click here", "more"), so each
makes sense out of context. NVDA's dialog is in front, so its keys go with `expectedTarget: 'any'`,
and the test closes it with `Escape`, also after a failure.

**Narrow or zoomed window.** The test reads the whole page with say all three times: as opened, in a
360px wide viewport, and zoomed to 200% with the browser's own keys (`Control+numpadplus`, reset
with `Control+0` also after a failure). It first checks that the page is laid out narrow: below
800px, the status chips keep only their icon. Then it checks that the same words are read in the
same order. Not the same lines: NVDA breaks lines where they are on screen. The chips need running
services, so Monitor has a second test in front of the stub.

## Layout and harness

One private workspace package, so all kinds of tests share the harness and stay
out of the hexagon packages.

```
e2e/                              listed in pnpm-workspace.yaml
  package.json                    scripts api, ui, screenreader, screenreader:ui, screenreader:sample, typecheck
  tsconfig.json                   reads the client from source, so type checks need no build
  vitest.config.ts                API tests; not a project of the root vitest.config.ts
  playwright.ui.config.ts
  playwright.screenreader.config.ts
  .env.example                    the screen reader tests' variables (copy to .env.local)
  support/                        used by every kind
    process.ts                    starts a built server, waits until it is ready, stops it
    bridge-process.ts             starts the built CLI: free ports, temp config and log
    voice.ts                      fake socket voice (wire format below the tree)
    sse.ts                        reads a Server-Sent Events stream
    ui-server.ts                  starts the shipped dist/ui/index.js against a bridge URL
    stub-bridge.ts                HTTP + SSE server with scripted answers
    fake-native-input.mjs         preload: native input is recorded, none reaches the machine
    fake-robotjs.mjs              the robotjs it gives the bridge
    native-input-hooks.mjs        the module hook that swaps it in
    no-native-input.mjs           preload: native input is unavailable
    api.ts                        requests of the API, checked against the schemas
  api/
    helpers.ts                    support/api.ts and what needs Vitest
    *.test.ts
  ui/
    fixtures.ts                   the Playwright fixtures and open()
    api.ts                        support/api.ts and what needs Playwright
    bridge/*.spec.ts              real bridge, fake voice
    stubbed/fixtures.ts           a stub and a UI server in front of it
    stubbed/*.spec.ts             stubbed bridge
  screenreader/
    harness/
      fixtures.ts                 the test objects, openAndListen(), PAGE_LOAD, ANNOUNCEMENT
      environment.ts              reads the variables and .env.local
      preflight.ts                checks the setup before the first test
      page-keys.ts                the keys of the page and the browser (Tab, Enter, …)
      keys.ts                     getting around by key: tabTo, tabIn, inOtherMode, …
      ui.ts                       locators every page uses: button, dialog, status
      shell.ts, monitor.ts,       each area's page objects and helpers (the Monitor's
      settings.ts, setup.ts         dialogs, toolbar and log lines, …)
      page-structure.ts           the bodies of the tests every page has
      reading.ts                  reviews what reading a whole page said
    smoke.spec.ts                 the harness itself
    workflows.spec.ts             whole tasks from start to end
    monitor/*.spec.ts             one folder per page of the UI
    settings/*.spec.ts
    setup/*.spec.ts
    not-found/*.spec.ts           the page of an unknown address
    shell/*.spec.ts               the header and the navigation rail
```

The fake voice speaks the socket voice's
[wire format](../docs/usage/speech-capture.md#wire-format).

| To                                          | Use                                                                                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| start a bridge in an API test               | `startTestBridge({ args, env, config })` (`api/helpers.ts`)                                                 |
| run a start that exits by itself            | `runBridge` (`support/bridge-process.ts`)                                                                   |
| restart on the same files                   | `restartTestBridge` (API), the `restartBridge` fixture (UI, same HTTP port)                                 |
| end the process and read its output and log | `terminate()` and `logFile` of the bridge                                                                   |
| close the reading end of its output         | `closeOutput()` of the bridge                                                                           |
| speak                                       | `speak`, or `connectVoice` to stay connected                                                                |
| see what the bridge typed or clicked        | `inputCalls()` of the bridge                                                                                |
| get a bridge and a UI in a UI test          | the `bridge` fixture; `page` opens the UI that talks to it                                                  |
| give that bridge flags or a config file     | `test.use({ bridgeOptions: { args, config } })`                                                             |
| let Settings change that bridge's TCP port  | `bridgeOptions: { tcpPort: 'config', config: { tcp: { port } } }`, a port from `freePort`                   |
| read the speech log                         | the `speechLog` fixture                                                                                     |
| know which UI the test has                  | the `mounted` option, set by the project                                                                    |
| script what the bridge answers              | the `stub` fixture (`ui/stubbed/fixtures.ts`)                                                               |
| get the VM's browser on a UI                | `test`, `stubbedTest`, `installedTest`, `localTest` or `localStubbedTest` (`screenreader/harness/fixtures.ts`)                 |
| send a screen reader command                | `recordKeys(keys.readTitle)` (`screenReader.keys`), its `.text`                                  |
| open a page and hear it read                | `openAndListen(page, speech)` (`screenreader/harness/fixtures.ts`)                                          |
| get to an element by key                    | `tabTo`, `tabIn` (landmark, then `Tab`), `toHeading`, `follow` (`screenreader/harness/keys.ts`)             |
| leave the focus mode a list or toolbar switched to | `toBrowseMode` (`screenreader/harness/keys.ts`) |
| press keys in the other NVDA mode           | `inOtherMode` (`screenreader/harness/keys.ts`)                                                              |
| open and confirm a Monitor dialog, reach its toolbar, speak log lines | `openDialog`, `confirm`, `tabToToolbar`, `sayLine`, `linesArrive` (`screenreader/harness/monitor.ts`) |
| test a new page's title, landmarks, headings, reading and tab stops | `announcesTitle`, `walksLandmarks`, `walksHeadings`, `readsWholePage`, `walksTabStops` in `<page>/structure.spec.ts` (`screenreader/harness/page-structure.ts`) |
