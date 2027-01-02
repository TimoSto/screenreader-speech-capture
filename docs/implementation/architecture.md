# Architecture

How the code is organised. Why it is written in Node.js is in [Decisions](decisions.md#nodejs-not-go).

Flows: [capture](flows/capture.md), [SSE replay](flows/sse-replay.md), [native input](flows/input.md), [lifecycle](flows/lifecycle.md), [config](flows/config.md), [child services](flows/child-services.md), [web UI](flows/web-ui.md).

## Follow one line through the bridge

The shortest way into the code: one line the screen reader speaks, until a test sees it. Paths are
in `packages/bridge/src/` unless they name a package.

1. `adapters/in/tcp/tcp-listener.ts` reads the socket voice's bytes, `text-to-socket-parser.ts`
   cuts them into lines, and each line goes to the in-port `RecordSpeech`.
2. `application/services/speech-service.ts` implements it: it adds the time from the `Clock` port
   and calls `SpeechLog.record`.
3. `domain/speech-log.ts` gives the entry its `seq` and session, keeps it, and reports an event.
4. `application/support/speech-events.ts` hands the event to whoever follows the log
   (`composition/speech.ts` connects the two).
5. A follower is a live stream (`GET /speech/stream`, `adapters/in/http/routes/speech-routes.ts` →
   `ManageSpeech.watch`), a wait (`WaitForSpeech`) or the capture of a key press. All three use
   `application/support/follow-log.ts`. It replays the buffer and then goes on live; a capture takes
   only the live events ([Native input in the bridge](#native-input-in-the-bridge)).
6. The route turns the entry into the API's shape (`adapters/in/http/dto/speech.ts`, schema in
   `packages/shared`).
7. In `packages/client`, `adapters/out/http/` reads and checks it, and
   `application/services/speech-wait-service.ts` compares it with what the test waits for.

The same path as diagrams: [capture](flows/capture.md), [SSE replay](flows/sse-replay.md).

## Words with more than one meaning

| Word     | Meanings in the code                                                                                                                                                                                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| capture  | The product's job of recording speech from TCP (`ConnectionState`, `TrackConnections`: the listener and its connections). The speech one input caused (`CaptureInput`, `CaptureWindow`). In the client, `SpeechCapture` is the whole speech API, and the speech one step caused is a `Recording`. |
| record   | The bridge's `RecordSpeech` stores one line. The client's `record()` collects what a step causes.                                                                                                                                                                                                 |
| run      | One life of the bridge, from start to stop (`seq` and session ids keep rising across runs). One life of a child service (`ServiceRun`). A session's `run`: the label of the test run it belongs to. `RunCommand`: runs an install step.                                                           |
| service  | A use case class in `application/services/`. A child service: a program the bridge starts and supervises (the Playwright server).                                                                                                                                                 |
| contract | The HTTP API's schemas in `packages/shared`. `application/contracts/`: interfaces between the bridge's services. A contract test: one set of tests that a port's real adapter and its fake both pass.                                                                                             |

## Monorepo

pnpm monorepo:

```
packages/          the product
  bridge/          runs next to the screen reader: TCP listener, HTTP API, native input,
                   process supervisor (hexagonal)
  client/          library, CLI and Playwright fixture for tests and agents (hexagonal);
                   skills/ holds the agent skills, not part of the npm package
  ui/              web UI: a SvelteKit BFF, mounted in the bridge process (hexagonal-lite)
  shared/          the HTTP API contract (schemas and rules), used by bridge, UI and client
tools/             for development, not published
  architecture/    the lint rule for the layers, and the tests that pin the architecture rules
  docs-accessibility/  the test that checks headings, alt texts and diagram descriptions in the docs
  fake-speech/     stands in for the socket voice, so most work needs no Windows
  notices/         writes the THIRD_PARTY_NOTICES.md of the published packages
  release/         checks PR titles and derives the next versions
e2e/               tests of the built product: api/, ui/, and screenreader/ against a VM with NVDA
                   (e2e/README.md)
examples/
  playwright/      an example test project that uses the client
scripts/           setup-vm.ps1, which sets up the Windows VM
docs/              usage/ for users, implementation/ for contributors, ROADMAP.md
.claude-plugin/    the Claude Code plugin marketplace that offers packages/client/skills
.github/workflows/ CI and publishing
```

Published packages: `@screenreader-speech-capture/bridge` (the bridge, with the built UI in `dist/ui`) and
`@screenreader-speech-capture/client`. `shared` is bundled into both and isn't published on its own.
The client never imports from the bridge, so test projects don't pull in the bridge's dependencies
(such as robotjs).

## Bridge: hexagonal (ports & adapters)

```mermaid
flowchart LR
    accTitle: The bridge's hexagonal architecture
    accDescr: Driving adapters (TCP, HTTP, CLI) call the application core, whose use cases and ports build on the domain. The HTTP adapter hands /playwright to the service proxy, which leads to the child services, and other paths to the web UI, which calls the API over loopback. The driven adapters (config file, processes and Playwright, robotjs, win32, disabled input fallbacks, log, clock, terminal) implement the core's ports.
    subgraph IN["Driving adapters"]
        TCP["in/tcp<br/>socket listener + parser"]
        HTTP["in/http<br/>REST + SSE, hosts the port"]
        PROXY["in/service-proxy<br/>Playwright pass-through"]
        WEBUI["in/web-ui<br/>SvelteKit app (BFF)"]
        CLI["in/cli<br/>flags / env"]
    end

    subgraph CORE["Application core"]
        APP["application<br/>use cases + ports"]
        DOM["domain<br/>SpeechLog, SpeechEntry, Session, Config, KeyChord"]
        APP --> DOM
    end

    subgraph OUT["Driven adapters"]
        CFG["out/fs-config<br/>config.json"]
        SUP["out/process, out/playwright<br/>child processes + installs"]
        ROBOT["out/robotjs<br/>InputInjector"]
        WIN["out/win32<br/>WindowSystem (koffi)"]
        OFF["out/input<br/>disabled fallbacks"]
        LOG["out/log<br/>bridge log"]
        CLK["out/clock"]
        TERM["out/terminal<br/>OperatorPrompt (console)"]
    end

    Voice["socket voice"] --> TCP
    Client["HTTP clients / browsers"] --> HTTP
    User["command line"] --> CLI
    HTTP -- "/playwright" --> PROXY
    HTTP -- "other paths" --> WEBUI
    WEBUI -- "API over loopback" --> HTTP
    PROXY --> Children["child services<br/>(loopback)"]

    TCP --> APP
    HTTP --> APP
    CLI --> APP
    PROXY -. "ServiceReachability, wired in composition" .-> APP

    LOG -. implements port .-> APP
    CFG -. implements port .-> APP
    SUP -. implements port .-> APP
    ROBOT -. implements port .-> APP
    WIN -. implements port .-> APP
    OFF -. implements port .-> APP
    CLK -. implements port .-> APP
    TERM -. implements port .-> APP

    TERM --> Operator["person at the console<br/>(a TCP port that can't be used)"]
```

The folders of `packages/bridge/src/`, and what belongs in each. What a single class does is in its
doc comment.

| Folder                       | What belongs there                                                                                                                                                                                                                                                                                        |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domain/`                    | The model and its rules, without I/O: the speech log with its buffer and sessions (`SpeechLog`), the config and its checks, the state of a child service's run (`ServiceRun`), when a capture or wait ends, key names, errors (`AppError`).                                                               |
| `application/ports/in/`      | What the bridge can be asked to do, one interface per use case (`ManageSpeech`, `SendNativeInput`), and the types that go with it. A port names no out-port.                                                                                                                                              |
| `application/ports/out/`     | What the application needs from outside: clock, config store, processes, input, windows, listeners, logger.                                                                                                                                                                                               |
| `application/services/`      | The use cases. They depend on the domain, the ports, `contracts/` and `support/`.                                                                                                                                                                                                                         |
| `application/contracts/`     | Interfaces only services use, which ports and adapters may not import ([decision](decisions.md#contracts-between-services-live-in-applicationcontracts-not-in-the-ports)).                                                                                                                                |
| `application/support/`       | Helpers several services share, such as `followLog` (buffer replay, then live, without a gap) and `SpeechEvents` ([decision](decisions.md#speech-events-are-part-of-the-core)).                                                                                                                           |
| `adapters/in/tcp/`           | The socket voice: listener and wire-format parsers.                                                                                                                                                                                                                                                       |
| `adapters/in/http/`          | The API and the host of the port: `routes/` (one file per resource), `dto/` (domain to API mappers), `sse/` (open streams). Other paths go to a `PassThrough` or `UiHandler`, the only files other driving adapters may import ([decision](decisions.md#the-http-server-hosts-the-proxy-and-the-web-ui)). |
| `adapters/in/service-proxy/` | Passes `/playwright` through to the Playwright server.                                                                                                                                                                                                                                 |
| `adapters/in/web-ui/`        | Loads the built web UI (`dist/ui`) and hands it its requests.                                                                                                                                                                                                                                             |
| `adapters/in/cli/`           | Flags and environment variables, and the process's signals and exit code.                                                                                                                                                                                                                                 |
| `adapters/out/`              | One folder per technology or outside thing: `fs-config`, `process`, `playwright`, `robotjs`, `win32`, `input` (the disabled fallbacks), `log`, `clock`, `terminal`, `platform` (file locations, host names), `net`.                                                                                |
| `adapters/common/`           | What several adapters agree on and the application doesn't use: `listen`, `ServiceLaunch` and `RunCommand`, loading optional modules, quieting a child's output, the extended keys.                                                                                                                |
| `composition/`, `main.ts`    | The composition root, the only place that knows concrete adapters. `bridge.ts` is the startup sequence, with one builder file per step. It constructs and connects; rules belong in the services. `main.ts` is the in-process entry for the CLI and the tests.                                            |
| `bin/`                       | The executable: hands `main.ts` and the process to the CLI adapter.                                                                                                                                                                                                                                       |

The bridge has two lifecycle pieces, on different sides of the hexagon. `BridgeLifecycleService`
owns what starting and stopping the bridge means (the order, the state, one shutdown). It moves the
state on in the domain's `LifecycleState`, which `StatusService` reads, so the status doesn't need
the lifecycle. For the facts of the `ReadyReport`, the lifecycle reads `GetStatus` once and adds the
startup settings and what starting the `HttpListener` returned: the port and the web UI's state.
`adapters/in/cli/lifecycle.ts` is about the process: it turns OS signals and crashes into a call of
`stop()`, puts a time limit on it and picks the exit code. `adapters/in/cli/run.ts` drives it: argv
and environment to `--help`, `--save-config` or a start, and errors to exit codes.

**The child service.** From the config to a running process, each class adds one thing:

| Piece                                              | What it does                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------ |
| `ServiceLaunch` (`adapters/common/process`)        | How one program is installed and started                                 |
| `ProcessRunner` (`adapters/out/process`)           | Runs any such program: spawn, probe its port, end its process tree       |
| `ServiceRun` (`domain/child-service.ts`)           | The rules of one run: which state follows a start, a crash or a stop     |
| `SupervisedService`                                | One child service: acts on those rules with the runner and the clock     |
| `PlaywrightService`                                | Whether the server starts, its pid, and whether it can be reached        |

`composition/playwright.ts` puts them together; [the flows](flows/child-services.md) show them at
work.

**Dependency rule:** `adapters → application → domain`. The domain imports only `shared`, the application
imports only the domain, `shared` and its own ports, and the adapters implement or call the ports. Of
`shared`, domain and application get only `shared/rules` (limits and rules, no DTOs or schemas;
[decision](decisions.md#the-core-uses-the-contracts-rules-not-its-wire-format)). Only the
composition root (`main.ts` + `composition/` in the bridge, `main.ts` in the client) knows the
concrete adapters (the client's other entry points, `playwright.ts` and `bin/cli.ts`, wire their
[driving adapter](#client-hexagonal) to what `main.ts` exports). Adapters don't import the concrete services, the composition root or
each other (`in` ↔ `out`); the executables in `bin/` sit outside the adapters and call `main.ts`.
A driven adapter imports its own folder, `adapters/common` and the out-ports (never the in-ports: a
type both need lives in the domain), but no other driven adapter. What two of them agree on and the
application doesn't use (`RunCommand`, `ServiceLaunch`) is in `adapters/common`, not a port. Of the out-ports, `adapters/common` imports only `logger` and `listener`. A driving adapter imports its own folder and, of the other driving adapters,
only the HTTP server's interfaces for what it hosts (`http/pass-through.ts`, `http/ui-handler.ts`):
the proxy and the web UI depend on their host, never the reverse. In the client, a driving adapter imports
the in-ports only, never an out-port, so no command or fixture can reach the bridge past the
services; the bridge's driving adapters also use the out-ports `logger`, `clock` and `listener` (the servers implement it), and no
other.

ESLint enforces all of this, in `eslint.config.js`, with three rules:

- **`architecture/layers`** (`tools/architecture/src/layers-rule.js`) checks the imports of a
  package's own files. It resolves every relative and `#lib` import to a path and allows only the
  folders listed for the file's layer, so no spelling of a path gets around it. A path that leaves
  the package is an error (other packages are imported by name). A file in a folder that no layer
  names may import none of its package's files: a new folder must be given a layer first
  ([decision](decisions.md#layers-are-an-allowlist-of-folders-checked-on-resolved-paths)).
  `require('…')` and a type-level `import('…')` (`type X = import('…').Y`) are checked like an
  import: a type dependency points across the layers as much as a value one.
- **`architecture/no-cycle`** (`tools/architecture/src/cycle-rule.js`) forbids import cycles
  between the files of a package. In a cycle, which module runs first depends on which is
  imported first, so a value can be read before it is set. Only value imports count: type
  imports are erased, and `import()` runs after the modules are set up. Services may import each
  other, so this rule is what keeps them from depending on each other in a circle.
- **`no-restricted-imports`** checks package names. In the domain and the application only
  `shared/rules` is allowed: no Node built-in with or without the `node:` prefix, no npm package.
  The bridge and the client don't import each other. This holds for production code: a package's
  tests may wire both sides, as the client's run against a real bridge.

The domain and the application also may not use the timer globals, `Date.now()` / `new Date()` /
`Date()`, `AbortSignal.timeout`, `Math.random`, `import()`, `import.meta`, or the I/O globals
(`process`, `fetch`, `performance`, `console`, `crypto`, `Buffer`, `global`, `globalThis`, …).
Time and timers come through the `Clock` port, and randomness is passed in by the composition root,
so tests can replace them. `shared/rules` is held to the same rules, since both cores import it.
The bridge's composition root (`composition/`, `main.ts`) may not use `import()`, `process` (also
not by importing `node:process`), `global` or `globalThis`, and may not import `node:os`. It only wires: what depends on the
machine or the process, such as loading a native module or asking whether the console is a
terminal, is decided in an adapter, where it has tests. `import.meta` is allowed there, to find the
shipped UI.

`shared` stays browser-safe (no Node built-ins) except `platform-paths`, `config-file` and `openapi/`.
`tools/architecture/src/architecture.test.ts` lints snippets as files of each layer and checks
that every rule still fires: a rule that stops matching would otherwise look like one that holds.

A type that both in-ports and out-ports need lives in the domain (the bridge's `BoundPorts`), so
neither folder imports the other; `architecture/layers` enforces it in bridge and client. An interface that only services use is in `application/contracts`, which ports and adapters may
not import (`InputCaptureService` drives `NativeInputService` through `HookedNativeInput`, not
through the `SendNativeInput` in-port). A contract is for what adapters must not get. If an in-port
already offers what a service needs, the service uses that (`BridgeLifecycleService` and `GetStatus`).

**Extending:**

- A different socket-voice wire format is a new parser in `adapters/in/tcp/`, selected by a new
  `tcp.format` setting.
- Persistent storage (for example SQLite) would add a driven port that the services write each
  `SpeechLog` change to, with the log staying the owner of the rules
  ([decisions](decisions.md#the-speech-log-owns-the-buffer-and-session-rules)).
- A different screen reader capture (for example an NVDA add-on instead of SAPI) is not just a new
  driving adapter calling `RecordSpeech` and `TrackConnections`: the status and the config have one
  `tcp` listener, and `source` allows only `'tcp'`. The status would have to change first
  ([decision](decisions.md#the-socket-voice-stays-the-only-capture-source)).
- A different input method (for example direct `SendInput` through FFI, or the hypervisor's
  keyboard API) is a new `InputInjector`.

### Native input in the bridge

The bridge is bundled into one `cli.mjs`, and CI and development run on Linux, so robotjs must not
be required to build or start it:

- The `InputInjector` out-port (`keyDown`, `keyUp`, `keyTap`, `click`) has two adapters:
  `RobotjsInputInjector` and a `DisabledInputInjector`, whose `availability` says that input is off
  and why ("@jitsi/robotjs could not be loaded (…)"). `NativeInputService` refuses a request then
  (`input-disabled`), before it is queued, and `WindowFocusService` does the same for
  `WindowSystem.availability`. `NativeInputService` builds a chord from the primitives:
  modifiers down, key tap, 250 ms (`MODIFIER_HOLD_MS`,
  [decisions](decisions.md#modifiers-are-held-for-250-ms), not cut short by a hang-up), modifiers up,
  and up again after 50 ms (`MODIFIER_RERELEASE_MS`,
  [decisions](decisions.md#modifiers-are-released-twice)).
  A modifier pressed on its own gets the second release too.
  Every held modifier is released, also when the key or another release fails.
- `@jitsi/robotjs` is an **optional dependency** (external in the bundle because it is listed in
  `optionalDependencies`), loaded with a dynamic `import()` in `out/robotjs/load-robotjs.ts`. If loading
  fails, the adapter logs why and the composition root picks the disabled injector. Tests pass an injector through
  `Replacements.inputInjector`. pnpm doesn't run its install script (`allowBuilds` in
  `pnpm-workspace.yaml`): the prebuilt binaries ship in the package.
- Key-name parsing (`KeyChord`) lives in the domain and knows no robotjs names. The adapter maps
  them, so another `InputInjector` can replace it.
- Numpad Enter and Divide need the extended-key flag, which robotjs doesn't set for them. The
  robotjs adapter hands these two to an `ExtendedKeyboard` (`out/win32`, `keybd_event` through
  koffi, only on Windows). Without one, `unsupportedReason` makes `NativeInputService` refuse such a
  request before any key is sent.
- Input is serialized in one queue (`InputQueue`, shared with the window focus), so a click and a key chord from two requests can't interleave.
- `NativeInputService` and `WindowFocusService` append the
  [input markers](../usage/native-input.md#markers-in-the-speech-log) to the `SpeechLog`
  (`addInputMarker` in `application/support`), the former before `onSend`.
- `InputCaptureService` (the `CaptureInput` port, a request with `capture`) drives
  `NativeInputService` through the `HookedNativeInput` contract, with three hooks: `beforeQueue`
  (after the request was checked, before it joins the queue) waits for `settleMs` of silence if
  asked; inside the queue, `beforeInject` waits again for speech that came meanwhile, for
  `settleHoldMs` at most, and `onSend` reads the start `seq` right before the input goes
  out and starts to collect the speech from `SpeechEvents`
  ([decision](decisions.md#captures-of-native-input-run-on-the-bridge)). Once the input is sent,
  `followUntil` takes over on the live events, without a replay. The domain's `CaptureWindow` holds
  the speech and times the silence from the entries' `receivedTick` (the `Clock`'s monotonic time),
  at the earliest from when the last key was sent.
- `NativeInputService` reads the foreground window from the `WindowSystem` out-port in that queue,
  after `beforeInject` and before the first chord, and answers with it. A failed read is logged and
  left out: it never fails the input
  ([Which window received the input](../usage/native-input.md#which-window-received-the-input)).
  For keys with an expected target it instead checks before every chord that the window's process
  is in the target supervisor's process tree (the `ProcessTree` out-port; the verdict is the pure
  `checkTarget` in `domain/native-input.ts`), and refuses with `WRONG_WINDOW`, also on a failed
  read ([decision](decisions.md#keys-can-require-a-browser-not-a-window)). The targets are shared
  with `WindowFocusService` (`BROWSER_TARGETS`, `parseTarget` in `domain/native-input.ts`).
- `WindowFocusService` (`POST /input/focus`) picks the window and holds the rules: the target
  supervisor's `pid()`, the windows of that process tree, the title marker and its wait. The
  `WindowSystem` out-port only reports facts (top-level windows front to back, the foreground
  window; a window is named by a branded `WindowId`) and brings a window to the front, and the
  `ProcessTree` out-port reports the process tree. `Win32ProcessTree` builds the tree and `Win32WindowSystem` does the Alt tap /
  `AttachThreadInput` sequence on a small `Win32` interface; `win32-bindings.ts` binds that to
  koffi (an optional dependency like robotjs, loaded by `out/win32/load-win32.ts`, only on
  Windows) and is the only part CI can't run. The focus runs in the input queue (`InputQueue`)
  ([decision](decisions.md#the-bridge-focuses-browser-windows-it-started)).

## Client: hexagonal

The client uses the bridge's layout and the same ESLint rules (see the dependency rule above). The
CLI and the Playwright fixture are **driving adapters on the same in-ports as the library**, so they
can't drift from it (see [Test client](../usage/client.md)).

```mermaid
flowchart LR
    accTitle: The client's hexagonal architecture
    accDescr: The shell or an agent uses the CLI adapter, Playwright tests use the fixture adapter, and both call the application core. Library users call the core directly. The driven adapters for HTTP, the config file and the clock implement its ports, and the HTTP adapter calls the bridge's API.
    subgraph IN["Driving adapters"]
        CLI["in/cli<br/>argv → stdout + exit code"]
        PW["in/playwright<br/>test fixture"]
    end

    subgraph CORE["Application core"]
        APP["application<br/>use cases + ports"]
        DOM["domain<br/>speech entries, sessions, SpeechCursor, text matching, config, errors"]
        APP --> DOM
    end

    subgraph OUT["Driven adapters"]
        HTTP["out/http<br/>BridgeApi on fetch + SSE"]
        CFG["out/fs-config<br/>client.json"]
        CLK["out/clock<br/>system clock"]
    end

    Shell["shell / agent"] --> CLI
    Tests["Playwright tests"] --> PW
    Lib["library users"] --> APP

    CLI --> APP
    PW --> APP

    HTTP -. implements port .-> APP
    CFG -. implements port .-> APP
    CLK -. implements port .-> APP

    HTTP --> Bridge["bridge HTTP API"]
```

```
packages/client/src/
  domain/              bridge URL validation + precedence, config keys, output format, speech
                       entry and session model, positions in the speech and the restart rule,
                       session ownership, bridge status, feed events, text matching +
                       normalize, API version compatibility, capture defaults, the silence
                       window and verdict (waitForSilence, record), window geometry → click
                       point, errors
  application/
    ports/in/          ManageClientConfig, SpeechCapture (the library's functions), NativeInput,
                       KeyWalks (main.ts hands it to the fixture and the CLI's walk) and TestSessions
                       (to the fixture only); neither is part of the library's API
    ports/out/         ClientConfigStore, BridgeApi (with its request and answer types), Clock
    services/          ClientConfigService, SpeechCaptureService (transcript, sessions, markers,
                       cursor, readiness; forwards the waits), SpeechWaitService (waits and
                       recordings), NativeInputService (keys, clicks, captures, focus),
                       KeyWalkService (key walks: walkKeys, walkTo, expectWalk; sayAtFocus),
                       TestSessionService (a test's session and the focus before it),
                       SpeechReader (reads of the buffer), follow-speech (the live feed with
                       a timer, for the waits), live feed (onSpeech)
  adapters/
    in/cli/            argv → in-ports → stdout + exit code; parsing and output only
    in/library/        SpeechCaptureFacade: the library's methods, forwarded to the in-ports
    in/playwright/     the fixture (`./playwright` subpath; fixture.ts): what TestSessions takes
                       from TestInfo, key guard, reporting; the walks run on KeyWalks, with the
                       focused element from focused-element.ts and a report step per press
    out/fs-config/     client.json in %APPDATA% / ~/.config, atomic writes
    out/http/          BridgeApi on fetch: FetchBridgeApi (a method per use of an endpoint) on
                       bridge-transport (one request: time limit, cancelling, the API version
                       header check, errors), http-error (what an error answer means),
                       speech-stream + sse-parser (one connection to the live feed),
                       resilient-feed (the port's feed: reconnect, backoff, Last-Event-ID),
                       feed-errors (which errors end the feed instead),
                       mappers (DTO ↔ domain)
    out/clock/         system clock
  main.ts              composition root: createClientConfig(env) and SpeechCaptureClient, the only
                       place that knows the driven adapters
  index.ts             public API: re-exports from main.ts, in-port types and domain types
  playwright.ts        entry point of `./playwright`: wires main.ts into the fixture
                       (adapters/in/playwright)
  bin/cli.ts           executable: wires main.ts into the CLI adapter (adapters/in/cli)
```

The three entry points (`main.ts`, `playwright.ts`, `bin/cli.ts`) read the environment, each what it
needs; what a variable means (the client's name, the run label) is a rule in `domain/`.

`domain/` holds what the domain uses or the in-ports take or return; the types that only carry a
call across a driven port are the port's ([decision](decisions.md#the-clients-ports-own-their-messages)).

Unlike the bridge, the client is also used as a library, so the in-port interfaces are its public
types (users can fake them in their own tests). `SpeechCapture` extends one smaller interface per
concern ([Library](../usage/client-api.md#library)). Users don't call `main.ts` functions explicitly
for the speech client: the public `SpeechCaptureClient` class in `main.ts` builds the services with
the default adapters, so `new SpeechCaptureClient()` just works. Its methods come from
`SpeechCaptureFacade` (`adapters/in/library/`), a driving adapter that forwards to the services
instead of extending them, so their internals never become public types.

### Native input in the client

Native input gets its own in-port, `NativeInput` (`click(point)`, `pressKeys(keys)`,
`setFocus(page)`, `focusBrowser(target)`), instead of growing `SpeechCapture`: it has a different availability (Windows
only, `INPUT_DISABLED`), and users' fakes of `SpeechCapture` shouldn't grow with it. `click` and `pressKeys` work
in **screen coordinates**. `setFocus` takes a structural `FocusablePage` (`evaluate(expression)`,
which a Playwright `Page` satisfies) and an optional `FocusTarget` (`boundingBox()`, a `Locator`), so
`@playwright/test` never becomes a type dependency of the core. `SpeechCaptureClient` implements both
ports (the speech one and this one) and forwards to two services that share one `FetchBridgeApi`,
which checks the API version of every answer
([decision](decisions.md#the-client-checks-the-api-version-on-every-answer)).

The fixture (the `./playwright` subpath, a driving adapter) calls `NativeInput.setFocus`, which
first asks the bridge
to bring the window forward (it finds the window by a title marker). Where it can't, it reads the window
geometry from the page (see [Native input](../usage/native-input.md)) and clicks: the title bar, a
target element, or, with `reload` (the fixture), the corner of the page content, after which it
reloads. That is all in `NativeInputService.setFocus`; the fixture only calls it. The CLI's `focus --geometry`, for a browser without a page,
is a `click` or `recordClick` on the point its adapter computes from the geometry. Pure domain
functions (`clickPoint(geometry, target?)`, `contentCornerPoint`) do the math, and
`sessionOwnership` judges whose session is current when a test ends (the fixture words the report),
so both are unit-tested without a browser or Playwright.
`SpeechCaptureFacade` forwards each method by hand to one of the two services, so its public type
is exactly the two ports.

## The web UI: a SvelteKit BFF

`packages/ui` is a SvelteKit app built with `adapter-node` that acts as a **backend for the frontend**:
the browser talks only to the UI's server code, and that code calls the bridge's public HTTP API as
the real backend ([decision](decisions.md#the-web-ui-is-a-sveltekit-bff-inside-the-bridge-process)).

```
packages/ui/src/
  hooks.server.ts  per request: `locals.local` (opened on the bridge's machine) and `locals.bridge` (the BridgeApi)
  lib/server/      the BFF's only way to the bridge: bridge-api.ts (fetch + schema check of every answer),
                   handed to routes and loads as `locals.bridge`
  lib/core/        pure: sessions, speech (the `SpeechFeed` port, row cap, heading and time formats),
                   routes.ts (what each of the UI's own routes answers)
  lib/adapters/    fetch / EventSource / localStorage / cookies: SseSpeechFeed, HttpSessionsApi, ...
  lib/stores/      Svelte runes stores built on the ports (speech, sessions, status, theme, ...)
  lib/components/  SpeechLog, SessionsPane, ... (one folder each, with a `*.svelte.test.ts`)
  routes/          pages and their `+page.server.ts` / `+layout.server.ts` load functions
```

The pages use a hexagon-lite layout ([M5](../ROADMAP.md#m5-web-ui-)): `lib/core` (the
model and the ports: `SpeechFeed`, `SpeechApi`, `SpeechProbe`, `SessionsApi`, `StatusApi`, `ConfigApi`, `KeysApi`,
`ThemeStorage`, `SessionsPaneStorage`, `Clipboard`), `lib/adapters` (their HTTP, SSE and browser
implementations), `lib/stores` (the use cases and their state), `lib/components` and one
composition file (`lib/composition.ts`) that wires adapters into stores, so components never call
`fetch` and can be tested against fake adapters. The root layout creates the stores
(`provideAppStores`) and components read them from the Svelte context (`appStores()` in
`lib/app-context.ts`, which names the stores but imports no adapter; only the root layout imports
the composition). They are
not module-level singletons: on the server every request renders its own app, and a shared store
would show one viewer's state to another. The adapters call the UI's own routes through one helper
(`lib/adapters/route-request.ts`) and don't check the answers against the schemas again: the BFF
checked every bridge answer, and only the UI calls `/ui/api/*`. Route and adapter share the answer's
type through `RouteAnswers` (`lib/core/routes.ts`). The SSE entries are the exception,
because the stream relay passes them on unchecked.

ESLint enforces the layers (`uiLayers` in `eslint.config.js`, with the same `architecture/layers`
rule as bridge and client, see the dependency rule above; `*.test.ts` is exempt). Every UI file
also keeps the rule that `packages/ui` never imports bridge or client code (and the bridge never
imports the UI). `lib/core` takes the DTO types from `shared` and its values from `shared/rules`.

| Layer                                                                  | May import                               | Must not                                                                                                                                                |
| ---------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/core`                                                             | itself, `shared` (types), `shared/rules` | packages, Svelte/SvelteKit, other layers; `fetch`, `EventSource`, browser globals, timers, `Date.now()`, `new Date()`, `console`                        |
| `lib/adapters`                                                         | core, packages                           | stores, components, routes, `lib/server`                                                                                                                |
| `lib/stores`                                                           | core, Svelte                             | adapters (injected), components, `lib/server`, SvelteKit, Node; `fetch`, `EventSource`, `localStorage`, `document`, `window`, `globalThis` and the like |
| `lib/components`, `routes/**/*.svelte`, `+page.ts`, `+layout.ts`       | stores, core, `lib/app-context.ts`       | adapters, `lib/server`, Node, components also `routes`; the same globals, but `document` is allowed                                                     |
| `routes/+layout.svelte`                                                | the same, and `lib/composition.ts`       | adapters, `lib/server`; the same I/O globals                                                                                                            |
| `lib/server`, `*.server.ts`, `+server.ts`, `hooks.server.ts` (the BFF) | core, `shared`, SvelteKit                | stores, components, adapters; `fetch` (only `locals.bridge` calls the bridge)                                                                           |

### The speech table's data path

The browser never talks to the bridge. `SseSpeechFeed` (adapter) implements the `SpeechFeed` port for
the speech store, which the monitor page re-opens whenever the selected scope changes:

- **Live scope** (the current session or `none`): an `EventSource` on `/ui/api/speech/stream?session=…&since=0`.
  The route in `routes/api/speech/stream/+server.ts` calls `BridgeApi.openSpeechStream` and returns
  the bridge's body unchanged (`text/event-stream`), so every event and the bridge's `Last-Event-ID`
  replay reach the browser. `EventSource` can't set a header on its first request, so `?since=` is
  sent upstream as `Last-Event-ID` (`0` replays the whole buffer of that scope). The header the browser
  sends on its own reconnects wins over the query. The upstream request is aborted with the browser's.
  The adapter passes the entries on in batches (`BATCH_MS`), as every change lays out the whole
  table: a replay shown entry by entry froze the tab.
- **Ended session**: `GET /ui/api/speech?session=<id>&since=<seq>&limit=1000` (`BridgeApi.speech`),
  repeated while `hasMore`. No stream, because nothing new can arrive.
- The store drops an entry whose `seq` is not above the last one shown (replays after a reconnect),
  and keeps the newest `MAX_ROWS` rows. Whether a scope is live is decided when it opens. When a
  session ends while it is shown, the page calls the store's `finish`: it closes the stream and reads
  what came after the last row as for an ended session, so the log becomes an ended one and keeps its rows.
- **Add marker**: `HttpSpeechApi` (the `SpeechApi` port) posts `{ label }` to `/ui/api/markers`, which
  calls `BridgeApi.addMarker` (`POST /api/v1/markers`). Nothing is added to the table locally: the
  entry comes back through the feed.

- **Clear speech**: `HttpSpeechApi.clear` sends `DELETE /ui/api/speech?session=<id|none>`, which calls
  `BridgeApi.clearSpeech` (`DELETE /api/v1/speech?session=<id|none>`). `canClearSpeech` shows the button
  for the live scopes only. Nothing is removed locally: the scope's SSE feed gets the bridge's scoped
  `clear` event and empties the table; the page then re-reads the sessions list for the counts.
- **Bridge settings**: `readConfigState` (`lib/server`) reads `{ active, saved, overrides }` with three
  bridge calls (`BridgeApi.config('active'|'saved')`, `configOverrides`). The Settings page's load calls it
  and the page seeds the config store while rendering, so the server's HTML has the settings. In the
  browser, `HttpConfigApi` (the `ConfigApi` port) re-reads it through `GET /ui/api/config` (after a save,
  or if the load failed) and saves with `PUT /ui/api/config` (`BridgeApi.updateConfig`, `PUT /api/v1/config`).
  A refused setting keeps the bridge's `details.field` as `error.field` (`App.Error`), which the adapter turns
  into a `SettingRejected`. The config store keeps the state and `pending` (`pendingFields`: the saved
  settings that differ from what runs); the page and its setting components only show it.
  Each setting is data in `lib/core/settings.ts` (label, texts, how its value is shown and read), and
  `buildPatch` makes a patch of the changed ones only. `SettingsForm` is the form of one section (drafts,
  save) and renders each setting with `SettingField` (a text field, a select, a `CheckboxField`, or a read-only row if a flag sets it). `RestartSummary`
  lists what waits for a restart (`waitingForRestart`).
- **Sessions list**: the monitor page's load reads it (`BridgeApi.sessions`), and the page seeds the
  sessions store with it while rendering, so the server's HTML has the list. `HttpSessionsApi.list`
  re-reads it through `GET /ui/api/sessions` (every 3 s, and after a start, end or delete). The load
  also reads the cookie that says whether the pane is collapsed, so the HTML has the pane as it stays.
  Both answers carry the time on the bridge's machine (`readSessionsState`): durations and the tint of
  new rows follow that clock (`bridgeNow`), as the browser's can differ from it.
- **Failures**: a load goes without what the bridge didn't give it (`orNull`), and the page says so; a
  bug in the UI fails the page and is logged. `BridgeApi` warns in the bridge log when the bridge is not
  reachable or an answer doesn't match its schema (the endpoint and the field, never the value),
  at most once a minute each (`warnSparingly`).
- **Monitor actions**: what the page does around a session start, end, clear or delete (which
  scope it shows next, reading the list again) is `createMonitor` (`lib/stores/monitor.svelte.ts`);
  the page passes it the navigation.
- **Delete session**: `HttpSessionsApi.delete` sends `DELETE /ui/api/sessions/<id>`, which calls
  `BridgeApi.deleteSession` (`DELETE /api/v1/sessions?session=<id>`). `canDeleteSession` shows the
  button only for an ended session; the monitor picks the next scope with `scopeAfterDelete` before
  the list is read again.
- **Setup check**: `deriveCheckRows` (`lib/core/setup.ts`) turns the status into the page's rows, and
  `docsUrl` builds their links. The speech test is the voice check store. To **Listen** it reads the
  status for the newest `seq` and follows every scope's speech from there (`SseSpeechFeed.listen`,
  the `SpeechProbe` port: the stream relay without `session`). To send keys it makes one call,
  `HttpKeysApi.pressAndCapture` (`POST /ui/api/input/keys`, `BridgeApi.captureKeys`,
  `POST /api/v1/input/keys` with `capture`), so the bridge's
  [capture](../usage/native-input.md#capturing-the-speech-an-input-causes) decides what the keys
  caused. A new run or leaving the page ends the stream or aborts the request
  ([flow](flows/web-ui.md#the-setup-check)).
- **Setup instructions**: `lib/core/instructions.ts` builds the commands from the status (`tcp`, the
  services), the page's address and `http` of the active config (the server load of
  `/ui/setup/instructions`). The two Setup tabs are routes under one layout; `TabBar` links them.
  `CommandBlock` copies through the `Clipboard` port: `BrowserClipboard` uses `navigator.clipboard`
  and, outside a secure context (plain HTTP from another machine), a selected text area
  ([decision](decisions.md#the-setup-page-repeats-the-short-setup-steps)).

### Serving the UI

The app lives under the base path `/ui` (`paths.base` in `packages/ui/vite.config.ts`): `/ui/` is the Monitor page, `/ui/settings`, `/ui/setup` and `/ui/setup/instructions` the others, the BFF's routes under `/ui/api/` (`status`, `sessions`, `sessions/<id>`, `speech`, `speech/stream`, `markers`, `input/keys`, `config`). Every route reads a scope the same way: `parseScope` (`lib/core/sessions.ts`)
accepts a session id or `none`. `scopeParam` (`lib/server/scope.ts`) applies it to `?session=` and
answers 400 for anything else, and the `id` matcher does the same for
`sessions/<id>` (`src/params.ts`, typed as a number), where an invalid id is a 404. The bridge's UI handler redirects the bare `/` to `/ui/`. Code builds URLs with `resolve()` from `$app/paths`.

The build of `packages/ui` (`build/`, with `handler.js`) is copied to `packages/bridge/dist/ui` by
the bridge's build (the `build:done` hook in `packages/bridge/tsdown.config.ts`; the bridge depends
on the UI in the workspace, so `pnpm build` builds the UI first) and ships in the package's `files`.
The copy leaves out the source maps, the server build's fonts (only the client's are served) and the
Vite licence reports ([Third-party notices](development.md#third-party-notices)). It has no runtime
dependencies: all UI dependencies are dev dependencies, so `adapter-node` bundles them.

At start `createUiMount` (`adapters/in/web-ui/ui-mount.ts`) checks for `ui/handler.js` next to the
bundled `cli.mjs`. If it is there, the composition root passes its `UiHandler` to `HttpServer`; if not
(running from source, as in tests), there is no UI and the paths answer `404`. `HttpServer` sends a request to the UI when it is
not the API (`/api/v1…`) and no proxied service (`/playwright`) claims it. The
Host and origin checks run first, so they cover the UI too. The API `Router` is unchanged.

Once the server listens, `HttpWithUi` (`adapters/in/web-ui/http-with-ui.ts`) calls `mount` with the
bound port (it can be `0` in tests). The bridge then sets `SR_BRIDGE_API_URL` to its own
loopback address and loads `handler.js` (SvelteKit reads its environment when it loads). Until then a
request waits; if loading fails, the error is logged and the UI answers `503` while the API keeps
working. The ready summary then shows the web UI as failed. Before loading, it also puts its `[web-ui]` logger on `globalThis` under
`Symbol.for('screenreader-speech-capture.ui-logger')` (`UI_LOGGER_KEY`). The UI's `serverLog()`
(`lib/server/log.ts`) writes to it, and `handleError` in `hooks.server.ts` logs every unexpected
error there, so those lines reach the log file and never block on the console. Without a bridge
(`pnpm dev:ui`) it falls back to the console. The BFF reads the variable through `$app/env/private` (declared and checked in `src/env.ts`) and falls back to `http://127.0.0.1:5151`, so
`pnpm dev:ui` (the Vite dev server) works next to `pnpm dev`. See the
[flow](flows/web-ui.md).
The variable's name, the local header, the protocol header, the UI's data paths and the logger key are in
`packages/shared/src/ui-host.ts`, which both sides import. The child services don't inherit the
variables the mount sets (`UI_ENV_NAMES` there).

## The layers of the three packages

| Role                               | Bridge                    | Client                              | UI                                        |
| ---------------------------------- | ------------------------- | ----------------------------------- | ----------------------------------------- |
| Pure model                         | `domain/`                 | `domain/`                           | `lib/core/`                               |
| Ports                              | `application/ports/`      | `application/ports/`                | the interfaces in `lib/core/`             |
| Use cases and state                | `application/services/`   | `application/services/`             | `lib/stores/`                             |
| Interfaces between services        | `application/contracts/`  | none                                | none                                      |
| Helpers of the use cases           | `application/support/`    | in `application/services/`          | none                                      |
| Driving side                       | `adapters/in/`            | `adapters/in/`                      | `lib/components/`, the pages in `routes/` |
| Driven side                        | `adapters/out/`           | `adapters/out/`                     | `lib/adapters/`                           |
| Helpers of both adapter sides      | `adapters/common/`        | none                                | none                                      |
| Wiring                             | `main.ts`, `composition/` | `main.ts`                           | `lib/composition.ts`                      |
| Entry points                       | `bin/`                    | `bin/`, `index.ts`, `playwright.ts` | `routes/+layout.svelte`                   |
| Server side of the browser's calls | none                      | none                                | `lib/server/`, `+server.ts`               |

"Shared" means only the package `packages/shared`, the contract the three meet through.

## Shared contract

`packages/shared` holds only the **API contract**: the DTOs as valibot schemas, the protocol limits
and a check function ([decisions](decisions.md#the-api-contract-is-valibot-schemas)). Each hexagon
owns its own domain model and maps to and from the DTOs in its HTTP adapter. The rules the schemas
build on are in `src/rules/`, without dependencies, and also their own entry,
`@screenreader-speech-capture/shared/rules`, the only one the cores of bridge and client import
([decision](decisions.md#the-core-uses-the-contracts-rules-not-its-wire-format)). Its pieces of
behaviour are part of the contract, so both sides use the same copy: the `normalize` text rule
(`rules/text-match.ts`, the bridge's `GET /speech/wait` and the client's waits), the key-chord
rule (`rules/key-chord.ts`, the bridge's `POST /input/keys` and the CLI's `press` check and
`--help`), when a recording of speech ends (`rules/quiet-window.ts`, the bridge's captures and the
client's `waitForSilence` and `record`) and where a run's `seq` starts (`rules/run-seq.ts`). Not contract, but needed by every
core: the error texts (`rules/error-text.ts`,
[decision](decisions.md#the-error-texts-live-in-sharedrules)).

It also has two Node-only entries, kept out of the main entry so the UI's bundle stays free of
`node:*`. `@screenreader-speech-capture/shared/config-file` reads and writes the config files of
bridge and client: JSON with or without a byte order mark, replaced in one step.
`@screenreader-speech-capture/shared/platform-paths`: `appDir`
resolves the per-user config, state and cache folders (`%APPDATA%` / `%LOCALAPPDATA%` on Windows,
XDG elsewhere). It is shared because the bridge's `config.json` and the client's `client.json` must
sit in the same folder. An empty environment variable uses the same default under the home directory
as an unset one.

`@screenreader-speech-capture/shared/openapi-spec` is the hand-written part of the OpenAPI spec, for
the e2e [stub bridge](../../e2e/README.md#ui-stubbed-bridge), which takes each endpoint's query
parameters from it. `…/shared/openapi-routes` lists the spec's endpoints and their answer schemas,
for the tests that bind the callers (client, UI) to it.

## Errors

One path from the bridge's domain to the agent's exit code:

| Where                                              | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bridge domain (`domain/errors.ts`)                 | `AppError(kind, message, details?)` for every expected failure. `kind` is one of `ErrorKind` (`invalid`, `not-found`, `unavailable`, `input-disabled`, `focus-failed`, `wrong-window`, `config-file`): the application's own words, with no protocol in them ([why](decisions.md#domain-errors-are-kinds-the-http-adapter-maps-them-to-codes)). Services and the domain throw it; `invalidField(field, …)` sets `details.field`. `details` holds only plain values; `WrongWindowError` (`domain/native-input.ts`) has typed fields instead, which `toWrongWindowDetails` maps.                                                                                               |
| Bridge HTTP adapter (`adapters/in/http/errors.ts`) | `sendError` maps an `AppError` through `KIND_CODE` (an exhaustive `Record<ErrorKind, …>`) to a code of the API contract, or takes the code of the adapter's own `AccessDeniedError` (`403 FORBIDDEN`) and `BodyRefusedError`, then `ERROR_STATUS[code]` (`shared/src/errors.ts`) and the [error body](../usage/http-api.md#errors). Anything else is `500 INTERNAL` with a generic message; the stack goes only to the bridge log. A stream that already sent its headers is destroyed instead.                                                                                                                                                               |
| Driven adapters                                    | Report facts. `availability` says whether input and windows work here, and the services turn "off" into `input-disabled` (`INPUT_DISABLED`) with its reason. One adapter throws an `AppError` itself: `RobotjsInputInjector`, of the same kind, for a key that needs `koffi` (normally refused before, by `unsupportedReason`). `WindowSystem.bringToFront` returns `false` when Windows refused, and `WindowFocusService` turns that into `focus-failed` (`FOCUS_FAILED`; no such window: `not-found`). The proxy answers `unavailable` (`SERVICE_UNAVAILABLE`) for a service that isn't running. Any other thrown error stays plain and becomes `INTERNAL`. |
| Client (`domain/errors.ts`, `adapters/out/http`)   | `BridgeTransport` turns an error body into `BridgeHttpError` (`status`, `code`, `details`, and a `kind`, read off both in `http-error.ts`; services decide on the `kind` only), a failed `fetch` into `BridgeUnreachableError`, another major API version into `IncompatibleBridgeError`, a connection lost while a body arrives into `BridgeUnreachableError`, and an answer that isn't JSON or doesn't match its schema into `BridgeHttpError` `INVALID_RESPONSE`. Waits throw `SpeechTimeoutError` / `SpeechTruncatedError` with the entries seen, or the error of the [read before a "no"](../usage/client-api.md#before-a-wait-says-no).                 |
| CLI (`adapters/in/cli/errors.ts`)                  | A table maps each error class to its JSON `type` and exit code (`UsageError`, `ClientConfigError` → 3; `BridgeUnreachableError`, `BridgeHttpError`, `IncompatibleBridgeError` → 2; anything else `InternalError` → 4). Timeouts are not errors there: commands catch them and print a result with `status` and exit 1 ([usage](../usage/client-cli.md#results-and-errors)).                                                                                                                                                                                                                                                                                   |

As text, an expected failure is its message (`errorMessage`), and one nobody expected is logged
with its stack (`errorDetail`); both, with `toError`, are in `shared/rules` (`rules/error-text.ts`),
for bridge, client and UI ([decision](decisions.md#the-error-texts-live-in-sharedrules)).

A new error code is a minor API version: add it to `ERROR_CODES` and `ERROR_STATUS` in `shared`,
to `ErrorKind` in the bridge with its entry in `KIND_CODE` (`adapters/in/http/errors.ts`; `HttpErrorCode` instead if only the HTTP adapter raises it), and to the table in [HTTP API → Errors](../usage/http-api.md#errors).
Clients treat an unknown code as an error of its HTTP status.

## Runtime model

The bridge is one Node process with one event loop: TCP capture, the HTTP API, the SSE streams, the
proxies and the web UI's server code all share it. Speech capture must never wait long behind
something else, so long work is cut into steps and a few things are serialised on purpose.

**Serialised:**

| Queue          | Where                             | Why                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input queue    | `InputQueue` (a promise chain)    | A click, a chord, a focus and a capture's `beforeInject` (settle, start `seq`) never interleave, so a capture's start is exact ([flow](flows/input.md), [decision](decisions.md#captures-of-native-input-run-on-the-bridge)). `settleMs` waits before the queue and holds it only briefly ([usage](../usage/native-input.md#capturing-the-speech-an-input-causes)). A request whose client left, or any at shutdown, is dropped while queued and stops between chords ([decision](decisions.md#a-client-that-gives-up-cancels-its-input)). |
| Config updates | `ConfigService` (a promise chain) | Each `PUT /config` starts from the `saved` result of the one before and writes the file once; a read of the saved view waits its turn too ([flow](flows/config.md)).                                                                                                                                                                                                                                                                                                                         |
| One speech log | `SpeechLog` (synchronous)         | `seq`, session ids and the cap are assigned in one synchronous call per entry, so the order of `seq` is the order of arrival.                                                                                                                                                                                                                                                                                                                   |

**Cut into steps** (so capture runs in between):

- A replay (`followLog`: the watch and the bridge's wait) reads the log in pages of
  `REPLAY_PAGE` (500). Every `REPLAY_BATCH` (256) entries it waits for `EventLoop.turn()`
  (`setImmediate`). A reader can pause it as well with its own `pace`, called after each entry: for
  SSE, `SseHub.pace` waits for `drain` while the client hasn't read what was written
  ([flow](flows/sse-replay.md), [decision](decisions.md#the-sse-replay-follows-the-reader)).
- A live SSE client that stops reading is destroyed when a frame is to be sent while more than
  1 MiB is still queued for it (`SSE_MAX_BUFFERED_BYTES`); it reconnects with `Last-Event-ID`. A
  frame over 1 MiB, from a long TCP line, doesn't count while it is being sent.
- A wait's `regex` runs synchronously on each entry and is not sandboxed: a catastrophic pattern
  blocks the loop ([decision](decisions.md#a-waits-regex-is-not-sandboxed)).

**Bounds** (what one client or one sender can make the bridge hold):

| What                               | Limit                                                                           | Set in                           |
| ---------------------------------- | ------------------------------------------------------------------------------- | -------------------------------- |
| Speech entries                     | `buffer.maxEntries` (default 10 000, at most 1 000 000), oldest dropped in O(1) | config, `CONFIG_LIMITS`          |
| One TCP line                       | `tcp.maxLineBytes` (default 16 KiB, at most 16 MiB), cut and logged             | config, `CONFIG_LIMITS`          |
| Queued SSE bytes per live client   | 1 MiB, plus two frames larger than that, then the stream is closed              | `SSE_MAX_BUFFERED_BYTES`         |
| A replay in memory                 | one page (500 entries)                                                          | `REPLAY_PAGE`                    |
| Entries in a wait's timeout answer | the last 1000 seen, plus `omitted`                                              | `API_LIMITS.wait.seen`           |
| Entries in a capture answer        | the first 10 000, plus `omitted`                                                | `API_LIMITS.capture.entries`     |
| A request body                     | 1 MiB                                                                           | `MAX_BODY_BYTES` in `request.ts` |

Child services (the Playwright server and its browsers) are separate processes: a crash there
never takes the event loop down, and the supervisor kills their whole tree
([decision](decisions.md#child-process-trees-are-killed-by-the-bridge-not-the-os)).
