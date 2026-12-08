# Hexagonal architecture review

Two independent read-only reviews (a software architect, focused on layers, ports and enforcement,
and a software engineer, focused on code-level evidence) of `packages/bridge` (with its composition
root), `packages/client`, `packages/ui` and `packages/shared`, consolidated here. Neither review ran
lint or the tests, and neither read every file, so treat the file references as pointers to verify
before acting. Findings that both reviewers raised are marked **(both)**.

## Verdict

The architecture is sound and unusually well enforced. The layers are real in the code, not only in
the docs. The weaknesses are few and mostly about *where a contract lives* (error vocabulary, the
`application/support` folder, config orchestration in `main.ts`), not about broken dependency
direction.

| Area | Rating | Main reason |
|---|---|---|
| `packages/bridge` | 8/10 | Rich domain, narrow ports; loses points for `support/` acting as shadow ports, config orchestration in `main.ts`, proxy and UI hosting inside the API adapter |
| `packages/client` | 8.5/10 | Same discipline, `checkDto` on every answer; the largest service mixes decisions with orchestration, and `main.ts` holds small global state |
| `packages/ui` | 8/10 | Strictest layering, pure core; the model is the wire DTOs and one store holds a state machine |
| `packages/shared` | 8.5/10 | Clean contract, generated OpenAPI with drift test, browser-safe boundary |
| Enforcement (`eslint.config.js`, `tools/architecture`) | 9/10 | Allowlist layers, catch-all for unclassified folders, pinned by tests; no cycle detection, tests exempt (cycles: done, L4) |

## Strengths

- **Enforcement is allowlist-based.** `architecture/layers` resolves relative and `#lib` imports, covers
  `export … from` and `import()`, and a file in an unnamed folder is an error, so a new folder must be
  classified. `tools/architecture/src/architecture.test.ts` pins the rules with lint cases.
- **Inner layers are strict.** Only `shared/rules` may be imported; timers, `Date`, `Math.random`,
  `process`, `fetch` and `import.meta` are banned. A grep of domain and application in bridge and client
  found a single exception, the documented `domain/config/merge.ts`.
- **Ports are narrow and speak domain language.** `Clock`, `InputInjector`, `ProcessRunner`,
  `WindowSystem`, `PortListener`; in-ports are per use case. Contracts (errors, ordering, "never
  rejects") are documented in the port files.
- **The domain is not anemic.** `SpeechLog` owns buffer trimming, sessions, scope filtering and `seq`
  rules; small value types sit beside it. Services are thin orchestration.
- **Each hexagon owns its model.** DTOs are mapped in the HTTP adapters (bridge
  `adapters/in/http/dto/*`, client `adapters/out/http/mappers.ts`); `dto/contract.test.ts` checks the
  output against the schemas.
- **Test quality.** Fakes over mocks (`vi.mock` in two files only); the `BridgeApi` contract test runs
  against both the real bridge and the fake, which keeps the fake honest; real-socket integration tests.
- **Thin composition root.** `main.ts` delegates; the start/stop state machine is
  `BridgeLifecycleService`. `SupervisedService` is a cohesive, generation-guarded state machine.
- **UI layering is rigorous.** Pure `lib/core`, no I/O in stores or components, only `composition.ts`
  sees adapters, and the stores are created per request (SSR-safe).
- **Shared.** Valibot schemas, generated OpenAPI, Node-only entries split off from `index.ts`.
- **Consistency.** `#private` throughout; errors are centralised (`AppError` mapped in
  `adapters/in/http/errors.ts`, anything else becomes `INTERNAL`).

## Findings

### Medium

**M1. Domain error codes are the HTTP wire vocabulary (both).** **Done** (#584): `AppError` carries an
`ErrorKind`, `KIND_CODE` in `adapters/in/http/errors.ts` maps it to the wire code, and the doc
comments of domain and application name kinds.
`packages/bridge/src/domain/errors.ts:1-14`: `INVALID_REQUEST`, `NOT_FOUND`, `SERVICE_UNAVAILABLE`,
`INPUT_DISABLED` are wire codes, pinned by a type test to shared's `ERROR_CODES`; `AppError.details`
carries `{ field }`. A second driving adapter (CLI, MCP) would inherit HTTP semantics.
*Fix:* use domain kinds (`invalid`, `not-found`, `unavailable`, `input-disabled`) and map them to wire
codes in `adapters/in/http/errors.ts`, which already has `HttpErrorCode`.

**M2. `application/support` is an undeclared second ports layer (both).** **Done** (#602, issue
#586), but not as the fix below says: these interfaces are not ports, so they went to
`application/contracts/`, not `ports/in`
([decisions](decisions.md#contracts-between-services-live-in-applicationcontracts-not-in-the-ports)).
Input and focus get the narrow `ServiceProcesses` contract (`pid(name)`).
`support/process-supervisor.ts` (`ProcessSupervisor`), `child-services.ts`, `tcp-startup.ts` and
`startup-config.ts` are contracts between services, i.e. ports by another name, while `support/` is
documented as helpers. Services also import `support/browser-targets`, `int-option`, `input-queue`.
`NativeInputService` and `WindowFocusService` receive the whole `Record<ServiceName, ProcessSupervisor>`
(`composition/native-input.ts:26,56-71`) but only need `pid()`.
*Fix (as proposed, superseded):* ~~move `ProcessSupervisor` / `ChildServices` to `ports/in`; give input
and focus a narrow `pidOf(name)` port~~; keep only true helpers in `support/`.

**M3. Config load/save orchestration lives in the composition root (both).** **Done** (#595):
`ConfigBootstrapService` (`PrepareConfig`: `load`, `useUsableHosts`, `save`) replaces the free
functions, and start failures share the base `StartupError`. `saveConfig` stays in `main.ts`: it
only picks the adapters for the `--save-config` entry point, which is the composition root's job.
`main.ts:99-110` (`saveConfig`) builds an `FsConfigStore`, a host check and an ad-hoc logger inline;
`loadConfig`, `fallBackFromUnusableHosts` and `saveSettings` are free functions called from `main.ts`
(`:134-140`); `config-service.ts` and `save-settings.ts` import each other's implementation;
`ConfigError` is exported from a port file. `main.ts` also knows `ListenError` /
`PortUnavailableError` (`describeStartFailure`).
*Fix:* one config service with `ports/in` methods (`load`, `save`), wired once and shared by
`saveConfig` and `startBridge`; map start failures to one application-level `StartupError`.

**M4. `startBridge` has a late-bound mutable cycle (both).** **Done**: the domain's
`LifecycleState` holds the state; `BridgeLifecycleService` moves it on and `StatusService` reads
it, so `bound` is gone. The TCP capture wiring moved to `composition/tcp.ts`. Not done, on purpose:
`*Probe` ports for status. `StatusService` is the `GET /status` aggregator and each of its
dependencies is already narrowed with `Pick<>`, so probe ports would add indirection without
decoupling anything.
`main.ts:187-212` uses `const bound: { lifecycle? } = {}` because status reads the lifecycle state and
the lifecycle's ready summary reads status. `StatusService` takes 11 options, including the concrete
`SpeechLog` and `CaptureState`, and acts as a god-aggregator. `startBridge` is ~130 procedural lines.
*Fix:* a small `LifecycleState` holder (observable, like `CaptureState`) both read; small `*Probe` ports
for status; split into `buildCore`, `buildHttp`, `buildLifecycle`.

**M5. The domain validates the wire DTO schema.** **Done** (#589), with one table instead of a
second set of rules: `CONFIG_RULES` in `shared/rules` feeds both `config.ts`'s schemas and the
domain's `validatePatch` (`domain/config/validate.ts`); a generated agree test and a type test
keep the two readers in step, and the lint carve-out is gone
([decision](decisions.md#the-config-rules-are-one-table-read-twice); history: #138, #351).
`domain/config/merge.ts:1,36-41` imports `ConfigPatchSchema` and `checkDto` (valibot) from `shared`; it is
the only domain file with a lint carve-out (`eslint.config.js` ~517).
*Fix:* keep limits and patterns in `shared/rules`, write the patch check as a plain domain function, let
the HTTP adapter use the schema for shape only, and add a test that the two agree. Removes the carve-out.

**M6. Rules and presentation inside `composition/`.** **Done**, except `pace.ts`:
`serviceSettings` (port and version) is in `domain/child-service.ts`, the composition adds the loopback host (`supervisorSettings`, with a test), `readySummary` in
`adapters/in/cli/ready-summary.ts` and `SERVICE_ROUTES` in `adapters/in/http/proxy/`. `REPLAY_BATCH`
stays next to the `setImmediate` yield: it tunes event-loop fairness, and the application already
gets `pace` as a function without any policy in it.
`summary.ts:27-53` builds the ready-banner text with adapter helpers; `service-settings.ts:6-12` encodes
a business rule (Playwright runs the configured version, MCP the bundled one); `pace.ts` holds a
scheduling policy (`REPLAY_BATCH = 256`).
*Fix:* `readySummary` to an application service or `adapters/in/cli`; `serviceSettings` to the domain
(`child-service.ts`); the batch size to `application/support`, leaving only the `setImmediate` yield in
the composition.

**M7. The HTTP driving adapter also hosts the UI and proxies services.** **Done** (#591): the proxy
is in `adapters/in/service-proxy/`, the UI host in `adapters/in/web-ui/`; `HttpServer` stays the
host of the port (socket, access rules, error format, dispatch order) and sees them through its own
`PassThrough` and `UiHandler` interfaces. `HttpApiPorts` is exported, `UI_ENV_NAMES` and the
protocol header live in `shared/src/ui-host.ts`
([decision](decisions.md#the-http-server-hosts-the-proxy-and-the-web-ui)). No port for either: the
proxy uses `ServiceReachability`, the UI's BFF calls the API. Lint closes the driving adapters'
folders to each other except for those two interfaces (`sharedDrivingAdapters`); `SERVICE_ROUTES`
is in `adapters/common/net`, `UI_DATA_PATHS` in `shared/src/ui-host.ts`.

**M8. Client wait logic mixes decisions with orchestration.** **Done** (#592): the timing and
the verdict are in `domain/silence-window.ts`, after the bridge's `CaptureWindow`:
`resolveSilenceTiming` / `resolveRecordTiming` (the defaults of `waitForSilence` and `record`),
`SilenceWindow` (deadline and silence of `#settle`, on times the service reads from the `Clock`)
and `silenceVerdict` (silent, `no-speech` or the `SpeechTimeoutError`), with table tests;
`silenceFailure` moved to `domain/errors.ts`. Not done, on purpose: `#search` stays, it is the
order of buffer read, live feed and read again with one comparison; and the service isn't split,
its two halves are already apart and a split would only add wiring.
`client/src/application/services/speech-wait-service.ts` (320 lines, the largest service):
`waitForSilence` (~101-148) combines option defaulting, cursor reading and the verdict logic (restarted,
gap, `no-speech`, timeout); `#settle` (~192) and `#search` (~266) are long and stateful.
*Fix:* extract `resolveSilenceWindow(options)` and `silenceVerdict(…)` as pure domain functions with
table tests.

**M9. Duplicated domain code between bridge and client.** **Done** (#593): the split stays (each
hexagon owns its model); `client/test/model-contract.test.ts` checks that the client's types are
the bridge's with dates as strings and runs bridge model → DTO → client model for entries, sessions,
status and input. `toError` / `errorMessage` / `errorDetail` are in `shared/rules/error-text.ts`
(also replacing the UI BFF's copy), imported directly, not re-exported by the domains
([decision](decisions.md#the-error-texts-live-in-sharedrules)).
Both have `text-match`, `native-input`, `key-chord`, `speech-entry`, `session` and run-label files, with
logic in `shared/rules` but types and wrappers re-declared. This is a documented trade-off and mostly
healthy; the risk is drift of the re-declared types.
*Fix:* keep it, and add a cross-package contract test (bridge entry → DTO → client domain entry) if none
exists. Also move the identical `errorMessage` / `errorDetail` / `toError` of both `domain/errors.ts`
into `shared/rules`.

### Low

- **L1. Test seams widen the production surface.** `composition/test-seams.ts` flows through
  `BridgeOptions` (`playwrightLaunch`, `ssePingMs`, `uiDir`, `inputInjector`). Consider a separate
  `startBridgeForTests` entry.
- **L2. `Bridge` leaks a concrete domain class.** **Done**, with `GetStatus` instead of
  `TrackCapture`: `TrackCapture` is the write side the TCP listener reports through, so handing it
  out would let a caller fake capture events. The handle now has `status: GetStatus`, the use case
  behind `GET /status`, and names only in-ports
  ([decision](decisions.md#the-bridge-handle-exposes-in-ports-only)). Finding was: `main.ts:60`
  exported `capture: Pick<CaptureState, 'captureStatus'>`; the proposal was a `TrackCapture` in-port
  type.
- **L3. Services hold the concrete `SpeechLog`.** Fine for an in-memory single-process store; revisit if
  persistence is added.
- **L4. Layer-rule blind spots.** **Done**: `architecture/layers` checks `require('…')`, and
  `architecture/no-cycle` (`tools/architecture/src/cycle-rule.js`, sharing the resolver in
  `resolve.js`) forbids value-import cycles within a package. No cycle existed. Tests stay exempt
  on purpose: they wire in-memory adapters, and nothing imports them, so they can't be part of a cycle
  ([decision](decisions.md#layers-are-an-allowlist-of-folders-checked-on-resolved-paths)).
  `layers-rule.js` checks static specifiers only (no `require()`);
  `*.test.ts` and `test/fakes.ts` are exempt; services may import each other (see M3) and nothing
  detects cycles. Add `import/no-cycle` or `dependency-cruiser`.
- **L5. Fragile rule config.** **Done**: `architecture.test.ts` reads the config ESLint resolves
  for a file of every layer (bridge, client and UI, a folder in no layer included) and checks it
  still forbids the other packages by name. A lint case couldn't show it: in domain and application
  the inner-layer pattern reports such an import anyway. Finding was: the per-package `no-restricted-imports` blocks repeat every pattern
  because a later block replaces an earlier one (`eslint.config.js:181-198`). Add a test asserting each
  block includes the cross-package pattern.
- **L6. Client port declares domain types and per-version behaviour.** **Done**, differently than
  first proposed: `SpeechPage`, `CaptureRequest` and `InputCapture` stay in
  `application/ports/out/bridge-api.ts`. No rule in the domain uses them; they only carry a call
  across the port, so they are the port's
  ([decision](decisions.md#the-clients-ports-own-their-messages)). The service maps `InputCapture`
  to the public `InputRecording`. The port names no API versions and no endpoints: the handling of
  older bridges was already in `adapters/out/http/older-bridges.ts`, the port keeps only the
  outcome its callers rely on (`WRONG_WINDOW` before any key is sent), and the tags of features
  every supported bridge (1.31+) has are gone. Finding was: `bridge-api.ts` documented "API
  1.19/1.32/1.34" behaviour; the proposal was to move the types to `domain/`.
- **L7. `NativeInputService` (269 lines)** holds request rules (`checkCoordinate`, `parseKeys`,
  `#requireTarget`). Move the pure parts to `domain/key-chord.ts` and `domain/native-input.ts`.
- **L8. UI core uses wire DTOs as its model.** `lib/core/{status,config,settings,speech,sessions}.ts`,
  about 10 components and the BFF's ~15 pass-through methods use `*Dto` types, so an API change ripples
  into the UI. Acceptable at this size and explicitly allowed (`allowTypeImports`); add aliases in `core`
  or view types if the API shifts.
- **L9. UI store holds a state machine.** `lib/stores/voice-check.svelte.ts` has a run counter, timers
  and close handles in `$state` code, and the UI has no `Clock` port. Move transitions to a pure reducer
  in `lib/core/setup.ts` and inject a timer port.
- **L10. Client `main.ts` (241 lines)** is both composition root and public-API factory, with a
  module-level `warnOnce` set (`:44-50`). Inject a `Warn` port default.

## Docs versus code

Docs and code agree on the layering. The "composition root holds no rules" claim had exceptions
(the `bound` holder, M3, M4, M6); they are resolved. The `support/` versus ports ambiguity (M2) was
documented, so it was design debt, not drift (now resolved). `main.ts` importing `adapters/in/cli/lifecycle` and
`adapters/in/http/ui-mount` is allowed by the lint config, only worth knowing.

## Recommended order

1. ~~**M1** decouple domain error codes from wire codes~~ (done).
2. ~~**M2** move the `support/` contracts out of `support/` and narrow the supervisor dependencies~~
   (done, into `application/contracts/`, not ports).
3. ~~**M3 + M4 + M6** one config service, a shared lifecycle-state object, rules out of
   `composition/`~~ (done; `saveConfig` stays as entry-point wiring, `pace` stays).
4. ~~**M5** domain config patch check without valibot; drop the lint carve-out~~ (done, from one
   rules table).
5. ~~**M7**~~ (done), ~~**M8**~~ (done), ~~**M9**~~ (done).
6. ~~**L4** cycle detection in lint~~ (done, as a local rule).

Quick wins: ~~share the error helpers via `shared/rules`~~ (done); ~~export
`HttpApiPorts`~~ (done); ~~settle where `InputCapture`, `CaptureRequest`, `SpeechPage`
belong~~ (done: they stay in the port, see L6).
