# Decisions

Choices that shape the project and rarely change, with the reasons behind them. The code layout,
which changes with refactors, is in [Architecture](architecture.md). One entry per decision, added at
the end. The contents group them by area and name the PR that made each one; later PRs may have
refined it (`git log -S '<heading>' -- docs/implementation/decisions.md`).

**Platform and process**

- [Node.js, not Go](#nodejs-not-go) ([#87](https://github.com/TimoSto/screenreader-speech-capture/pull/87))
- [One consumer per VM](#one-consumer-per-vm) ([#88](https://github.com/TimoSto/screenreader-speech-capture/pull/88))
- [Child process trees are killed by the bridge, not the OS](#child-process-trees-are-killed-by-the-bridge-not-the-os) ([#130](https://github.com/TimoSto/screenreader-speech-capture/pull/130))
- [The bridge is the single way in](#the-bridge-is-the-single-way-in) ([#114](https://github.com/TimoSto/screenreader-speech-capture/pull/114))
- [No authentication](#no-authentication)
- [Settings apply on the next start](#settings-apply-on-the-next-start) ([#139](https://github.com/TimoSto/screenreader-speech-capture/pull/139))
- [A save starts from the file as it is now](#a-save-starts-from-the-file-as-it-is-now)
- [A TCP port that can't be used is asked for, never picked](#a-tcp-port-that-cant-be-used-is-asked-for-never-picked) ([#442](https://github.com/TimoSto/screenreader-speech-capture/pull/442))
- [The config file tolerates unknown settings](#the-config-file-tolerates-unknown-settings) ([#330](https://github.com/TimoSto/screenreader-speech-capture/pull/330))
- [A speech line is cut at 16 KiB by default](#a-speech-line-is-cut-at-16-kib-by-default) ([#529](https://github.com/TimoSto/screenreader-speech-capture/pull/529))
- [The bridge supervises Playwright and installs its version](#the-bridge-supervises-playwright-and-installs-its-version) ([#459](https://github.com/TimoSto/screenreader-speech-capture/pull/459))
- [Playwright MCP was removed](#playwright-mcp-was-removed) ([#942](https://github.com/TimoSto/screenreader-speech-capture/issues/942))
- [One shutdown signal](#one-shutdown-signal) ([#350](https://github.com/TimoSto/screenreader-speech-capture/pull/350))
- [The bridge has no web framework](#the-bridge-has-no-web-framework) ([#498](https://github.com/TimoSto/screenreader-speech-capture/pull/498))
- [The log file is written synchronously](#the-log-file-is-written-synchronously) ([#525](https://github.com/TimoSto/screenreader-speech-capture/pull/525))
- [The bridge is updated by a shortcut, not from the web UI](#the-bridge-is-updated-by-a-shortcut-not-from-the-web-ui)

**API and contract**

- [The API contract is valibot schemas](#the-api-contract-is-valibot-schemas) ([#119](https://github.com/TimoSto/screenreader-speech-capture/pull/119))
- [The client checks only the major API version](#the-client-checks-only-the-major-api-version) ([#103](https://github.com/TimoSto/screenreader-speech-capture/pull/103))
- [The client checks the API version on every answer](#the-client-checks-the-api-version-on-every-answer) ([#224](https://github.com/TimoSto/screenreader-speech-capture/pull/224))
- [The answers of the API are frozen](#the-answers-of-the-api-are-frozen) ([#328](https://github.com/TimoSto/screenreader-speech-capture/pull/328))
- [The requests of the API only get wider](#the-requests-of-the-api-only-get-wider) ([#1012](https://github.com/TimoSto/screenreader-speech-capture/issues/1012))
- [Requests longer than fetch waits use `node:http`](#requests-longer-than-fetch-waits-use-nodehttp) ([#920](https://github.com/TimoSto/screenreader-speech-capture/pull/920))
- [Playwright is a peer dependency with a range](#playwright-is-a-peer-dependency-with-a-range) ([#324](https://github.com/TimoSto/screenreader-speech-capture/pull/324))
- [Speech matchers check a finished recording](#speech-matchers-check-a-finished-recording) ([#729](https://github.com/TimoSto/screenreader-speech-capture/issues/729))
- [A walk's `until` follows the rules of `say`](#a-walks-until-follows-the-rules-of-say) ([#730](https://github.com/TimoSto/screenreader-speech-capture/issues/730))
- [Waits respect case, matchers don't](#waits-respect-case-matchers-dont) ([#1112](https://github.com/TimoSto/screenreader-speech-capture/issues/1112))
- [The fixture's steps point at the test's line](#the-fixtures-steps-point-at-the-tests-line) ([#731](https://github.com/TimoSto/screenreader-speech-capture/issues/731))
- [The fixture hides its internals by type only](#the-fixture-hides-its-internals-by-type-only) ([#733](https://github.com/TimoSto/screenreader-speech-capture/issues/733))
- [Page loads have functions and times of their own](#page-loads-have-functions-and-times-of-their-own) ([#733](https://github.com/TimoSto/screenreader-speech-capture/issues/733))
- [One screenReader fixture that does not depend on page](#one-screenreader-fixture-that-does-not-depend-on-page) ([#981](https://github.com/TimoSto/screenreader-speech-capture/issues/981))
- [The CLI says `--expect`, the library `expectedTarget`](#the-cli-says---expect-the-library-expectedtarget) ([#981](https://github.com/TimoSto/screenreader-speech-capture/issues/981))
- [`seq` keeps rising across restarts](#seq-keeps-rising-across-restarts) ([#101](https://github.com/TimoSto/screenreader-speech-capture/pull/101), [#329](https://github.com/TimoSto/screenreader-speech-capture/pull/329))
- [Deleting a session is a 400 for the current one, and sends no event](#deleting-a-session-is-a-400-for-the-current-one-and-sends-no-event) ([#174](https://github.com/TimoSto/screenreader-speech-capture/pull/174))
- [Clearing one scope is `DELETE /speech?session=`](#clearing-one-scope-is-delete-speechsession) ([#176](https://github.com/TimoSto/screenreader-speech-capture/pull/176))
- [The bridge refuses what it would ignore](#the-bridge-refuses-what-it-would-ignore) ([#318](https://github.com/TimoSto/screenreader-speech-capture/pull/318))
- [Cross-site reads are refused, user regexes are not limited](#cross-site-reads-are-refused-user-regexes-are-not-limited) ([#443](https://github.com/TimoSto/screenreader-speech-capture/pull/443))
- [The routes are declared in the spec and checked by tests](#the-routes-are-declared-in-the-spec-and-checked-by-tests)

**Capture, buffer and live feed**

- [The socket voice stays the only capture source](#the-socket-voice-stays-the-only-capture-source) ([#123](https://github.com/TimoSto/screenreader-speech-capture/pull/123))
- [The speech log owns the buffer and session rules](#the-speech-log-owns-the-buffer-and-session-rules) ([#106](https://github.com/TimoSto/screenreader-speech-capture/pull/106))
- [Sessions warn instead of locking](#sessions-warn-instead-of-locking) ([#112](https://github.com/TimoSto/screenreader-speech-capture/pull/112))
- [The SSE replay follows the reader](#the-sse-replay-follows-the-reader) ([#113](https://github.com/TimoSto/screenreader-speech-capture/pull/113))
- [A stream announces where it starts](#a-stream-announces-where-it-starts) ([#128](https://github.com/TimoSto/screenreader-speech-capture/pull/128))
- [Client waits read the live feed](#client-waits-read-the-live-feed) ([#92](https://github.com/TimoSto/screenreader-speech-capture/pull/92))
- [The client has its own SSE client](#the-client-has-its-own-sse-client) ([#499](https://github.com/TimoSto/screenreader-speech-capture/pull/499))
- [A wait's regex is not sandboxed](#a-waits-regex-is-not-sandboxed) ([#131](https://github.com/TimoSto/screenreader-speech-capture/pull/131))
- [Recordings consume their speech](#recordings-consume-their-speech) ([#338](https://github.com/TimoSto/screenreader-speech-capture/pull/338))

**Native input**

- [Captures of native input run on the bridge](#captures-of-native-input-run-on-the-bridge) ([#216](https://github.com/TimoSto/screenreader-speech-capture/pull/216))
- [The bridge focuses browser windows it started](#the-bridge-focuses-browser-windows-it-started) ([#218](https://github.com/TimoSto/screenreader-speech-capture/pull/218))
- [A client that gives up cancels its input](#a-client-that-gives-up-cancels-its-input) ([#321](https://github.com/TimoSto/screenreader-speech-capture/pull/321))
- [Modifiers are held for 250 ms](#modifiers-are-held-for-250-ms) ([#1064](https://github.com/TimoSto/screenreader-speech-capture/pull/1064))
- [Modifiers are released twice](#modifiers-are-released-twice) ([#1036](https://github.com/TimoSto/screenreader-speech-capture/pull/1036))
- [Input answers name the front window, with a `200`](#input-answers-name-the-front-window-with-a-200) ([#332](https://github.com/TimoSto/screenreader-speech-capture/pull/332))
- [Keys can require a browser, not a window](#keys-can-require-a-browser-not-a-window) ([#341](https://github.com/TimoSto/screenreader-speech-capture/pull/341))
- [The bridge marks its input with ordinary markers](#the-bridge-marks-its-input-with-ordinary-markers) ([#468](https://github.com/TimoSto/screenreader-speech-capture/pull/468))

**Releases**

- [The packages and their commands name what they are](#the-packages-and-their-commands-name-what-they-are) ([#333](https://github.com/TimoSto/screenreader-speech-capture/pull/333), [#334](https://github.com/TimoSto/screenreader-speech-capture/pull/334))
- [The packages list the licences of what they bundle](#the-packages-list-the-licences-of-what-they-bundle) ([#565](https://github.com/TimoSto/screenreader-speech-capture/pull/565))

**Code structure**

- [Services stay where they hold a rule](#services-stay-where-they-hold-a-rule) ([#135](https://github.com/TimoSto/screenreader-speech-capture/pull/135))
- [Layers are an allowlist of folders, checked on resolved paths](#layers-are-an-allowlist-of-folders-checked-on-resolved-paths) ([#447](https://github.com/TimoSto/screenreader-speech-capture/pull/447))
- [The client's port knows no HTTP](#the-clients-port-knows-no-http) ([#451](https://github.com/TimoSto/screenreader-speech-capture/pull/451))
- [The client's model is data-shaped](#the-clients-model-is-data-shaped) ([#452](https://github.com/TimoSto/screenreader-speech-capture/pull/452))
- [The core uses the contract's rules, not its wire format](#the-core-uses-the-contracts-rules-not-its-wire-format) ([#351](https://github.com/TimoSto/screenreader-speech-capture/pull/351))
- [The config rules are one table, read twice](#the-config-rules-are-one-table-read-twice) ([#589](https://github.com/TimoSto/screenreader-speech-capture/issues/589))
- [The error texts live in `shared/rules`](#the-error-texts-live-in-sharedrules) ([#593](https://github.com/TimoSto/screenreader-speech-capture/issues/593))
- [A port's own error class lives in its port file](#a-ports-own-error-class-lives-in-its-port-file)
- [A server the application starts is an out-port](#a-server-the-application-starts-is-an-out-port)
- [The HTTP server hosts the proxy and the web UI](#the-http-server-hosts-the-proxy-and-the-web-ui) ([#591](https://github.com/TimoSto/screenreader-speech-capture/issues/591))
- [The bridge handle exposes in-ports only](#the-bridge-handle-exposes-in-ports-only)
- [Private members are ECMAScript `#private`](#private-members-are-ecmascript-private) ([#494](https://github.com/TimoSto/screenreader-speech-capture/pull/494))
- [The command lines have no CLI framework](#the-command-lines-have-no-cli-framework) ([#500](https://github.com/TimoSto/screenreader-speech-capture/pull/500))

**Agents**

- [The agent skill is a Claude Code plugin from this repo](#the-agent-skill-is-a-claude-code-plugin-from-this-repo) ([#191](https://github.com/TimoSto/screenreader-speech-capture/pull/191))
- [Skills share references at the plugin root](#skills-share-references-at-the-plugin-root) ([#666](https://github.com/TimoSto/screenreader-speech-capture/issues/666))
- [The skills notify through hooks in their frontmatter](#the-skills-notify-through-hooks-in-their-frontmatter) ([#771](https://github.com/TimoSto/screenreader-speech-capture/pull/771))
- [One folder holds all app dossiers](#one-folder-holds-all-app-dossiers) ([#766](https://github.com/TimoSto/screenreader-speech-capture/pull/766))
- [Dossiers have a package of their own](#dossiers-have-a-package-of-their-own)
- [A dossier restricts a run, only the user loosens it](#a-dossier-restricts-a-run-only-the-user-loosens-it) ([#766](https://github.com/TimoSto/screenreader-speech-capture/pull/766))
- [The skills trust test systems](#the-skills-trust-test-systems)
- [The skills drive the browser with the Playwright CLI](#the-skills-drive-the-browser-with-the-playwright-cli) ([#941](https://github.com/TimoSto/screenreader-speech-capture/issues/941))
- [Writing a dossier doesn't listen to the screen reader](#writing-a-dossier-doesnt-listen-to-the-screen-reader) ([#464](https://github.com/TimoSto/screenreader-speech-capture/issues/464))
- [A dossier says what happens, not how it sounds](#a-dossier-says-what-happens-not-how-it-sounds) ([#767](https://github.com/TimoSto/screenreader-speech-capture/pull/767))
- [The audit asks what only the user can decide](#the-audit-asks-what-only-the-user-can-decide) ([#667](https://github.com/TimoSto/screenreader-speech-capture/issues/667))
- [A dossier names the route as moves, not keys](#a-dossier-names-the-route-as-moves-not-keys)
- [A platform is several apps](#a-platform-is-several-apps) ([#862](https://github.com/TimoSto/screenreader-speech-capture/issues/862))
- [A dossier says how to set up and reset, it doesn't allow it](#a-dossier-says-how-to-set-up-and-reset-it-doesnt-allow-it)
- [Speech decides an audit's verdict, the DOM only helps explain it](#speech-decides-an-audits-verdict-the-dom-only-helps-explain-it) ([#1033](https://github.com/TimoSto/screenreader-speech-capture/issues/1033))
- [Tests from an audit assert the outcome, not the transcript](#tests-from-an-audit-assert-the-outcome-not-the-transcript) ([#349](https://github.com/TimoSto/screenreader-speech-capture/issues/349))
- [Exploring proposes drafts, it doesn't judge](#exploring-proposes-drafts-it-doesnt-judge) ([#668](https://github.com/TimoSto/screenreader-speech-capture/issues/668))
- [The transcript review runs in a fresh context and claims no sound](#the-transcript-review-runs-in-a-fresh-context-and-claims-no-sound) ([#669](https://github.com/TimoSto/screenreader-speech-capture/issues/669))

**Web UI**

- [The web UI is a SvelteKit BFF inside the bridge process](#the-web-ui-is-a-sveltekit-bff-inside-the-bridge-process) ([#145](https://github.com/TimoSto/screenreader-speech-capture/pull/145))
- [A refused field that gets the focus has no alert](#a-refused-field-that-gets-the-focus-has-no-alert)
- [The UI's server build is self-contained](#the-uis-server-build-is-self-contained) ([#168](https://github.com/TimoSto/screenreader-speech-capture/pull/168))
- [The Settings page saves by section and leaves access settings out](#the-settings-page-saves-by-section-and-leaves-access-settings-out) ([#246](https://github.com/TimoSto/screenreader-speech-capture/pull/246))
- [The UI reads through its own routes, not SvelteKit's remote functions](#the-ui-reads-through-its-own-routes-not-sveltekits-remote-functions)
- [The speech table follows live scopes over SSE and reads ended sessions once](#the-speech-table-follows-live-scopes-over-sse-and-reads-ended-sessions-once) ([#172](https://github.com/TimoSto/screenreader-speech-capture/pull/172))
- [The speech table is a real `<table>`](#the-speech-table-is-a-real-table) ([#172](https://github.com/TimoSto/screenreader-speech-capture/pull/172))
- [The header's status speaks only after Refresh](#the-headers-status-speaks-only-after-refresh)
- [The UI builds its own lists instead of using `md-list`](#the-ui-builds-its-own-lists-instead-of-using-md-list) ([#159](https://github.com/TimoSto/screenreader-speech-capture/pull/159))
- [The add-marker action only shows where the marker would land](#the-add-marker-action-only-shows-where-the-marker-would-land) ([#173](https://github.com/TimoSto/screenreader-speech-capture/pull/173))
- [The UI theme lives in the browser, not in the bridge config](#the-ui-theme-lives-in-the-browser-not-in-the-bridge-config) ([#179](https://github.com/TimoSto/screenreader-speech-capture/pull/179))
- [A UI opened on the bridge's machine hides its log from the screen reader](#a-ui-opened-on-the-bridges-machine-hides-its-log-from-the-screen-reader) ([#192](https://github.com/TimoSto/screenreader-speech-capture/pull/192))
- [The Setup page repeats the short setup steps](#the-setup-page-repeats-the-short-setup-steps) ([#256](https://github.com/TimoSto/screenreader-speech-capture/pull/256))
- [The UI's view model is the DTOs](#the-uis-view-model-is-the-dtos) ([#460](https://github.com/TimoSto/screenreader-speech-capture/pull/460))
- [The UI ships only the latin fonts, in woff2](#the-ui-ships-only-the-latin-fonts-in-woff2) ([#565](https://github.com/TimoSto/screenreader-speech-capture/pull/565))

**Documentation and CLIs**

- [The docs aim for WCAG, the CLIs for rules of their own](#the-docs-aim-for-wcag-the-clis-for-rules-of-their-own) ([#1027](https://github.com/TimoSto/screenreader-speech-capture/issues/1027))

## Node.js, not Go

The bridge is written in **TypeScript on Node.js**:

1. **The Playwright server is a Node program.** Whatever language the bridge is in,
   Node has to be on the VM. The bridge runs it as a supervised child process and can install
   exactly the Playwright version a client needs and start its `run-server`.
2. **One language end to end.** The bridge, the shared API contract, the client and the SvelteKit
   UI are all TypeScript in one pnpm monorepo.
3. **Simple distribution.** `npm i -g @screenreader-speech-capture/bridge` works on any machine that
   already has Node for Playwright.

Go's main strength here would be a single static binary. That counts for less when Node has to be
installed anyway.

## One consumer per VM

A bridge serves **one consumer at a time**: one test run, one agent or one person. The screen
reader reads only the foreground window, and there is only one keyboard and one mouse, so two
consumers on the same VM would disturb each other however the bridge arbitrated between them.

So the bridge has no locks, leases or per-client state:

- There is one current [session](../usage/speech-capture.md#sessions). Starting a session ends the previous
  one, whoever started it.
- Tests that use the screen reader run serially (`workers: 1`). Parallel runs use several VMs,
  each with its own bridge ([Limitations](../usage/limitations.md#scale-and-parallelism)).
- The Playwright server's browsers and the web UI share the same screen reader. Use one at a
  time.

## The bridge focuses browser windows it started

`POST /input/focus` (API 1.21) brings a window of the Playwright server's
browsers to the front natively, instead of a click computed from the page's geometry
([usage](../usage/native-input.md#bringing-the-browser-to-the-front)). The CLI's `focus` and the
client's `setFocus` / fixture use it first; the click stays as the fallback.

Why: the click guessed the title bar from `outerHeight - innerHeight` and `devicePixelRatio`, which
breaks with other display scaling or a maximised window, and an agent needed three tool calls
(`focus --script` → MCP `browser_evaluate` → `focus --geometry`). The bridge supervises the
server, so its browsers are in a process tree it knows.

- **koffi, not PowerShell.** The Win32 calls (`EnumWindows`, `SetForegroundWindow`, …) run in
  process through koffi, an FFI library with prebuilt binaries, in about a millisecond. A
  PowerShell call starts a process and compiles its `Add-Type` block each time (0.5 to 1 s). koffi
  is an optional dependency like robotjs: without it, or not on Windows, the endpoint answers
  `INPUT_DISABLED` and clients fall back to the click.
- **A title marker for tests.** The Playwright server runs a browser per connection and a window
  per context, so "the server's window" is ambiguous. The client puts a unique marker into
  `document.title` and the bridge matches it in the window title. The browser's process id (through
  CDP) would only work for Chromium and still not tell a browser's windows apart.
- **The foreground lock.** Windows lets a background process take the foreground only in some
  cases. The bridge taps Alt first (it is then the last input sender), then tries once more attached
  to the foreground window's input thread. `AllowSetForegroundWindow` doesn't help: it lets another
  process take the foreground. Whether this holds with NVDA and JAWS running is checked on the VM
  ([M7](../ROADMAP.md#m7-distribution-)).
- **No Alt tap for the window in front.** It would receive the tap itself: Chrome then moves
  keyboard focus from the page to its menu, and the next key or page load misses the page (seen on
  the VM with NVDA).

## Captures of native input run on the bridge

`POST /input/keys` and `POST /input/click` take a `capture` (API 1.19); the CLI's `--capture` and
the library's `recordKeys` / `recordClick` use it. The bridge reads the start `seq` inside the input
queue right before the input, follows the speech after it and times the silence from when the bridge
received the entries ([usage](../usage/native-input.md#capturing-the-speech-an-input-causes)).

Why: a capture is only correct if "start read" and "input sent" happen in that order with nothing
in between, which only the bridge can guarantee. The client did it with a status read one round
trip before the input (foreign or trailing speech in between counted as the input's), timed the
silence on its own clock (SSE jitter looked like pauses), and needed five requests and a stream.
This doesn't contradict [Client waits read the live feed](#client-waits-read-the-live-feed): that
is about matching with predicates; a capture has none. `record(fn)` stays in the client for actions
the bridge doesn't send (Playwright input). `settleMs` presses after `timeoutMs` even if the speech
didn't pause, so a chatty page can't block the input forever; the trailing speech then shows in the
answer.

The speech is collected from the live events, from right before the input on. It used to be read from
the buffer once the input was sent, so a clear while the keys were being sent took it out without a
trace (#1104), and a full buffer dropped it. Only reporting the gap would still have lost speech the
bridge had heard. The entry limit of a capture bounds its memory. `truncated` is now always `false`;
it stays because the answers are frozen and older clients refuse one without it.

The settle step waits **before** the request joins the input queue, and in the queue only again for
speech that came while it waited there, for `API_LIMITS.capture.settleHoldMs` (1 s) at most (#956).
Before, the whole wait ran in the queue, so on a page that keeps talking one capture held every
other input and focus for up to `timeoutMs` (300 s). Only capping the wait in the queue would have
sent the input into speech still going on; waiting outside keeps the full settle for the common
case, a client that awaits each request. The price: a capture with `settleMs` no longer keeps its
place in the queue, so input requested after it can go first. 1 s covers the short gap between the
two waits; longer would hold the queue again.

The times come from a monotonic clock (`Clock.monotonic`, stamped on each entry as `receivedTick`),
not from `receivedAt`: VMs sync their system time, and a jump would end a capture early or keep it
waiting for as long as the jump. `receivedTick` means nothing outside the bridge's process, so the API
leaves it out.

`record(fn)` and `waitForSilence` still time the silence in the client, by the same rule:
`shared/rules/quiet-window.ts` says when a recording ends, for both sides (two copies had started to
differ). Two differences are intended:

- **The clock.** The bridge goes by `receivedTick`, the client by its own clock when the speech
  reaches it.
- **Speech found after the deadline.** The bridge leaves it out of the capture: it knows when it
  received it. The client doesn't, so it counts speech that only its closing read of the buffer
  finds from the time of that read. The recording ends with that read: what the client reads after
  it is left out and stays behind the cursor, as the bridge leaves out speech after the deadline
  ([#969](https://github.com/TimoSto/screenreader-speech-capture/issues/969)).

`record(fn)` keeps the speech as it receives it. It used to read everything again at the end, and a
clear in between left an empty recording with `truncated: false` (#1151). It starts to receive only
after `fn`, so a clear while `fn` runs still takes speech out. The client notices that by the
missing `seq`s, which the bridge hands out without holes, and reports `truncated`. Following the
feed during `fn` would save that speech too, but then a failing feed or `fn` would have to end the
other.

## Recordings consume their speech

`record`, `recordKeys` and `recordClick` move the client's cursor to the end of what they recorded,
also when nothing was said, and the Playwright fixture does the same for the speech of focusing the
browser before a test ([usage](../usage/client.md#the-cursor)).

Why: waits search from the cursor, so speech left behind it satisfies a later assertion about a
different step. `recordKeys('h')`, another action and `waitForOutput(/heading/)` passed on the
speech of `h`, and a test's first wait could match the window title the focusing announced
([#308](https://github.com/TimoSto/screenreader-speech-capture/issues/308)). Only documenting this
was rejected: the speech was already handed to the caller, so finding it again is hardly ever what
a test means, and `record` moved the cursor already. A caller that does mean it passes `since`. A
failed recording (`SpeechTimeoutError`) consumes nothing. Actions that aren't recorded
(`pressKeys`, Playwright input) can't be told apart from what came before; there `record` or
`mark` and `since` are the way.

## Client waits read the live feed

The client's waits (`waitForOutput`, `waitForSequence`, `waitForSilence`) follow the **SSE live
feed**, the same code path as `onSpeech` (`waitForOutput` and `waitForSequence` read the buffer once
first). They don't poll, and they don't use `GET /speech/wait`:

1. **One model.** Predicates and ordered sequences can't be sent to the bridge, so matching has to
   happen in the client anyway. With the feed, every wait matches there, on the entries the bridge
   delivers without gap or duplicate (replay and subscription in one step).
2. **No polling load or latency.** A wait that matches is one read plus one open stream, not 20
   requests a second, and sees speech the moment the bridge has it.
3. **`session: 'current'` is fixed when the wait starts.** The client resolves it to an id once,
   like the bridge's own wait does. A session started while the wait runs doesn't take it over.

**A "no" comes from the buffer, not from the feed.** The feed reconnects silently, so a bridge that
is gone looked like a screen reader that says nothing, and `waitForSilence` succeeded. A wait now
reports a timeout or silence only after a read of the buffer that started when the time was up (for
silence: after the quiet). Tracking the connection instead was rejected: response headers don't show
that entries arrive, a half-open or proxy-buffered stream looks connected, and an idle stream sends
nothing, so the bridge would have needed a new event. The read costs one request per timeout or
silence, also finds speech a stalled feed held back, and raises no error after a lost connection
that healed. A restart that is over before it shows as `truncated`
([`seq` keeps rising](#seq-keeps-rising-across-restarts)).

**`no-speech` needs the whole window.** A verdict of "nothing was said" is what ends up in a defect
report, so `waitForSilence` reports `no-speech` only after all of `firstWithin` without a gap in what it saw
([behaviour](../usage/client-api.md#waiting-for-speech-that-comes-late)). The CLI exits `0` for it,
like a capture.

`GET /speech/wait` stays as a convenience for `curl` and agents without the client; it is not the
reference behaviour for the client.

The CLI's `wait` uses the same path, although the bridge's wait could take what it sends. That
would save no request (a wait asks `GET /status` once to fix its session, and the stream is open
long before the screen reader speaks) and be worse: one long request of up to 300 s fails when the
link drops, where the feed reconnects with `Last-Event-ID`; a `since` from an earlier bridge run
waits until the timeout without saying `truncated`; and its `omitted` would have to be mapped onto
the CLI's `truncated`, which means something else.

## The client's port knows no HTTP

`BridgeApi` used to mirror the transport: one SSE connection that ended when it dropped, with
`Last-Event-ID` and a `position` event, so the reconnect loop and its backoff sat in the
application, and services decided on status codes and wire codes.

The port now promises what the application needs. `speechFeed` is one feed that stays connected and
throws only what trying again can't fix, and a `BridgeHttpError` has a `kind` that the adapter
reads off the status and code once. The application keeps the timeouts and the
[read before a "no"](#client-waits-read-the-live-feed). `BridgeHttpError` stays the public class,
with `status` and `code`, because people who use the library debug with them.

## The client's model is data-shaped

The client's domain types (status, session, speech entry) have the shape of the DTOs, and so do the
public library API and the CLI's `--json`. The client has little behaviour of its own on them, and a
second shape would be a second vocabulary for the same facts. What keeps the layers apart is the
mapper: it maps field by field, so a field the contract gains reaches the model only on purpose,
and it fills what an older bridge leaves out where `null` says the same (`sessionId`, `lastError`).
`tcp.lastSpeechAt` and the input's `window` stay optional: there `null` is a fact ("no speech yet",
"no window in front") that an older bridge can't state.

So bridge and client each declare a `SpeechEntry`, a `Session` and the windows: the bridge's with
`Date` and read-only fields, the client's with ISO strings. Sharing one type would make the contract
package the model of both hexagons. What two copies risk is drift, and
`client/test/model-contract.test.ts` stops it
([#593](https://github.com/TimoSto/screenreader-speech-capture/issues/593)): a type test requires
each client type to be the bridge's with dates as strings, and a round trip (bridge model, the
bridge's mapper, the schema check, the client's mapper) must give the client value with the same
facts. The rules on these types are not copied: they are in `shared/rules`.

## The client's ports own their messages

A type belongs in the client's `domain/` when the domain's own code uses it, or when it is part of
the model that the in-ports take from or return to users (`SpeechEntry`, `Session`, `InputResult`,
`ExpectedTarget`, the windows).
A type that only carries a request or an answer across a driven port belongs to that port:
`BridgeApi` declares `SpeechBatch`, `KeyPress`, `ClickInput`, `CaptureRequest`, `InputCapture`,
`SpeechFeedOptions` and `SpeechFeedEvent`, `ClientConfigStore` declares `ClientConfigPatch`, and the
service maps `InputCapture` to the public `InputRecording`. The bridge
does the same (`InputCaptureResult` is declared by its in-port `capture-input.ts`).

In `domain/` such types would make the model a store of request options that no rule there reads.
The port speaks the application's terms, not the API's: `readSpeech` hands out batches the caller
stops reading when it has enough, and the adapter pages through `GET /speech` (`limit`, `hasMore`). `packages/client/test/domain-types.test.ts` keeps them out: it fails for a type in
`domain/` that neither the domain nor an in-port uses. The port's comments say what a message means;
endpoints and the API versions a field needs stay in `adapters/out/http/`
([#610](https://github.com/TimoSto/screenreader-speech-capture/issues/610)).

## The UI's view model is the DTOs

The UI's core, stores and components work on the contract's DTO types. The UI is a client of the
HTTP API that mostly shows what the bridge says; a model of its own would copy the DTOs and need a
mapper for each. The BFF is where answers are checked against the contract, so what reaches the
browser has that shape. Only the types come from the contract: values and rules come from
`shared/rules`, as in the other cores.

## Settings apply on the next start

`PUT /api/v1/config` only saves; every setting takes effect on the next start of the bridge, and
`GET` shows the ones in use. Before, the buffer size, log level, `allowedHosts` and the Playwright
and MCP settings applied at once, and the listeners' addresses and log output waited. The live path
needed change listeners, a restart-only list, a `restartRequired` answer, resizing the buffer,
swapping the host list and log level while running, and restarting or stopping child services (an
install can take minutes), about 500 lines with tests and docs.

Moving a listener while it runs meant binding the new address before closing the old one, falling
back when that failed, undoing the steps already applied, and ending only the old server's SSE
streams. That is a lot of code for something that happens about once when a VM is set up, where
restarting the bridge is just as easy. One rule for every setting is also simpler to explain than
a list of exceptions.

## A save starts from the file as it is now

`ConfigService` used to read the config file once at the start and write that copy plus every
patch, so a later edit of the file (by hand, `--save-config`, `setup-vm.ps1`) was lost on the next
`PUT`. Now each save reads the file again inside the queue and applies the patch to it. If the file
is invalid then, the save is refused instead of overwriting what the user may be fixing.

`GET /config?view=saved` reads the file again too. It does not fail on an invalid file but answers
with the last good settings: the Settings page reads all views together, so an error would blank it.

A host is checked on save by listening on it (port 0) and closing at once: syntax can't tell an
address of this machine from another one, and a bad `http.host` stops the next start with no API
left to fix it. Only a host the patch changes is checked, so a save that leaves it alone never
fails on it. Not done: restricting `log.file` and `allowedHosts` to the file and flags (an option
in the issue). The start-time fallback is [below](#a-saved-host-that-cannot-be-bound-falls-back-to-loopback).

## A saved host that cannot be bound falls back to loopback

A host that was valid when saved can stop working later (the VM got another address). The bridge
then exited at start, with no API left to fix it. Now `fallBackFromUnusableHosts` checks the hosts
the config file sets with `HostCheck` before anything listens, replaces an unusable one by
`127.0.0.1` for this run and warns ([Configuration](../usage/configuration.md#a-saved-host-that-cant-be-bound)).

- **Only hosts from the file.** A flag or variable (`pinned`) is an explicit request; it keeps
  failing the start, like a busy port from a flag.
- **The file stays.** Rewriting it would hide the problem and could leave the socket voice and the
  bridge disagreeing. `GET /config` shows the host in use; `GET ?view=saved` the saved one.
- **Loopback, not the default.** The default of `http.host` is every interface, and the API has no
  authentication. A specific address may be saved to restrict who reaches it, so the default could
  open more than was saved; loopback never reaches other machines. The API and the web UI still
  work on the VM, which is enough to correct the host.
- **No retry, and no later move to the saved host.** An address can also just be late, for example
  when the bridge starts at sign-in before the network is up. The bridge then stays on loopback
  until it is restarted. Waiting would delay every start after a permanent change, and with it the
  speech capture; moving a running listener is [ruled out](#settings-apply-on-the-next-start).
- **A probe, then the real bind.** Like on save, there is a small gap; if the real bind still fails,
  the start fails as before.

## A TCP port that can't be used is asked for, never picked

When the TCP port is in use or not allowed at startup (on Windows often an excluded port range,
`EACCES`), the bridge asks on the console for another one, listens on it and saves it as `tcp.port`
([TCP capture](tcp-capture.md#listening-and-connections)). Before, it exited, and the only way out
was `--tcp-port` on every start.

- **Never picked by itself.** The socket voice only sends to the port it is set up with. A port the
  bridge chose silently would start fine and capture nothing. The person who types the port is told
  to change the voice too.
- **Listening is the check.** The answer is checked like a `PUT /config` value (no I/O), then the
  real listener binds it; nothing is saved unless that worked. A separate probe first would leave a
  gap before the real bind, and a connection probe can't see `EACCES`.
- **Used at once, unlike every other setting** ([Settings apply on the next
  start](#settings-apply-on-the-next-start)): TCP starts before HTTP, so nobody has read the
  configuration yet, and `GET /config` shows the port really in use. Only `TcpStartupService` can do
  this (`StartupConfig.useTcpPort`, also when the port can't be saved); the HTTP API only gets
  `ManageConfig`. The method takes a port, not a patch: every other setting was handed to its
  consumer when the bridge was built, so changing one here would only make `GET /config` wrong.
- **No question without someone to answer it.** A service, a scheduled task or CI would wait
  forever, so without a terminal on stdin and stdout the start fails as before, with a hint. Nor
  when `--tcp-port` or `SR_SPEECH_TCP_PORT` sets the port: the file couldn't change it.
- Only for the TCP port: the HTTP port is the one clients are configured with, and changing it
  needs no change in the voice.

## `seq` keeps rising across restarts

The first entry of a bridge run gets the run's start time in milliseconds as its `seq`, and every
entry after it the next number. Session ids start there too (API 1.29). A `seq` from an earlier
run is then lower than the new run's, so a client cursor, `since` or `Last-Event-ID` from before a
restart reads the new run from its start, and a session id from before names nothing.

Before, `seq` started at 1 with every run, which made an old cursor point into the middle of the
new run. Every run had a random `instanceId` (status, speech lists, an SSE `bridge` event), and the
client compared it on every read and feed connection and threw `BridgeRestartedError`. That was a
lot of code in both packages for a rare event in development.

Dropping that left restarts silent: a `record()` across one returned only the new speech, so
"nothing else was said" passed, and a wait or `session end` with id 1 acted on whatever session got
that id next. The start time already tells the runs apart, so no new field was needed
([#329](https://github.com/TimoSto/screenreader-speech-capture/pull/329)):

- A `since` that isn't from this run is `truncated`, which every client already treats as "don't
  trust this". `0` stays a normal read of everything.
- Session ids are seeded like `seq` and answer `404` outside this run. Keeping small ids and
  checking the run in the client was rejected: every other caller would stay exposed. The cost is
  long numbers, which the web UI therefore shows last.
- `waitForSilence` asks `status` only after a `truncated` read, to tell a restart from the gap a
  scoped clear leaves behind, and then gives no verdict. Calls where nothing is missing cost no
  extra request.
- A `since` above every `seq` handed out is from a run whose clock was ahead. `GET /speech`,
  `GET /speech/wait` and the stream all read from the start then (API 1.42). Reading nothing was
  rejected: the client couldn't tell such a cursor from one that is caught up. A client that gets
  an entry which isn't after its `since` moves its cursor back, so it doesn't match the same speech
  again, and `waitForSilence` reports a restart
  ([#951](https://github.com/TimoSto/screenreader-speech-capture/issues/951)).

Not seen: a wait from cursor `0` on an empty buffer (fetching the run before every first wait would
cost a request for a case where nothing was read yet), and a timed-out `GET /speech/wait`.

It holds as long as a run records fewer entries, and starts fewer sessions, than it runs
milliseconds, far more than any screen reader says.

The start time is the wall clock, so it can go backwards between a client's cursor and the next
run: a clock step, or a clock that was behind at the start and synced later. The rule for a `since`
above every `seq` covers that while the new run is below the cursor. Once it has passed the cursor,
the two can't be told apart, and an old session id can be given out again. That is accepted:
persisting the last `seq` would not help after a VM snapshot restore, because the state folder
rolls back with the VM.

## A stream announces where it starts

A live feed opened without `Last-Event-ID` (`onSpeech`, `tail`) used to have no cursor until its
first entry arrived. A connection that dropped before then reconnected without `Last-Event-ID`,
and the bridge, asked for new entries only, replayed nothing: what was said in the gap was lost,
and neither side noticed. Now the bridge's first frame on such a stream is a `position` event
whose `id` is the highest `seq` handed out (`SpeechLog.headSeq`, which also counts dropped and
cleared entries; the buffer's `lastSeq` is `null` when it is empty). The client keeps it like the
`seq` of an entry and reconnects with it. The bridge, not the client, supplies the number: it is the
only one that knows it, it needs no extra request, and every SSE client benefits, `curl` and
`EventSource` included.

The same check closes a hole in the `seq` rule above: a `Last-Event-ID` higher than anything the
bridge handed out (from a run whose clock was ahead) is a gap, not a position to wait for, so the
bridge sends `truncated` and the whole buffer instead of dropping every new entry as already
delivered ([the rule](#seq-keeps-rising-across-restarts), the same for every read).

## The client checks the API version on every answer

Every answer under `/api/v1` carries `X-SR-Speech-Api-Version`, and `FetchBridgeApi`
checks it before it reads the body. Before, the services asked `GET /status` once before their
first request (`VersionGate`). For the library that was one request per process, but every CLI call
is a new process, so every command paid a round trip for the check.

Checking the answer instead of asking first is as safe: the client only calls `/api/v1` paths, and
a bridge of another major version either still serves them compatibly (it serves both prefixes for
a while, [Versioning](../usage/http-api.md#versioning)) or answers 404 there, so no request can do
something else than intended. The header is checked before the body because another major version
may shape it differently.

## The client checks only the major API version

The client only refuses a bridge with another **major** API version. The packages are
[released separately](development.md#releases), so a client does meet older and newer bridges. A
newer minor version only adds. For an older one, the client once required a minimum
(`MIN_BRIDGE_API`) and planned a check per function; that blocked calls an older bridge serves well.
Nor does it guard single features: since API 1.25 a bridge refuses a field it doesn't know
([The bridge refuses what it would ignore](#the-bridge-refuses-what-it-would-ignore)), so a call
that needs a newer one fails with a `400` instead of doing something else. The client once guarded
`expectedTarget` (API 1.32) and left out `mark: false` (API 1.34) for older bridges, and explained
their failures; that went once every released bridge spoke API 1.33 or later (versions below 1.0.0
promised no compatibility, [#361](https://github.com/TimoSto/screenreader-speech-capture/issues/361)).

## The speech log owns the buffer and session rules

`SpeechLog` in the bridge's domain holds the entries and the sessions together: it gives out `seq`
and session ids, tags each entry with the current session, caps the buffer, tracks what was
dropped (`truncated`, globally and per session), and forgets an ended session once its last entry
is gone. It also reports every change to the sink it is constructed with, which the composition root
connects to `SpeechEvents`. So no service publishes, and a new use case can't forget to, which would
silently break SSE, waits and the transcript. The services only validate input.

Before, these rules sat in two in-memory repository adapters plus helpers in
`application/support/`, and four services each kept a part of the session rules in step. The
bridge keeps its speech in memory by design, so the repository ports only hid the rules from the
domain. The log also keeps an index per session and drops the oldest entry in O(1), so
`/status`, the session list and reads after a `seq` don't scan the whole buffer (up to a million
entries).

## Sessions warn instead of locking

One screen reader means one current session, so two clients (two Playwright workers, or a person
starting a session from the CLI during a run) would mix up each other's speech. The bridge
doesn't lock a session to its client: a test run that crashes without ending its session would
leave it locked, and every later start would need a forced takeover. Instead clients name
themselves (`X-SR-Speech-Client`), and the bridge warns when one ends or replaces another one's
session, and returns the replaced session from `POST /sessions`. A lease that expires could
come later if parallel workers become a real use case.

Ending a session by id (API 1.27) is not a lock: anyone can still start or end sessions. It only
keeps a client from ending a session it didn't mean. The bridge answers `200` with what it ended
instead of an error, because "already gone" is a normal outcome of cleaning up. The CLI keeps no
state, so a bare
`session end` still ends whatever is current.

Starting with `replace: false` (API 1.46) is no lock either: the client that asks for it gives way,
and every other start still replaces. The web UI always asks for it. Its start button only shows
while no session runs, so a start that ends one is never what the user chose, and a session a crashed
run left behind can be ended there. The bridge has to decide, as the UI's list is up to 3 s old. It
answers `409 SESSION_RUNNING`: a new code, but only a client that sends `replace` can get it. The
start dialog stays open, unlike the one that asks to end a session: it holds typed text, and closing
it under a screen reader user would send the next keys to the page.

## Deleting a session is a 400 for the current one, and sends no event

`DELETE /sessions?session=<id>` refuses the current session and `none` with `INVALID_REQUEST`
(`details.field = session`) instead of a new `CONFLICT` code: it is a bad request for that
parameter, and a new error code would break clients that only know the existing ones. It publishes
no event: the UI polls `GET /sessions`, and a live feed has no deleted-session state to keep.
Entries of the deleted session leave the buffer, so reads without a filter no longer show them.

## Clearing one scope is `DELETE /speech?session=`

The thing removed is the speech, not the session, so the scoped clear is the existing `DELETE
/speech` with the `session` filter every read already takes (without it: the global wipe, as
before). `DELETE /sessions/{id}` would clash with deleting a session, `POST /sessions/{id}/clear`
can't name `none`, and the router has no path parameters. Only the current session and `none` can
be cleared: an ended session is deleted instead (`INVALID_REQUEST`). The `clear` event keeps its
name and carries the scope in its data (`sessionId`, absent for a global clear): feeds of other
scopes don't receive it, an unfiltered feed can drop just that scope's rows, and old clients that
ignore the data still reset, which is safe.

## Speech events are part of the core

`SpeechEvents` (`application/support`) hands the speech log's changes to the streams, waits, captures
and the transcript. It was an out-port, `SpeechEventBus`, with an in-memory adapter. But a wait or
capture needs every entry to have arrived when its time runs out, so the delivery must be done when
`publish` returns. Nothing outside the process can do that, so the port had no second implementation
to allow for, and its rules (the order, what a listener that throws does) are rules the core relies
on. `Clock` and `EventLoop` stay ports: they reach the runtime, which the core may not use.

Tests use the real `SpeechEvents`, not a fake: it does no I/O and takes no time.

## The SSE replay follows the reader

A stream opened with `Last-Event-ID` replays the buffered entries in pages, pausing whenever the
client hasn't read what was written and every few hundred entries, so speech capture and other
requests run in between. Before, the whole replay was written in one synchronous block: up to the
whole buffer, on the event loop that also receives the speech, and over 1 MiB it closed the
stream, so the client reconnected and the same replay started again.

Live entries that arrive during the replay aren't queued: the replay reads them from the buffer,
then switches to the live events. The subscription comes before the first read, so every entry
is either read by the replay or delivered live afterwards. A `seq` cursor (`SeqCursor`, `seq`
rises strictly) holds the position across both: the replay reads on from it after a pause, and live
entries at or below a `since` ahead of the log are dropped. So nothing is missed or sent twice, and
the memory a replay holds is one page.

`SpeechEvents` delivers before `publish` returns: once a wait follows the live events, it has had
every entry recorded by the time its time runs out. When the time runs out while the replay is
paused, it finishes the replay before it answers (`followUntil`). Reading the rest in one block
instead would hold up speech capture, which is what the pauses are for. A capture has no replay: it
[collects the speech as it arrives](#captures-of-native-input-run-on-the-bridge).

A listener that throws ends its follow, during the replay and on a live event, and the owner gets the
error (`onError`). Going on would skip an entry for good: the next one moves the stream's
`Last-Event-ID` past it, so not even a reconnect would bring it back. A `clear` or `session` event
isn't replayed, but the owner learns that the stream broke. The price is that an entry that fails
every time makes the client reconnect again and again instead of skipping it.

How often other work gets a turn is a rule of `followLog`, which every replay goes through, and only
backpressure is the SSE adapter's. So another adapter that calls `watch`, or another service that
follows the log, can't replay the whole buffer in one block. The `EventLoop` port offers just the
turn, which the core can't take itself. Before, it was a `Pace` that counted the entries too: the
rule then sat in an adapter and the composition root, and each service had to be given a factory for
it and pass a fresh one on.

The price of reading from the buffer is that a `clear` or `session` event during a replay comes
between replayed entries, and entries dropped meanwhile get a second `truncated` event.

## The bridge is the single way in

The Playwright server listens on `127.0.0.1`, and clients reach it through the bridge's HTTP
port, on `/playwright`. Before, it listened next to the API on `http.host` (by default every
interface). The API checks `Host` and `Origin` against DNS rebinding and cross-site
requests from the pages the VM's browser opens, but the far more powerful Playwright server
(a browser under remote control) had no such check. Now one place applies one set of rules to both,
and the firewall needs only one port.

The paths are fixed, not secret. The loopback ports stay reachable from inside the VM, so a page
in the VM's browser could still open a WebSocket to `127.0.0.1:3000` directly. A random path
would hide that port only as long as nothing reveals it, and the bridge only claims to protect what
goes through it.

## Cross-site reads are refused, user regexes are not limited

`GET /speech/wait?regex=` runs the caller's regular expression on the bridge's only thread, so a
pattern with catastrophic backtracking stops the bridge. Reads skip the `Origin` check, and a page
in any browser that reaches the bridge could send one with an `<img src>`. The bridge now refuses
requests whose `Sec-Fetch-Site` is `cross-site` or `same-site`
([Host and origin](../usage/security.md#host-and-origin)). That closes every read a foreign page
triggers, not only this one, and costs one header check.

Two limits:

- Browsers send `Sec-Fetch-*` only to potentially trustworthy URLs (HTTPS, loopback). On plain HTTP
  to a LAN address the header is missing and the check lets the request through, so this protects
  loopback and nothing more; the rest stays open, as there is [no authentication](#no-authentication)
  ([#531](https://github.com/TimoSto/screenreader-speech-capture/issues/531)). Unit tests that set
  the header by hand can't show this, so `e2e/ui` tests the browser's own headers.
- The rules are one per surface (`access.ts`: API, services, the UI's data routes, the UI's pages),
  not two booleans. The UI's server calls the API without the browser's headers, so a rule the API
  enforces is only enforced for the UI's data routes if the UI's routes enforce it too
  ([#533](https://github.com/TimoSto/screenreader-speech-capture/issues/533)). The UI's pages
  accept a cross-site page navigation (a link) and nothing else.

The regex itself gets [no time limit](#a-waits-regex-is-not-sandboxed): that would need a worker
or `vm` and a different failure mode for callers who write their own patterns. Whoever can still
send one holds the input endpoints, which run programs on the VM.

## The API contract is valibot schemas

The DTOs in `packages/shared` are [valibot](https://valibot.dev) schemas, and their TS types are
inferred from them. Before, the contract lived in three hand-synced places: the TS types, the
schemas in `docs/usage/openapi.yaml` and the prose in `docs/usage/http-api.md`. Nothing checked them, and they
drifted (a `seq` comment from API 1.6, limits copied into the client).

Now one definition gives:

- the types bridge and client compile against;
- `docs/usage/openapi.yaml`, generated entirely with `pnpm openapi` (the schemas from these definitions,
  the endpoints and prose from `packages/shared/src/openapi/spec.ts`) and checked by a test;
- the client's check of every answer (`checkDto`). A body that doesn't match fails at the boundary
  with the field that is wrong (`INVALID_RESPONSE`), not somewhere inside the client. Unknown
  fields of an answer pass and are dropped, because minor versions may add them;
- the field names the bridge accepts in a request: the request schemas are strict
  ([The bridge refuses what it would ignore](#the-bridge-refuses-what-it-would-ignore)).

valibot because it is small and tree-shakes: it is bundled into bridge and client with `shared`,
so users install nothing extra. The bridge runs a request body's schema (`v.safeParse` in
`typedBody`, `request.ts`) but acts only on the issues about types and keys, not on ranges, lengths
and formats: those are rules of the use cases, which use the same limits and patterns from `shared`.
It words the messages itself, since valibot's quote the received value, and it covers two gaps:
`v.strictObject` accepts an array as an object, and `Infinity` is a number to `v.number`.

The client CLI's `--json` output is described the same way (`packages/client/src/adapters/in/cli/output.ts`):
the tests check every `--json` output against it, and `--help --json` turns it into JSON Schema at
runtime with `@valibot/to-json-schema`, which is bundled into the CLI like valibot. So what an agent
reads about an output can't drift from what the command prints.

The config is checked differently: the bridge's domain reads the same rules table as the schema
([The config rules are one table, read twice](#the-config-rules-are-one-table-read-twice)).

## The core uses the contract's rules, not its wire format

The domain and application of bridge and client depend on `shared`: limits, the key-chord and
text-match rules, value lists. Copying them into the domain would give bridge and client two versions of rules they
must agree on, and copied limits drifted before. But with one entry for everything, nothing stopped
the core from using any DTO, so an API change could reach the model. So the rules have their own
entry without dependencies (`shared/rules`, the folder `shared/src/rules`), the schemas build on
it, and lint lets both cores import nothing else. The timing of a recording is such a rule too
([why](#captures-of-native-input-run-on-the-bridge)).

There is no exception: the config check, which once imported a schema, has
[its own table](#the-config-rules-are-one-table-read-twice) in `shared/rules`.

## The config rules are one table, read twice

`CONFIG_RULES` (`shared/src/rules/config-rules.ts`) says what each setting may hold, as data: a
kind (`int` with its range, `text`, `encoding`, `version`, `hostNames`, `oneOf`, `boolean`) and
whether `null` is allowed. Two readers turn it into a check: `config.ts` builds the API's schemas
from it (so `docs/usage/openapi.yaml` follows), and the bridge's domain checks the config file,
flags and environment variables and `PUT /config` with it (`validatePatch`,
`domain/config/validate.ts`). `Config` and `CheckedConfigPatch` carry one brand, "each setting
checked against the rules" (not that they fit together: that is `assertDistinctPorts`).
`validatePatch` makes a checked patch, `mergeConfig` makes a `Config` from a `Config` and a checked
patch, and `settingsOf` takes a checked patch from a `Config`; `DEFAULT_CONFIG`, the one `Config`
asserted by hand, is checked against the rules by a test. So a literal, a parsed file or a request
body can't become a `Config` without the compiler noticing. Lint lets only `domain/config` cast to
either type. The brand guards against slips, not intent: it survives an object spread
(`{ ...config, tcp: … }`), and lint goes by the name, so an alias or `ReturnType<…>` passes it.

Rejected: a definition of the rules in the domain next to the schemas, kept in step by an
equivalence test, so a limit could change in one and not the other
([#138](https://github.com/TimoSto/screenreader-speech-capture/pull/138) removed that), and the
domain validating with `ConfigPatchSchema`, which is one definition but imports the wire format
([#351](https://github.com/TimoSto/screenreader-speech-capture/pull/351)). With the table every
limit, pattern and value list has one home.

The readers can still differ in what a kind means (the integer check, a blank string), so
`validate.agree.test.ts` requires the same verdict and field from both, and lists where the domain
is stricter on purpose: valibot's `v.strictObject` takes an empty array as an empty section.
`PUT /config` and flags refuse that; the config file may still hold one, since earlier releases
accepted it ([The config file tolerates unknown settings](#the-config-file-tolerates-unknown-settings)).

The domain words its messages (`tcp.port: must be a whole number from 0 to 65535`), like
`typedBody` does for the other requests; the `field` is the setting's dotted path, as before. For an
unknown setting in a `PUT`, the request check answers first, with its own message. Unknown settings
of the file are [set aside before the check](#the-config-file-tolerates-unknown-settings). A change
to the table still changes what a config file may hold; values at the settings' limits stay
accepted (`validate.test.ts`).

## The error texts live in `shared/rules`

`toError`, `errorMessage` and `errorDetail` turn what was thrown into an `Error` or text. Bridge and
client each had them in `domain/errors.ts`, and the UI's BFF a copy of `errorMessage`. They are not
part of the API contract, but they have no dependencies, every core needs them, and `shared/rules`
is the one entry all cores may import, so they are in `shared/src/rules/error-text.ts` and every
layer imports them from there. The domains don't re-export them: one home, no wrappers. Anything
that is more than these three lines (an error class, a kind) stays in the hexagon that owns it.

## Domain errors are kinds, the HTTP adapter maps them to codes

`AppError` used to carry the API's wire codes (`INVALID_REQUEST`, `NOT_FOUND`, …), pinned to
`ERROR_CODES` by a type test. The domain and application then spoke the HTTP API's language, and a
second driving adapter would have inherited its vocabulary and its versioning. Now they raise a
`kind` (`invalid`, `not-found`, `unavailable`, `input-disabled`, `focus-failed`, `wrong-window`,
`config-file`) and
`adapters/in/http/errors.ts` maps it with `KIND_CODE`, an exhaustive record, so a new kind fails
`pnpm typecheck` until it has a code. The wire format did not change. `details` (`field`, `target`,
`session`) is still the body's shape, so its type allows only plain values. An error that carries a
part of the model is a class of its own with typed fields, and the HTTP adapter maps it like any
answer: `WrongWindowError` (`toWrongWindowDetails`). A new field of the foreground window then
doesn't reach the API by itself.

The API version follows the same rule. The composition root used to hand `API_VERSION` to
`StatusService`, whose `Status` carried it only for the HTTP adapter to write back out. Now `Status`
has no `apiVersion`: `toStatusDto` writes `API_VERSION`, as `HttpServer` does for the version header.

## A port's own error class lives in its port file

The bridge's domain raises only `AppError` kinds: the expected failures of the model. An error class
that belongs to one port's contract is declared in that port's file, next to the methods that throw
it: `StartupError` and its subclass `PortUnavailableError` in `ports/out/listener.ts`, and
`ConfigError` (an invalid setting before anything starts) in `ports/in/prepare-config.ts`. They are
not model rules. `StartupError` only says how a start failure is logged (without a stack), and
`ConfigError` is the failure of preparing a start. While the bridge runs, the same broken file is an
expected failure of `ManageConfig.update`, so `ConfigService` turns it into a `config-file`
`AppError` with its message, the file and, if one is invalid, the setting.
[#595](https://github.com/TimoSto/screenreader-speech-capture/pull/595)
had moved both into `domain/errors.ts` to keep classes out of port files, but `PortUnavailableError`
already lived in one, and every importer (services, `adapters/common`, the composition root, through
`main.ts` the CLI) may import ports.

It was `unavailable` (`503`) until
[#950](https://github.com/TimoSto/screenreader-speech-capture/issues/950): clients retry that, and
retrying can't fix a file. The HTTP code is `CONFIG_FILE_UNUSABLE` (`409`, not `400`: the request is
fine). An unwritable file shares it: the caller does the same, fix the file on the bridge's machine,
and the message says which it is.

## A server the application starts is an out-port

`HttpListener` and `PortListener` (`ports/out/listener.ts`) are out-ports, although the adapters behind
them, the TCP listener and the HTTP server, are driving adapters: what they receive goes in through
`RecordSpeech`, `TrackConnections` and the other in-ports. The two directions are different things. An
in-port is how the outside calls the application; a port is out when the application calls the
outside, and here it does: `BridgeLifecycleService` and `TcpStartupService` decide when a server
opens, on which port, and when it closes. So the start/stop contract is an out-port, and the adapter
implements both it and the use of the in-ports. A review proposed moving it to
`application/contracts/` (it is used by two services only); that would leave the errors of
[the port file](#a-ports-own-error-class-lives-in-its-port-file) behind, and `adapters/common` may
not import `contracts/`, so it stays.

Whether the web UI loaded is part of what starting the `HttpListener` returns. It is final then, only
the ready report needs it, and `GET /status` stays as it is.

## The config file tolerates unknown settings

A setting the bridge doesn't know used to stop the start. So a config file saved by a later 1.x
release, with one new setting, would have blocked going back to the release before it, on a VM where
nobody may be watching. Now the bridge warns, ignores the setting and keeps it on every save, so the
later release finds it again. A typo in the file is only a warning for the same reason.

`PUT /config` and flags stay strict ([The bridge refuses what it would ignore](#the-bridge-refuses-what-it-would-ignore)):
there the caller gets the error at once and nothing is lost.

Only names are tolerated, not values. So a later 1.x adds a new setting under a new key and doesn't
widen what an existing key takes (a new log level, a larger range): an older bridge would refuse the
file. The same holds the other way: a release doesn't narrow what a file may hold. When the config
check moved into the domain ([#589](https://github.com/TimoSto/screenreader-speech-capture/issues/589)),
an empty array as a section, which the schema had taken for an empty one, stayed allowed in the file.

The client treats unknown settings in `client.json` the same way, but checks each value only when a
call uses it (`storedValue`, [#1100](https://github.com/TimoSto/screenreader-speech-capture/issues/1100)):
the library doesn't use `output`, so a wrong one must not stop a test run. The bridge uses all of its
settings, so it checks them all at the start. This limits the damage of a widened key and doesn't
make widening safe: an older CLI without `--json` still refuses an `output` it doesn't know, since
falling back to text would quietly change the shape.

## The socket voice stays the only capture source

The application's status has a `tcp` section (listener address, `encoding`, connections), and
`StatusService` falls back to `config.tcp` before the listener has started. The architecture
review suggested a source-neutral `capture: { sources: [...] }` model, so another capture source
(for example an NVDA add-on) would only be a new driving adapter.

It stays as it is: the SAPI socket voice is and will remain the only capture source, because it
works the same for JAWS and NVDA without touching either. A source-neutral model would add an
abstraction with one implementation. If a second source ever comes, that change starts here.

## Child process trees are killed by the bridge, not the OS

On Windows, the children of a killed process live on, so the browsers of a crashed Playwright
server would stay behind. A Job Object (`KILL_ON_JOB_CLOSE`) would make the OS end the whole tree
even if the bridge dies, but Node can't create one without a native addon, and the bridge
shipped none when this was decided (the VM has no compiler). It now has `koffi` as an optional
dependency ([window focus](#the-bridge-focuses-browser-windows-it-started)), so a Job Object is
worth another look.

Instead the bridge does it itself: `taskkill /T /F` raced against a 5 s limit, and a synchronous
kill of every tracked tree right before a forced exit (watchdog, second Ctrl+C).

A kill that fails is reported, not hidden: `RunningProcess.kill()` resolves with `ended` or
`gave-up`. The supervisor logs `gave-up`, the child stays tracked for `killAllNow`, and a child that
can't be ended after the readiness timeout counts as a crash instead of leaving the service in
`starting`.

`taskkill /T` doesn't go by parent IDs alone, so a reused process ID doesn't make it end foreign
processes ([#1133](https://github.com/TimoSto/screenreader-speech-capture/issues/1133)). Microsoft
doesn't document this, so it was checked on Windows Server 2022 (build 20348): a process that got
the ID of an orphan's exited parent was ended with its real child, and the older orphan survived.
Checked in one run, with the orphan directly below the killed process; the script is in the issue.

Not covered, on purpose for now: the orphans of a child that already died on its own. `taskkill
/T` can't reach them through the dead parent. A lookup in the process table (PowerShell
`Get-CimInstance Win32_Process`, descendants by parent pid and creation time) would find them, but
it is unverified that they exist: Playwright starts Chromium over a pipe, and Chromium usually
exits when the pipe closes. Check on the VM (kill the run-server with a browser connected, see if
`chrome.exe` stays) before adding it. Also not covered: a bridge killed with no chance to run
code (Task Manager, log off). The next start refuses to use a port such an orphan still holds,
instead of treating the orphan as its own service. A small helper process holding the Job Object
would close that.

## A wait's regex is not sandboxed

A `regex` wait runs on the capture path, so a catastrophic pattern (`(a+)+$`, `.*.*.*.*!`) blocks
the event loop while it runs. The bridge only limits the length and rejects an empty pattern. A
nested-repeat check was tried and dropped: it can't prove a pattern safe (`.*.*.*.*!` passed it),
so it only gave false confidence. A linear-time engine (`re2js`) would fix it, but adds a
dependency and a different syntax to a developer tool whose callers write their own patterns.
A slow pattern is the author's to fix.

## The bridge supervises Playwright and installs its version

Supervising the Playwright server stays part of the bridge, although it captures
no speech, and so does installing the configured Playwright version: a Playwright client needs a
server of its own version, so a fixed bundled server would shut out every other client. The rules
of the state (which counts reset when, restarting or giving up) are the domain's `ServiceRun`;
`SupervisedService` in the application holds readiness, the timers and the generations that make
older callbacks do nothing; the processes are behind the `ProcessRunner` out-port.

A failed install is retried without end, apart from the crash limit: a bridge started at logon may
be there before the network, and restarting the bridge to try again drops the recorded speech. The
price is that a permanent cause (a version that does not exist, no npm) is retried for ever too, at
most every 10 minutes. The state stays `crashed`, so `failed` still means that the bridge gave up.

## Services stay where they hold a rule

A service that only forwards calls has no reason to exist: `CaptureService` just passed each call
to `ConnectionState` and added the time, so `ConnectionState` now takes a `() => Date` and is the
`TrackConnections` implementation itself. The other services were reviewed and stay, because each holds
a rule the composition root must not hold: `BridgeLifecycleService` (startup and shutdown order,
idempotent stop, error aggregation), `PlaywrightService` (whether the configuration starts the
Playwright server, and why it can't be reached: disabled or not running), `StatusService`, `SpeechService` (`RecordSpeech`) and the
client's `ClientConfigService` (source precedence). The layer rules in `eslint.config.js` stay as they are.

With Playwright as the only child service, the registry for several (a name as the key of each
table, loops over one item) is gone
([#966](https://github.com/TimoSto/screenreader-speech-capture/issues/966)). A second one would
reuse `ServiceRun` and `SupervisedService`, which don't know how many services there are.

## The web UI is a SvelteKit BFF inside the bridge process

The UI is a SvelteKit app with `adapter-node`. Its server code (a backend for the frontend) calls the
bridge's public HTTP API over loopback; the browser never calls the API directly. The bridge loads the
built handler in its own process and serves it on the same HTTP port as the API.

1. **One contract.** The BFF is a client of the public API like any other (every answer is checked
   against the schemas in `shared`), so the UI can do nothing a client can't, and `packages/ui` imports
   no bridge code.
2. **One port, one lifecycle.** No CORS, no extra port to configure or open in the firewall, and the UI
   starts and stops with the bridge (`startBridge`).
3. **Shipped in the bridge package.** The build output is copied to `dist/ui` and has no runtime
   dependencies, so `npm i -g @screenreader-speech-capture/bridge` is the whole install.

Costs: the UI is a server, not static files, so it runs in the bridge's Node process (a crash in a
load function is caught by SvelteKit, not the bridge); and the UI needs the bridge's API to be up,
which is true whenever the bridge runs. Considered and rejected: static files with the browser calling
the API (no place for server-side logic or later authentication), a separate port (more configuration
and a second origin), and a supervised child process (heavier than needed for a handler).

## The UI builds its own lists instead of using `md-list`

`md-list` renders a `<ul>` in its shadow DOM and `md-list-item` an `<li>`, so the accessibility tree
becomes `md-list > ul > md-list-item > li`, which axe rejects and which can't be fixed from outside.
So lists are our own elements, styled with the theme tokens (like the navigation rail); Material Web
stays for icon buttons, dialogs and text fields. The sessions list is a `listbox` of `button` options
([guidelines](web-ui-design/DESIGN.md#sessions-pane)), so a row holds no action of its own: an option
can't contain another interactive element, and ending a session is a button in the pane's header.
The options sit in the listbox with no `group` around the session rows: with one, NVDA's browse mode
reads every option and repeats the list's name on each line. Without it, NVDA reads the selected
option like a native list box, and the others are reached in focus mode. So the listbox itself
scrolls, with "Records outside sessions" sticking to its bottom: a scrolling box of its own would
need that role to stay out of the tab order.
Icon buttons carry `aria-label` and a `title`.

The axe checks (`packages/ui/src/test/axe.ts`) turn off `label-content-name-mismatch`, which wants all
visible text in the accessible name, as one run of words. It flags two things we keep:

- The icon ligature text (`add`, `stop`), which is a glyph and not a visible label.
- The rows of the sessions list. A row's name starts with its visible title, which we consider the label
  (WCAG 2.5.3), so speech control can use it. The line below is metadata, and the name words it for
  listening: "Session 6" and "run agent-1" say what the values are, "#6" and "agent-1" don't. It also leaves
  out the numbers that keep changing, or the screen reader would read the focused row again each time, and
  that speech would add entries. `ListItem.svelte.test.ts` checks that the name starts with the title.

## The UI hides what Material's fields draw from the screen reader

Material Web's text fields and selects (2.5.0) give the control its label as `aria-label` and the
supporting text as a hidden description, and also draw both as text a screen reader reads. So NVDA
and JAWS read the label, and JAWS the supporting text, twice in browse mode; in a select
`role="combobox"` is on the whole field, so the label and the supporting text are also its value
and are said again on focus
([#684](https://github.com/TimoSto/screenreader-speech-capture/issues/684)).
`lib/components/material-field.ts` sets `aria-hidden` on the drawn label and supporting text
(except while that is the error alert). NVDA doesn't read a description in browse mode, so the help
is put back as a visually hidden copy after the field, which the control's `aria-describedby`
points to, as a native field's help. The character counter is hidden and left out: a native field
says nothing of its limit either. It patches the class once
rather than each element, with no observer: Lit calls `updated()` after every render, and only the
help's text and the alert's role change. It uses Material's internals, so
`material-field.svelte.test.ts` pins them and fails when an update of `@material/web` changes them.
Native fields styled like Material would avoid the internals, but have to rebuild the outlined
field's look and states.

## A refused field that gets the focus has no alert

Material's error text is a `role="alert"`. When the settings form moves the focus to the refused
field, the field's description already holds the error, so the alert said it a second time, and in
one run JAWS said only the alert, not which field or that it is invalid. `SettingsForm` therefore
marks such a field (`ERROR_READ_ON_FOCUS`) and `material-field.ts` leaves the role out. With the
focus already on the field (Enter in it) nothing else says the error, so it stays an alert. Fields
refused in the same save that don't get the focus keep theirs. The drop didn't happen again in 10
runs with the alert either, so that the alert caused it is not shown; the second reading is (10 of
10 with JAWS, none without the role).

## The UI's server build is self-contained

`adapter-node` leaves a package's `dependencies` external, but the bridge ships `dist/ui` without a
`node_modules` (a global install only has the bridge's own dependencies). So `packages/ui/vite.config.ts`
bundles what the server code imports (`ssr.noExternal`), and `packages/bridge/tsdown.config.ts` fails the
build when a bare import is left in `ui/build/server`.

## The UI's adapter-node variables carry a prefix

The built handler reads `ORIGIN`, `ADDRESS_HEADER`, `HOST_HEADER`, `BODY_SIZE_LIMIT` and the like from
`process.env` when it loads, and an invalid value throws. Inside the bridge process, a generic variable on
a VM or CI host would break the UI with no obvious cause. So the adapter in `packages/ui/vite.config.ts`
sets `envPrefix: 'SR_UI_'`: the handler reads only `SR_UI_*` (`ui-mount.ts` sets `SR_UI_PROTOCOL_HEADER`, named in `shared/src/ui-host.ts`;
a standalone UI server takes `SR_UI_ORIGIN`, `SR_UI_HOST`, `SR_UI_PORT`, …).

## The speech table follows live scopes over SSE and reads ended sessions once

A live scope opens the bridge's stream through the UI's relay with `since=0`, which replays the
buffer and then follows, so there is no race between a history fetch and the stream. An ended
session never gets entries, so it is read once and no connection is held open
([data path](architecture.md#the-speech-tables-data-path)).

The relay passes the bridge's response body through untouched instead of parsing and re-framing events,
so the UI can't drift from the bridge's SSE format ([flow](../usage/flows/sse.md)). It only puts an SSE
comment before it: SvelteKit sends the headers with the first piece of the body, and without one the
browser would not see the stream open until the bridge has something to say.

## The header's status speaks only after Refresh

The status chips say their state as text (`Playwright 1.65.1, crashed`), so reading a page hears a
problem with them. The header's live region used to hold the same words whenever something was
wrong, and say all read it right after the chips: every problem twice. It also kept its text after a
retry that failed again, so nothing was announced ([#406](https://github.com/TimoSto/screenreader-speech-capture/issues/406)).

Now the region is empty on load and speaks only the result of **Refresh status**: "Bridge still
unreachable." or "Bridge connected." with the services in trouble. It is emptied before each
retry, so the same result is spoken again, and a few seconds after it, so a later reading doesn't
repeat it next to the chips. There is no polling, so a refresh is the only change after load.

A refresh that reaches the bridge takes the button away. If it had the focus, the focus goes to the
status itself (a `tabindex="-1"` container around the chips), not the page's body ([#407](https://github.com/TimoSto/screenreader-speech-capture/issues/407)): the
chips' list doesn't exist while no service runs. Keeping the button shown at all times would avoid
that, but the header shows it only when there is something to recover from.

## The speech table is a real `<table>`

The design's mockup drew the rows as a `div` grid with an `aria-hidden` column header. A `<table>` with
`<th scope="col">` gives screen reader users (this tool's users) row and column navigation, so the UI uses
one. The time and seq columns are as wide as their text (`seq` is a 13-digit number). In a narrow log the
seq column goes out of sight, but not out of the table: its contents are visually hidden and its cells
take no room. With `display: none` a screen reader lost the column, while NVDA still said the table had
three, and a narrow or zoomed window has to say the same as a wide one. The sticky header needs
`border-collapse: separate`, or its borders scroll away.

## Small windows scroll the page

The app is as high as the window, and the log gets what the other areas leave. Zoomed in, that was
nothing: 0px in a 1280x1024 window at 200% with the sessions open. Below 800px width or 500px height the
app's height is therefore free: the areas stack and the page scrolls. WCAG 2.2 asks for it at 320 CSS
pixels, a 1280px wide window at 400% (1.4.10 Reflow).

- **No cap on the zoom.** CSS can't read the browser's zoom: 400% looks like a phone or a small window. And it
  would take back what someone with low vision chose.
- **The log keeps its own scroll area, with a fixed height.** With only a minimum it would grow with its rows,
  so it would never scroll, and following the newest row and **Jump to latest** would stop working. It is lower
  than the window, so there is always page beside it to scroll.
- **The sessions don't collapse by themselves.** That would change what a screen reader reads and what
  the browser remembers. They get a limited height instead. The DOM order is the same in every window.
- **The status chips are only an icon**, so that they stay on the title's line: with its label, a chip took a line of
  its own from the page. Each state has an icon of another shape, because color alone must not tell them apart
  (1.4.1 Use of Color, [#1071](https://github.com/TimoSto/screenreader-speech-capture/issues/1071)); `crashed` and
  `failed` share one, both mean "go and look". The tooltip and the screen reader still have the text, and in a
  Windows contrast theme, which drops the chip's colors, the label stays.
- **The log's heading wraps** instead of being cut off. The `seq` column still goes out of sight ([why](#the-speech-table-is-a-real-table)).

CSS has no variables in media queries, so every component that changes repeats the query.

## The add-marker action only shows where the marker would land

`POST /api/v1/markers` has no session parameter: the bridge files a marker under the current
session, or outside any session when none is current. So the log offers the action (`canAddMarker`)
in the current session, and in "Records outside sessions" while no session is current. In "Records
outside sessions" while a session is live, and in an ended session, it is hidden: the marker would
appear in a different log than the one on screen. A button that is there but does something else
would be worse than none.

## The UI theme lives in the browser, not in the bridge config

The color theme (light, dark, high contrast, dark high contrast) is a property of the person and the
browser looking at the UI, not of the bridge, and several browsers can open the same bridge. So it is kept
in `localStorage` (`sr-theme`) and the bridge config and API don't know about it. An inline script in
`app.html` applies it before the first paint. `prefers-color-scheme` is ignored on purpose: the UI starts
light, and a high-contrast need is an explicit choice.

## A UI opened on the bridge's machine hides its log from the screen reader

The screen reader reads the machine it runs on, so the UI opened there would speak its own log rows into
the log (`Records outside sessions`, `#<seq>` cells). `aria-live="off"`
isn't enough: JAWS still reads changes inside a focused region. The bridge's UI handler sets `x-sr-bridge-local: 1` on a request whose peer
address is loopback or one of the machine's own interface addresses (a page opened on the VM through its LAN IP comes from that IP, not from loopback) and removes the header from every other one (so a client can't send it); the BFF's
`hooks.server.ts` turns it into `locals.local`, and `SpeechLog` then marks what is inside its scroll
area `aria-hidden`; a warning banner above the log says why. The scroll area stays named and
a tab stop, so the keyboard can scroll it ([#988](https://github.com/TimoSto/screenreader-speech-capture/issues/988)). The
`aria-hidden` is on a wrapper inside it, not on the scroll area: a focused element is read despite
`aria-hidden`. Focusing it records its name once, which can't loop. It is `role="application"`
there, not a region: in browse mode NVDA keeps the arrow keys and speaks at every press ("blank"),
and each of those is a new row. On an application it switches to focus mode by itself, so the keys
scroll in silence. With its rows hidden there is nothing to read in browse mode. There is no grid keyboard pattern
for the rows, here or remotely: a focused row or cell would be read and recorded on every arrow
press, and elsewhere the native table already gives a screen reader table navigation, which
`role="grid"` would replace with keys the UI had to build for rows that have nothing to activate.
A page opened from another machine is unchanged.

Only a log that can grow is hidden ([#1028](https://github.com/TimoSto/screenreader-speech-capture/issues/1028)).
Showing it with a warning isn't enough: NVDA reads a page by itself after loading, and on a log that
showed its rows (`e2e/screenreader/monitor/exposed-log.spec.ts`, NVDA, December 2026) that didn't end. It said about
three utterances per row, so after 45 seconds it was at row 72 of 237, reading rows about its own
reading. The rows of an ended session are fixed, and **Pause log** fixes those of a live one: the
speech store keeps a snapshot while the feed goes on behind it, so both are shown to the screen
reader. The voice in use doesn't decide it, although an audible one can't cause a loop: the bridge
only learns of the socket voice when it speaks. A proxy that connects from the machine
itself makes remote viewers look local.

The speech test on **Setup** needs no hiding ([#1054](https://github.com/TimoSto/screenreader-speech-capture/issues/1054)):
it ends by itself, and the voice check store publishes what it collected only once it has stopped listening. So
neither "Speech arrived." nor reading the list can add to it. Showing entries as they arrive would mean
hiding visible text until the end, to save about a second. This holds on every machine, so there is one behaviour.

## The Settings page saves by section and leaves access settings out

The Settings page is one scrolling page of topic sections, each saved on its own. One tall form per
setting made the page several screens long; one Save for the whole page puts the button far from the
edit and lets one refused value block unrelated ones; autosave would save half-typed values. The
restart consequences are collected in one box, since every bridge setting waits for a restart.

Settings that can cut people off from the UI or weaken access protection (`http.host`, `http.port`,
`http.allowedHosts`, `tcp.host`) get no field: a wrong value saved from the UI might not be
reachable from the UI any more. `log.consoleSpeech` can start a speech feedback loop, and ports of
the child services, the log file and the line limit are rarely needed. All stay flags and config
file settings.

## The UI reads through its own routes, not SvelteKit's remote functions

A remote function (`query` in a `*.remote.ts`) replaces a `+server.ts` route and its `fetch` adapter
with one typed function. The sessions list was one for a while, to see whether it pays off. It didn't:

- Its answer never saved a request. Kit leaves a query awaited in a server `load` out of the page, and
  the list is read again every few seconds anyway. The page seeds the store with the load's data, as
  for every other resource.
- Route and adapter already share the answer's type through `RouteAnswers`.
- It is behind an experimental flag, and its path (`/ui/_app/remote`) needed its own place in the
  bridge's [check of cross-site reads](../usage/security.md#host-and-origin), the lint rules and the test stubs.

So every read goes through `/ui/api/*`. Svelte's experimental async mode (`await` in components) stays
off too.

## The Setup page repeats the short setup steps

The commands and screen reader steps of [VM setup](../usage/vm-setup.md) exist twice: in the docs
and under [Setup instructions](../usage/web-ui.md#instructions) in the UI. One home per fact is the
rule, but the page fills in what the docs can't (the voice for the port the bridge listens on, the
URL, the Playwright version, the firewall port) and has copy buttons. Rendering the Markdown into
the UI would need a build step and placeholders in the docs for a few short lists. The docs stay the
home, only short steps that almost everyone needs are repeated, and a test checks that the commands
match (`lib/core/instructions.test.ts`).

## The setup script stores the port through the bridge

[`setup-vm.ps1`](../usage/vm-setup.md#setup-script) has to set `tcp.port` when the voice uses
another port. It doesn't write `config.json` itself: a second writer in PowerShell would repeat the
file's path, format, checks and backup, and could drift from them. `--tcp-port` in the shortcut was
no alternative either, as a flag wins over the file on every start, so the Settings page couldn't
change the port. Hence [`--save-config`](../usage/configuration.md#saving-flags-to-the-config-file).

The script is not shipped in a package or release, because it runs before the bridge is installed.
It only ever adds firewall rules: changing or removing one could cut off access somebody set up.

## The bridge is updated by a shortcut, not from the web UI

A button in the web UI that updates the global install was considered and not built:

- The bridge would have to exit first, as Windows can lock its loaded native modules. So a launcher
  would have to run on every start, and its protocol with the bridge would have to stay compatible.
- If the update fails, the UI is gone too, and somebody has to go to the VM anyway.
- One click in a browser could interrupt another person's test run, and a new Playwright version
  breaks test projects until they install it too.
- The endpoint would be part of the [frozen API](#the-answers-of-the-api-are-frozen).

Instead, [`setup-vm.ps1`](../usage/vm-setup.md#updating-the-bridge) creates the shortcut **Update
screenreader speech capture**, which runs a copy of the script with `-UpdateBridge`. It checks what
npm doesn't: npm reports success with a Node.js that is too old and without the optional native
packages. It doesn't go back to the old version by itself, because that is a second install that can
fail like the first.

Worth another look if people update several VMs they can't easily reach. Then install the new version
next to the old one, check it, and only then switch.

## The agent skill is a Claude Code plugin from this repo

The skill lives in `packages/client/skills/`, next to the client whose CLI it teaches. The repo is a
plugin marketplace ([`marketplace.json`](../../.claude-plugin/marketplace.json)) with one plugin, and
its source is the skills folder, so an install copies only the skills. A further skill is a new
folder and a line in `plugin.json`. The npm package doesn't ship the skill until
[`install-skill`](../ROADMAP.md#m6-agents-) exists.

The plugin has no `version`, so it is versioned by commit: a change to the skill reaches users
without a release. It can then be newer than the installed CLI, so the skill tells the agent that
the CLI's `--help` wins where they disagree.

An installed plugin has no `docs/` folder. The skill therefore links the docs by URL, and what an
agent needs during a test is part of the skill. The table of failures and next steps lives only
there ([`when-a-step-fails.md`](../../packages/client/skills/references/when-a-step-fails.md)),
and the docs link to it: an exception to "each fact has one home in `docs/`".

## Skills share references at the plugin root

What more than one skill needs (preflight, logins, focusing, keys, reading speech, judging, failures)
lives once, in [`packages/client/skills/references/`](../../packages/client/skills/references/). What
only one skill needs stays in its own folder. Shared files don't link into a skill.

Skills link them by relative path (`../references/x.md`), not through `${CLAUDE_PLUGIN_ROOT}`: Claude
Code documents that variable for `SKILL.md`, not for the files it reads later, which link each other.
Relative links also work on GitHub and in a copy made without the plugin. Copies per skill made at build
time and a skill that only loads text were the other options; both add a step for the same result.

## The skills notify through hooks in their frontmatter

A [desktop notification](../usage/agents.md#notifications) tells the user that Claude waits for them. Claude
Code's hooks trigger it, not an instruction in the skill: Claude can forget an instruction, and can't follow
one while a permission prompt is open. The hooks are in each `SKILL.md`, not in a `hooks/hooks.json`, which
would notify in every session of everyone who has the plugin.

- `Stop` covers the questions the skills ask as plain messages, `PermissionRequest` the permissions and the
  question dialog. A turn that ends without a question notifies nobody: a finished report or a pause
  isn't urgent, and a notification at every turn's end would teach the user to ignore them. Claude Code 2.1.346 didn't run a `Notification` hook that a skill declares.
- All run one Node script ([`notify.mjs`](../../packages/client/skills/scripts/notify.mjs)) without a shell, so
  quoting is the same on every system. The client needs Node anyway.
- The question can quote the tested page, so its text reaches the system's notification command only as
  arguments or environment variables, never inside a script.

## The bridge refuses what it would ignore

The bridge used to read the query parameters and body fields it knew and drop the rest. So a typo or
an empty variable changed what a request did, without an error: `DELETE /speech?session=` wiped the
whole buffer, `POST /sessions/end` with a session id ended whichever session was current, and a wait
with `sessionId=7` matched any session. For a test or an agent that is a wrong result it can't
notice. It would also make later guards unsafe: an older bridge would ignore a new "only if"
parameter and act anyway. Starting to refuse input after the major release would have been breaking.

So every route declares what it reads ([Requests](../usage/http-api.md#requests)), and the router
checks it before the handler runs: a new route takes nothing until it lists something, and no
handler can forget the check. The body's field names come from the shared request schemas, and a test
holds the query names and body schemas equal to the OpenAPI spec.

The cost: a client that sends something from a later minor version gets a `400` from an older bridge,
where it used to get a result that left it out. That is the intent. It changed behaviour in a minor
API version (1.25), accepted because no released client or web UI sends anything now refused.

## A client that gives up cancels its input

The client timed out after 10 seconds while the bridge kept pressing keys, and sent queued input
long after its client had left, into whatever had the focus by then. An agent read "not reachable",
sent the keys again, and they arrived twice.

Input is only right at the moment someone asks for it. So the bridge treats a closed connection as
"don't send the rest" ([behaviour](../usage/native-input.md#when-the-client-gives-up)), and the
client waits as long as the request can take, with a fixed allowance for the queue
([Input requests](../usage/client-api.md#input-requests)). A queue deadline on the bridge wasn't needed:
a client that gives up cancels its queued input. The bridge watches the socket, not the response,
which never closes for a connection that closed earlier or for a pipelined request. Chords are
never cut, so no modifier stays down.

The cost: an older client, which gives up after 10 seconds, now gets part of a long sequence where
all of it used to arrive after it reported failure; so does a script that stops waiting
(`curl --max-time`). It changed behaviour in a minor API version (1.26), accepted because input that
arrives unannounced is worse than input that visibly stops. Requests over 5 minutes hit the limit of
`fetch`; a second transport for them wasn't worth it then, and the client
[got one later](#requests-longer-than-fetch-waits-use-nodehttp).

## One shutdown signal

Waits, captures and native input end at shutdown, so their requests answer `503` before the
connections close. Each service used to keep its own set of pending requests and a `closed` flag,
and the lifecycle service called them in a fixed order. Now one `AbortSignal`, aborted when the
shutdown begins, covers all of them; the order doesn't matter, because one `abort` runs every
listener before any rejected request goes on. A request combines it with its client's signal
through `linkSignals`, which takes its listeners off again when the request ends. Not
`AbortSignal.any`: against a signal that lives as long as the bridge, it kept memory for every
request (Node 25.9: about 18 MB more heap per 100,000 signals; own listeners, removed: flat).

## Requests longer than fetch waits use `node:http`

Node's `fetch` gives up when an answer's headers take 300 s, whatever the request's signal allows.
The bridge answers an input request once it is done, which for a long capture or key sequence can
be later. The client sends a request whose timeout is over 300 s with `node:http`, which only its
signal ends.

Rejected: a lower maximum (breaks the API for long captures); headers sent before the answer (the
status code couldn't tell of a later failure); `undici` with its own timeouts (a new dependency of
the published client).

## Playwright is a peer dependency with a range

The client declared `@playwright/test` as an exact peer dependency while the bridge's Playwright
version can be chosen. A project on another version couldn't install the client, and every
Playwright upgrade needed a client release first.

A published `peerDependencies` entry says what the user's project may have, so it is the one place
where a range replaces the exact pin; the `devDependencies` entry stays exact. The floor, 1.62.0, is
installed and type-checked in CI and was run against a bridge on that version; lowering it later is
harmless, raising it breaks projects. The ceiling is the next major, so a new minor needs no client
release; it is untested until CI's second version moves there.

That the two ends match is checked at run time ([Version](../usage/playwright-server.md#version)), and
only to explain: Playwright's server refuses a mismatch anyway. So the fixture skips the check
when it can't read the status (an older bridge it still works with would fail the schema), and never
fails a connection that would have worked.

## The answers of the API are frozen

The DTO schemas list the values an answer may hold, and the client refuses another one
(`INVALID_RESPONSE`), which ends a live feed. That is already so in a published client. So within a
major API version no such list grows, and a field an answer has stays required; a field added to an
existing answer is optional in its schema, with a default in the client, because an older bridge
doesn't send it. A field also keeps its type and limits, in both directions: wider, and published
clients refuse a newer bridge; narrower, and new clients refuse an older one.
`packages/shared/src/openapi/freeze.test.ts` pins all of it, one line per field. A file snapshot was
rejected: a `vitest -u` meant for [the client's](development.md#the-public-api-and-the---json-output-are-pinned)
would accept the break. Answer arrays have no `maxItems`: a published client checks it, so the
bridge could never return more. (Clients before 1.0.0 still check the 10000 of a capture.) The limits of `Config` answers are not
pinned, so a setting's range can grow: the client doesn't read them, and the UI ships with the
bridge. Error codes and event types
stay open, because every client has handled unknown ones from the start. A more tolerant client was
considered and not built: it wouldn't help the clients already published.

## Modifiers are held for 250 ms

`NativeInputService` holds a chord's modifiers for 250 ms after its key
([#1014](https://github.com/TimoSto/screenreader-speech-capture/issues/1014)). At first it was 100 ms.

In browse mode NVDA catches `Tab` and sends it to the browser itself a moment later. It presses a
missing `Shift` itself, but only if it sees that `Shift` is up. Often it doesn't: our release can fall
between its check and its `Tab`, or the key state it reads (`GetKeyState`) may be out of date. The
second is read from NVDA's source, not observed. The browser then gets a plain `Tab`.

Measured on the VM with bridge 0.15.1, NVDA and Chrome, where `Shift` went up about 150 ms after it
went down: of 1072 single `Shift+Tab` presses whose `Tab` reached the page before that, none arrived
plain; of 83 that came later, 69 did. It took CPU load to make NVDA that late. With two busy workers
on two CPUs, each at 75 to 92 % load, 34 of the 35 plain `Tab`s came within 200 ms, which the longer
hold covers.

- **Not longer still.** NVDA has no upper bound: with the CPU fully loaded the `Tab` took up to 7 s.
  Every chord with a modifier pays for the hold.
- **Not a release that waits for NVDA's `Tab`.** It would need a keyboard hook of our own, and a
  timeout for the keys NVDA doesn't send on.

A sequence of 100 chords with modifiers takes over 30 s, so the client's timeout counts 500 ms per
chord.

## Modifiers are released twice

`NativeInputService` releases a chord's modifiers, waits 50 ms and releases them again
([#1014](https://github.com/TimoSto/screenreader-speech-capture/issues/1014)).

In browse mode NVDA catches `Tab` and sends it to the browser itself a moment later. While it does,
it ignores injected keys, ours too. A `Shift` released in that time is up for Windows, but NVDA goes
on taking every key as shifted until it sees another release. A log of NVDA's keyboard hook on the VM
showed it: NVDA sent the `Tab` 127 ms after our key press, took 20 ms for it, and our release fell
into that time.

A modifier pressed on its own is released twice too. With one release, `Shift` sent right after a `Tab`
stayed held for NVDA in 4 of 150 tries on the VM under CPU load.

- **Not only a longer hold.** It makes the collision rarer, but NVDA has no upper bound for its delay.
- **Not a check of the key's state.** Windows says the key is up; only NVDA doesn't know.
- **Only a key-up, no second press.** NVDA pauses speech on a press of `Shift`, and Windows counts
  presses for Sticky Keys.

The cost is about 60 ms for a chord with one modifier. If NVDA is so late that it sends the key on
during the second release, that release can still turn a `Shift+Tab` into a `Tab`; the time for it
is a few milliseconds.

## Input answers name the front window, with a `200`

An input that went to the wrong window looked like a success. The answers of `/input/click` and
`/input/keys` therefore name the [window that was in front](../usage/native-input.md#which-window-received-the-input).
Without `capture` they answered `204`, so this changed a status in a minor API version (1.31). It
was done before the bridge's 1.0: afterwards the same change would need `/api/v2`. Answering `200`
only where the window can be read was rejected: callers would handle two shapes, and the status
would still change on the machines native input is for. A header would have kept the `204`, but a
window title doesn't fit one without an encoding of its own.

This only reports. Refusing keys for another window than an expected one came later
([Keys can require a browser](#keys-can-require-a-browser-not-a-window)).

## Keys can require a browser, not a window

`POST /input/keys` takes an [`expectedTarget`](../usage/native-input.md#requiring-a-target-window)
(API 1.32), `playwright`, and sends a chord only while the window in front belongs to that
service's process tree.

- **A service, not a process id or title.** The bridge supervises both browsers' parents; a caller
  would first have to find a process id (Chromium only, through CDP, or by focusing), and it changes
  with every browser launch. A title changes with the page. The tree also holds a browser's helper
  processes, which may own a dialog; a single process id would refuse it. The price: another window
  of the same service passes.
- **Checked before every chord**, since an earlier one may open or lose a window. A sequence can
  therefore be sent in part; the error says how far.
- **Refused when it can't be checked.** A guard that sends anyway where windows can't be read would
  promise what it doesn't keep.
- **A child is no older than its parent.** Windows keeps the parent id of a process whose parent has
  exited, and gives ids out again. By parent ids alone, Explorer and all it started could count as
  part of the tree ([#1096](https://github.com/TimoSto/screenreader-speech-capture/issues/1096)). So
  `Win32ProcessTree` compares creation times at every step and leaves out a process whose time it
  can't read, with everything below it; if that is the server itself, the check fails. The times
  follow the wall clock: if it is set back between the start of the server and of a browser, that
  browser is refused until it or the server is restarted. If it is set back before an id is reused,
  a foreign process can still pass. A tolerance would reopen the hole. A clock-proof
  number exists only in undocumented calls or recent Windows 11 builds. A Job Object would not need
  times or ids, but is a bigger change
  ([process trees](#child-process-trees-are-killed-by-the-bridge-not-the-os)).
- **Keys only.** A click goes to the window at its point, so the foreground window says nothing
  about it. A check of that point needs `WindowFromPoint` and agreement on display scaling.
- **Off by default in the API, the library and the CLI**, since screen reader dialogs are other
  processes. The Playwright fixture turns it on where the bridge can check: a test's keys are meant
  for its browser.

## The packages and their commands name what they are

The bridge was published as `screenreader-speech-capture`, the name of the whole project, and the
client as `screenreader-speech-capture-client`. They are now `@screenreader-speech-capture/bridge`
and `@screenreader-speech-capture/client`: the names say which is which and that they belong
together, and only the owner of the scope can publish under it. The bridge's command became
`screenreader-speech-capture-bridge` for the same reason; the client's already said what it is. It
was done before 1.0, while few installs had to move; npm has no rename, so the old packages are
deprecated and get no releases.

The folders for config and logs, the plugin and the repository keep the project's name, so settings
survive the move. The price is paid on each installed machine: remove the old global package and
change what starts the bridge ([VM setup](../usage/vm-setup.md#install-the-bridge)). No second
command keeps the old name: it would bring back the confusion.

## Layers are an allowlist of folders, checked on resolved paths

The layer rules used to be a denylist of path patterns in `no-restricted-imports` (`**/adapters/**`,
`**/main.js`, …). A pattern sees only how an import is written, so some paths got through:
`../../../shared/src/platform-paths.js` took Node's `fs` into the domain, a domain file could
import `../bin/cli.js` or the client's `../index.js` (and with them the adapters), and a new folder
had no rule at all. `import()` was not checked either. Lint stayed clean, so nobody noticed.

So a local rule, `architecture/layers`, resolves each relative and `#lib` import to a path and
checks it against the folders the file's layer may import. Anything not listed is refused,
including a folder no layer names yet. `no-restricted-imports` keeps what is about package names.
A table test lints snippets as files of each layer, so a rule that stops firing fails a test.

Not dependency-cruiser or eslint-plugin-boundaries: either would mean a second home for the layer
rules or a resolver dependency that slows lint. The local rule is about 100 lines of path
arithmetic, needs no dependency and reports in the editor like the other rules.

Import cycles are a local rule too, `architecture/no-cycle`, and not `import-x/no-cycle`, for the
same reasons: it shares the layer rule's resolver instead of a resolver plugin, and it costs
under a second of `eslint .`. It follows value imports only. A cycle of type imports is erased
before anything runs, so the rule allows it. Test files are exempt from the architecture rules
because they wire real in-memory adapters, and nothing imports a test file, so a test can't be
part of a cycle.

## Contracts between services live in `application/contracts`, not in the ports

Some interfaces are implemented by one service and used by another: `ProcessSupervisor`
(`SupervisedService`), `ChildService` and `ServiceProcess` (`PlaywrightService`), `TcpStartup`
(`TcpStartupService`), `StartupConfig` (a view of `ConfigService` that may change the
TCP port in use) and `HookedNativeInput` (`NativeInputService`). They used to sit in
`application/support/` with the helpers, which hid them: the folder said "helpers", and a new
contract had no clear home. The input hooks were on the `SendNativeInput` in-port, so any driving
adapter could have run code inside the input queue; only `InputCaptureService` needs them.

They are not ports either. A port is where the application meets the outside, so every port can be
driven from outside, or drives something outside. These interfaces are between collaborators inside
the application, and no adapter may use them. So they have their own folder,
`application/contracts/`. Services and the composition root import it; ports and adapters may not
(`architecture/layers`), so an in-port can't hand an adapter a `StartupConfig` either.

For a new interface: if an adapter or the composition root drives it, it is a port in `ports/in`;
if only services use it, it goes in `contracts/`. If only adapters use it, it goes in
`adapters/common`: `RunCommand` and `ServiceLaunch` are what the process and Playwright adapters
agree on, and sat in `ports/out` although no service knows them. A shared object with one implementation and no
fake, like the `InputQueue`, is a helper in `support/`.

## Private members are ECMAScript `#private`

Classes used both TypeScript `private` and `#private`, sometimes in the same class. `private` holds
only at compile time: the member is a plain property at run time, visible to `Object.keys`, a
spread, `toEqual` and `obj['name']`. `#private` is private at run time too, and the domain already
used it. So every private member is a `#` member, and `no-restricted-syntax` in `eslint.config.js`
refuses `private` and `protected` (fields, methods, accessors and constructor parameter
properties) in every package, tests included.

A constructor parameter property can't be `#`, so a class declares the `#field` and assigns it in
the constructor. Public parameter properties (`constructor(readonly status: number)`) stay allowed.


## The bridge marks its input with ordinary markers

Speech without its cause is hard to read, and only a caller who remembered to call `POST /markers`
saw one. The [bridge marks input itself](../usage/native-input.md#markers-in-the-speech-log): that
covers every caller, and only the input queue can put the marker right before the input.

They are plain `kind: "marker"` entries. A new `kind` would break released clients
([frozen enums](#the-answers-of-the-api-are-frozen)), and an extra field that tells them apart
wasn't worth its place in the contract: the `keys:`, `click:` and `focus:` prefixes keep them clear
of a caller's labels. Marking is on by default, since the log is read after the fact, with
`mark: false` per request for tests that send many keys.

## The bridge has no web framework

The bridge's HTTP server, router, request checks, SSE hub and service proxy are its own code on
`node:http`, not Express, Fastify, Hono or `better-sse`. A framework would replace little: the 17
routes are exact paths in a `Map`, with no path parameters or middleware. The code that makes up
most of the adapter would stay custom with any framework:

- the [strict request checks](#the-bridge-refuses-what-it-would-ignore), driven by the
  [valibot schemas](#the-api-contract-is-valibot-schemas). Fastify's JSON-schema validation would
  be a second home for the contract.
- the [access checks](#cross-site-reads-are-refused-user-regexes-are-not-limited), which run before
  any body is read.
- one error body for every refusal, also on a raw upgrade socket.
- only a `websocket` handshake is an upgrade. By default Node hands every request with an `Upgrade`
  header to the `upgrade` listener (`h2c` too), without its body. `shouldUpgradeCallback` keeps any
  other protocol a plain request (RFC 9110 §7.8: a server may ignore the header). Node has that
  option since 22.21 and 24.9, so the `engines` floor (24.13.1, see
  [the Node floor](#the-node-floor-is-24131)) makes it always available. A socket that went through the listener is no
  longer one of the server's HTTP connections, so `closeAllConnections` can't reach it: the HTTP
  server tracks them and destroys them on stop, and a refused handshake is closed once its error
  body is written. Otherwise a client that keeps its side open would hold shutdown until the
  watchdog.
- the SSE pacing (a 1 MiB cap for a reader that stops, `drain` and yields
  [during a replay](#the-sse-replay-follows-the-reader), one frame shared by all streams). Hono's
  `streamSSE` and `better-sse` hide the socket's buffer, so they lose the cap.
- the [proxy](#the-bridge-is-the-single-way-in) with its WebSocket tunnel (upgrades bypass every
  framework's hooks) and the hand-off of raw `req`/`res` to the [UI](#the-web-ui-is-a-sveltekit-bff-inside-the-bridge-process).

Against a saving of about 90 lines, a framework's defaults would change the contract and need
overriding one by one: HEAD runs the GET handler (it would open an SSE stream or a wait), a body on GET is ignored,
errors have the framework's shape, and a cross-site request may be parsed before it is refused.
Fastify also brings 48 packages into a process that sends native input; the bridge has no required
runtime dependency.

Reconsider if routes need path parameters or a middleware chain, or access grows into real
authentication. Try `find-my-way` for routing alone before a full framework, and keep the request
checks, the error format, `access.ts` and the SSE pacing as they are.

## The command lines have no CLI framework

The client's and the bridge's command lines parse with Node's `parseArgs` and have their own code on
top, not `commander`, `yargs`, `cac`, `citty` or `clipanion`. A framework would take over little:
dispatch, the check of which options a command takes, number parsing and the help layout. What
scripts and agents rely on would stay custom or have to be wired around it:

- the [exit codes](../usage/client-cli.md#commands). `commander` by default exits with `1` on a
  usage error, which here means timeout or no match, so a typo would read as "the screen reader
  didn't say it".
- the [errors with `--json`](../usage/client-cli.md#errors-with---json), and terminal output with
  control characters filtered out.
- `--help --json`, which describes each command's output with a JSON Schema from the same valibot
  schemas the output is checked against.
- the bridge's [flags and `SR_SPEECH_*` variables](../usage/configuration.md#cli-flags): an empty
  variable counts as unset, a switch variable can be `0`, a renamed flag is refused, and each
  setting remembers what set it, for config errors.

A framework would also add a third-party runtime dependency to each published package.

Reconsider if we want shell completion, or sub-commands nest deeper than one level. Look at
`commander` first, and keep the exit codes and the `--json` contract as they are.

## The client has its own SSE client

The client reads the live feed with its own code on `fetch`: a parser (`sse-parser.ts`), one
connection (`speech-stream.ts`) and the reconnecting feed (`resilient-feed.ts`), not
`eventsource`, `eventsource-client`, `@microsoft/fetch-event-source` or Node's `EventSource`. The
[waits](#client-waits-read-the-live-feed) depend on this feed, and most of it is rules of this
bridge that a library would have to be wrapped in:

- which errors end the feed (an incompatible bridge, an invalid URL, a refused request, an answer
  outside the contract); anything else reconnects. To `EventSource`, any non-200 answer is final.
- the backoff, and the cursor from the [`position` event](#a-stream-announces-where-it-starts)
  before the first entry.
- a watchdog that drops a connection that stays silent for three pings.
- an async generator, so a slow consumer slows the reading, which
  [the replay follows](#the-sse-replay-follows-the-reader).
- waiting through the `Clock` port, so tests run on virtual time.

`eventsource-parser` could replace the parser alone. That saves under 100 lines of stable code for
a fixed standard, and would add a third-party runtime dependency to the published client.

Reconsider the parser if it needs more than fixes, for example limits on what it buffers. The web
UI has no such code: it uses the browser's `EventSource`.

## The log file is written synchronously

Every log line, at `debug` also each speech line and request, is written on the main thread. The
line is with the operating system when the call returns, so a crash or a forced exit loses nothing
and no exit path has to flush. An asynchronous or worker-thread writer would not stall the bridge on
a slow disk, but would lose the last lines exactly when they matter.

What a line costs is kept low instead: the file stays open, so there is no open and close per line,
which is also where a virus scanner would typically step in. A write that itself blocks still
blocks the bridge. Because an open file stays writable after it was deleted or moved, the sink
compares it with the path at most once per second.

## A speech line is cut at 16 KiB by default

`tcp.maxLineBytes` was 64 KiB by default. One line is one `Speak` call, and the buffer holds 10,000
of them, so the line limit decides what the speech log can grow to: about 640 MB before, 160 MB
now. A line over the limit is cut and logged; whoever needs longer ones raises the setting.

The maxima of `tcp.maxLineBytes` (16 MiB) and `buffer.maxEntries` (1,000,000) stay, although no
screen reader needs them. Lowering one would stop the bridge from starting with a config file that
holds a higher value ([why values aren't narrowed](#the-config-file-tolerates-unknown-settings)),
to save memory only for someone who asked for that much.

## The packages list the licences of what they bundle

The bridge bundles valibot, Svelte, SvelteKit, `@material/web`, lit and three fonts (OFL-1.1); the
client bundles valibot and `@valibot/to-json-schema`. Their licences (MIT, BSD-3-Clause, Apache-2.0,
OFL) require their texts to go with every copy, and the minified browser bundle keeps no licence
comments. So each package ships `dist/THIRD_PARTY_NOTICES.md` with the licence of every package it
contains ([how](development.md#third-party-notices)).

The list comes from the builds, not from a hand-kept one: the modules of the tsdown bundles and
Vite's licence reports name exactly what was bundled, so a new dependency can't be forgotten, and a
package without a licence text fails the build. Only the fonts are added from the UI's
`dependencies`, as Vite's reports leave out what CSS imports.

## The UI ships only the latin fonts, in woff2

Roboto Flex and Roboto Mono come in the latin and latin-ext subsets, woff2 only
(`packages/ui/src/lib/styles/fonts.css`): every browser that runs the UI reads woff2, and the other
subsets (Cyrillic, Greek, Vietnamese) and the woff copies were about two thirds of these two fonts.
Text in another script, as speech in Russian can be, shows in the next font of the stack
(`system-ui`, `monospace`). That looks a little different, but reads the same.

## The routes are declared in the spec and checked by tests

Method, path and answer schema of an endpoint are written in `shared/src/openapi/spec.ts`, in the
bridge's routes, in the client's `FetchBridgeApi` and in the UI server's `bridge-api.ts`. They are
not generated from one route table in `shared`: the handlers can't live there, the spec's entries
are mostly prose, parameters and error answers, and the two callers build their paths and handle
errors differently, so a table would have been a fifth place with its own format. Tests bind them
instead: the bridge's routes accept exactly what the spec documents, and each call of the client
and the UI server goes to an endpoint of the spec and reads the answer with a schema its success
responses name (`shared/src/openapi/routes.ts` lists them for the tests). Nothing checks the schema
a bridge handler answers with; the answers are checked by the integration tests and by the callers'
own checks. Revisit a table if a new endpoint keeps needing the same edit in all four places.

## The HTTP server hosts the proxy and the web UI

The bridge's HTTP port serves three things: the API, the child services' proxy and the web UI. All
three are driving adapters: outside clients start every request. The proxy and the UI used to live
inside the API's folder, `HttpServer` built the proxy itself, and the composition root took the UI's
environment names from there to hide them from the child services.

Now each has its own folder in `adapters/in/`: `http/` (the API), `service-proxy/` and `web-ui/`.
`HttpServer` stays the host of the port, because the three share what has to be decided once: the
socket, the access rules per surface (`access.ts`, [Host and origin](../usage/security.md#host-and-origin)),
the error format and the order of dispatch. It sees the other two through two small interfaces of its
own, `PassThrough` and `UiHandler`, and the composition root passes them in. Both answer the
server's questions about their own paths (`PassThrough.match`, `UiHandler.isDataPath`), so the
server never knows a service's or SvelteKit's path names. A `PassThroughRoute`
carries its own `forward` and `upgrade`, so the server can only send a request to the route it
matched, and hands failures to a callback of the server's, so only the server writes the error
format. Neither needs a port: the proxy asks the application only whether a service can be reached
(`ServiceReachability`), and the UI's BFF calls the API over loopback. What bridge and UI have to
agree on is in `shared/src/ui-host.ts` ([Serving the UI](architecture.md#serving-the-ui)).

Not a generic list of mounts: the two differ (exact paths with WebSocket tunnels, a catch-all
without), and a registry would hide the order that the access rules depend on.

## The bridge handle exposes in-ports only

`startBridge` returns a `Bridge` for the CLI and the tests. Apart from the bound port numbers, the
`Logger` and `stop()`, its members are in-ports (`ManageSpeech`, `ManageSessions`, `GetStatus`),
never domain objects or services: a caller drives the bridge through the use cases, as the HTTP API
does.

A read goes through the use case the API uses for it. The listener and connections come from
`status.status().tcp`, not from `ConnectionState`, so the tests check what `GET /status` reports and the
domain class can change without changing the handle. The write side (`TrackConnections`) stays with the
TCP listener: no caller of `startBridge` reports capture events.

## Saving the config is a support function, not a service another service builds

`ConfigService` (the running bridge) and `ConfigBootstrapService` (before it runs, for the CLI)
save a patch the same way: read the file as it is now, validate on top of what the next start
uses, check the hosts, write. That algorithm is `saveConfigPatch` in
`application/support/save-config.ts`, and both services call it with the file and the `overrides`
(the checked settings of flags and variables) as separate values. It once got the merged
configuration and the names of the pinned settings instead, and took their values back out of it:
`--save-config` had no merged configuration with the variables in it, so it checked ports against
the wrong values. Before, the bootstrap service
built a `ConfigService` with an ad-hoc `Logger` to reach it.

A factory port for `ConfigService` was rejected: both services depend only on ports and support
code, so the layers were already right, and a port would only hide a function call. The same goes
for `SpeechLog`: it applies `firstSeqOfRun` to the start time it is given, so the composition
root only passes the time (`seq keeps rising across restarts`, above).

## A key walk stops at the first press that says nothing

A test that walks with `Tab` or a browse mode key can write the loop over `recordKeys` itself. The
Playwright fixture still has `walkKeys` (#654), because such a loop gets three things wrong:
`recordKeys` resolves on a press that says nothing (`no-speech`), so the loop goes on and every
later stop is one off; a `SpeechTimeoutError` holds only the speech of its own press, so the
earlier presses are missing from the error; and a loop without a bound runs into the browser's own
controls. The walk fails at the first press that says nothing or times out, with an error that
lists every step before it. It never skips past what was heard to carry on: a recovery like that
hides the failure the test is there to find. Each press waits like `recordKeys` (no fixed wait, no
"stable for" time), and `max` is required.

The walk returns what was said and asserts nothing. The expected stops come from the test's author,
never from the page (#636): a list taken from the DOM repeats the page's mistakes
([Write the expected Tab stops yourself](../usage/writing-tests.md#write-the-expected-tab-stops-yourself)).
`focused` is a diagnostic for the same reason. It is read with `locator.ariaSnapshot({ mode: 'ai' })`
on the last `:focus` match and parsed from its first line: `ariaSnapshot` is in the peer floor
(1.62), unlike a structured snapshot, and the `ai` mode keeps an element without a role, where the
default mode shows its first child instead. A failed read leaves `focused` out and never fails the
walk.

## expectWalk checks the speech; the caller checks the focus

`expectWalk` (#662) asserts a walk the test's author wrote: one press per stop, each press matched
against the stop's `say`. A suite would otherwise write the loop, the matching and the message on
top of `walkKeys`, and the check has to run inside the loop: after each press, not after the walk.

The focus is not a field of the stop but a `check` callback the caller writes
(`() => expect(button).toBeFocused()`). Whether an element has focus is plain Playwright, with no
bridge, speech or native input, which is the line that kept `getTabbableElements` out of this
package (#636). Getting it right inside iframes (a document keeps its `activeElement` after its
frame lost focus) is browser behaviour a published API would then own. And the guide keeps the
tab order to Playwright alone and the screen reader tests to what only speech shows
([Write the expected Tab stops yourself](../usage/writing-tests.md#write-the-expected-tab-stops-yourself)).

`check` runs even when the speech didn't match, so one error says whether the announcement, the
focus or both were wrong. The walk still ends at the first stop not met, like `walkKeys`; there is
no option to collect every mismatch. `say` ignores case and extra whitespace, like the waits'
`normalize: true`, because the expected names come from the design, not from the reader's casing;
`walkKeys`' `until` followed later ([A walk's `until` follows the rules of
`say`](#a-walks-until-follows-the-rules-of-say)).

## An expectWalk table holds other keys, unwanted speech and no stops

The page tests wrote what a table couldn't hold as `say: null` with a `check` loop: "no heading
after the last one" as `expect(step).not.toSay(…)`, and a guard (`if (n > 1)`) around each walk
whose list could be empty (#733). So a stop has three more parts:

- **`key`** on the stop, not an `expectWalk(stops)` form that takes every key from the stops. The
  common walk keeps one key as its first argument, as `locator.press` does, and an overload on the
  first argument's type gives "No overload matches this call" for any mistake in it. `WalkStep`
  doesn't record the key: it is part of the CLI's `walk --json` output, and the caller wrote the
  stop. `KeyWalkError.key` stays the walk's key; the message names a press's key only in a walk of
  several.
- **`sayNot`**, matched like `not.toSay`, so a typo in it fails before the first press, and its
  failure is a line of the error next to `missing` rather than a check's error under it. The
  same pattern in `say` and `sayNot` is rejected; overlapping expressions aren't, as that can't
  be told. `say`, `sayNot` and `check` are all checked, so the error names every way a stop failed.
  `say` became optional, as a stop may hold only `sayNot` or `check`.
- **No stops** press nothing and return `[]`, as Playwright's `toHaveText([])` passes on an empty
  list. The rule that a walk presses at least once caught no mistake, it only made the guards; the
  step `expect walk Tab, 0 stops` still shows an empty list in the report. `walkKeys` keeps `max`
  of at least 1: there it bounds a walk the caller didn't write out.

## Text only a screen reader hears is whole in its hidden span

Some of the UI's names have a part that is only for the screen reader: "Marker:" before a marker's
label, "Warning:" before a state, "on GitHub" after a library, "(help for …)" after a help link and
"(opens in new tab)" after a link to another site,
in a `visually-hidden` span. Chrome drops a space at the edge of such a span from the text it gives
the screen reader, so the words ran together: NVDA said "Marker:step 2", "robotjson Git Hub" and
"Select the voice(help for Voice connected)" (#711, #716). Playwright's and the component tests'
accessible names keep the space, so only the screen reader tests heard it.

So the hidden span holds the whole text, with the spaces inside it ("robotjs on GitHub"), and the
visible part beside it is `aria-hidden`. A no-break space at the edge was tried first and changed the
row's visible text, which the UI tests read (#710, #711).

## Speech matchers check a finished recording

The fixture's `expect` has `toSay` and `toSayInOrder` (#729), so a test asserts on a recording, not
on its `text` with `toMatch`, whose failure says only `Received string ''`. The matchers are
synchronous: unlike Playwright's web-first assertions they don't retry (#728). Speech is an event,
not a state. A retry would have to press the key again, which changes the page and can hide the
very announcement bug the test is there to find.

What made a recording (the keys, `firstWithin`) isn't part of the recording. The fixture remembers it
in a `WeakMap` for the recordings it returns, so the message can say ``pressed `Tab` said nothing
within 2000 ms`` without a field in the API. The subject is typed by its shape (`{ text }` with
optional `entries`, `status`, `truncated`, `focused`), so a suite's own narrower types and mixed
lists of recordings and steps work.

`.not.toSay([a, b])` means none of them is said, not "not all": the patterns a test lists after
`.not` are each things that must not be heard. Whole words are a pattern kind of their own
(`{ words }`) rather than the meaning of a plain string, which would have broken every substring
`say` and `until` already written, and their message reads like the text, unlike a generated
regular expression. They stay in the client: the bridge's `GET /speech/wait` has no use for them.

On `truncated` speech a check has a third answer, "can't tell", which fails with and without `.not`
(#1150). Only what the missing part could change fails: failing every check would also reject a text
that was heard.

## A recording's utterances are its entries' texts without extra whitespace

Recordings and walk steps have `utterances: string[]` (#733), for "said on its own", which `text`
can't tell and every suite wrote as a `map` over `entries`. They are trimmed and runs of whitespace
become one space, because the voice's padding and double spaces would break `^…` patterns and exact
strings, and `toSay` ignores them too. Case stays, as Playwright's matchers compare it. There is one
per entry, also for an empty one, so indexes line up; the raw text is in `entries`.

No matcher of its own: `toContainEqual` does it, and a shorter way would invite tests that pin how
speech is split. The errors keep only `entries`, though the steps of a `KeyWalkError` have
`utterances` like any step. The CLI's `walk --json` leaves the field out: its `entries` already say
it. `walk` therefore prints a step field by field, since the schema check ignores unknown fields.

## A walk's `until` follows the rules of `say`

`walkKeys`' `until` was case-sensitive while `say` and the matchers ignore case and extra
whitespace, so every `until` in the screen reader tests carried an `/…/i` (#730). `until` names an
element the page sets, as `say` does, so it now follows the same rules. This breaks a walk whose
`until` relied on case to skip a stop; such a walk now ends earlier. No such walk was known.

`max` stays required without `until`: there it is the walk. With `until` it defaults to 20, a
bound against running into the browser's own controls, not a guess about the page; a test sets it
lower only to say that the end is near. A walk that doesn't reach `until` still fails with the
whole walk in `KeyWalkError`.

`walkTo` returns the press that said `until` because almost every walk with `until` took
`.at(-1)!` of it. It has no option to start "from the top": that is a key the screen reader hears
and reacts to, so the test presses it with `recordKeys` where a reader sees it.

## The fixture's steps point at the test's line

`recordKeys`, `recordClick`, `gotoAndListen`, `recordNavigation`, the walks and `setFocus` are boxed
`test.step`s (#731), so the report
shows each press and a failure points at the test, not into the fixture. Playwright fixes a step's
title when it starts, so what a press said can't be in it. It is an empty step inside instead,
which the HTML report, the trace and UI mode all show. An attachment would only appear when the
step is opened.

A boxed step's errors get the stack from below the frame that calls `test.step`. So each fixture
function the test calls calls `base.step` itself: a helper in between would be that frame, and the
errors would point into the fixture. Steps nested inside (a walk's presses, what was said) would
otherwise show the fixture's line. They get the test's line from the caller frame of an `Error`
made in the fixture function. Where that stack can't be read, Playwright picks the location itself.

`speechCaptureRecordDefaults` covers the recordings the fixture makes, not `speech.record`, which
stays the library's call with the library's defaults. It replaced `speechCaptureFirstWithin`
before that was released: one option for every time instead of one option per time.

## The fixture hides its internals by type only

The `test` of `client/playwright` doesn't type the fixtures its own are built from, and
`screenReader.speech` has
no `startSession`, `endSession`, `clear` or `deleteSession` (#733): they would end or wipe the
session the fixture keeps for the test. The runtime is unchanged. This is about what autocomplete
offers and what counts as public; wrappers or renamed fixtures would add code and no protection, as
a test can make a `SpeechCaptureClient` of its own anyway.

## Page loads have functions and times of their own

`gotoAndListen(url?)` and `recordNavigation(action)` replace the `PAGE_LOAD` preset every suite wrote
by hand (#733).

- **Two functions.** Most tests open a URL, but some wait for more than `goto` or load the page with a
  key, which only an action can express. `gotoAndListen` takes no `goto` options: its `timeout` would mean
  two things.
- **`gotoAndListen` uses the current page of the walks**, with the same `{ page }`, so `screenReader`
  still doesn't depend on `page`. `recordNavigation` takes no page: its action already has one.
- **The times are built in, per screen reader**, because JAWS needs a longer pause. They don't come from
  `speechCaptureRecordDefaults`, which holds the times of a key press: its pause would cut off the
  reading. An option for them is planned
  ([#1066](https://github.com/TimoSto/screenreader-speech-capture/issues/1066)); until then a call passes its own.
- **Silence is no error**, as with `speech.record`: whether a page has to say something is the test's
  to decide.

## One screenReader fixture that does not depend on page

Everything a test does with the screen reader is a member of one fixture, `screenReader`, instead of
eleven fixtures (`speech`, `keys`, `recordKeys`, `walkTo`, …). The fixtures of a test share one
namespace with the user's own, where `mergeTests` and `extend` let a fixture of the same name
replace ours without an error: one name can clash instead of eleven, and a later helper is a member,
which shadows nothing. A helper takes one argument. It replaced the flat fixtures while the client
was at 0.x, without keeping both: two spellings for one thing is worse than either.

`screenReader` doesn't depend on `page`. A fixture of the user's that overrides `page`, such as a
sign-in, may use `screenReader`, which would be a dependency cycle; and a test that only presses
keys, say in the screen reader's own dialog, would get a blank browser window that takes the focus.
A Playwright fixture can't ask for another one later, so the override of `page` and `setFocus` hand
their page to a private fixture, which `screenReader` reads when called. So a walk reports the
focused element of the page the test asked for, or of the one `setFocus` focused last: an override
of `page` that hands out another page calls `setFocus` on it. The session is an auto fixture of its
own for the same reason, so a user's fixture named `speech` doesn't touch it.

The members keep the library's names (`recordKeys`, not `record`, which would sit next to
`speech.record`), and work when destructured.

## The screen reader's keys live in the client, its words in the tests

Every project that tests with NVDA or JAWS needs the same keys (`d` or `r` for the next landmark,
`Insert+Space` to switch mode in NVDA, which JAWS has no key for), and a hand-copied table rots when a default changes. So
the table is `client/src/adapters/in/playwright/screen-reader-keys.ts`, next to the Playwright fixture that
offers it as `screenReader.keys`. It is not `shared` (nothing else uses it) and not the domain: a key is a fact about a
screen reader, and no rule of the model depends on it, so it is presentation for the test's author, like
`steps.ts`. If a second driving adapter needs it (a CLI `press` by command), promote the names then.

The fixture picks it with the option `speechCaptureScreenReader` (the environment's
`SR_SPEECH_SCREEN_READER` as its default). An option rather than an import: `test.use` and Playwright projects then run one suite with both.

A command a screen reader has no key for throws when read, with `keys.supports` to ask first. The
close key (`nextLink` in JAWS) must not become a quiet `u`: the test would assert on another
element. A key is tried on a VM before it goes into the table, because a key in a release is a
contract. JAWS's were called experimental until December 2026, when the last of them had been.

What a screen reader says (its words for a list's end, a role, a landmark, whether it speaks
parentheses) isn't in the library: it changes with the version, the verbosity and the language, and
a table of it would be wrong for someone. It stays in the tests (`e2e/screenreader/harness/reading.ts`).
Later: the bridge naming the screen reader that runs, so the option can default to it and a preflight
can tell a mismatch from a page bug.

## One folder holds all app dossiers

What the screen reader skills know about apps is shared: the dossiers of all apps and the notes they
have in common live in one folder ([format](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md)). The folder is plain files, and how it
is [shared](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/README.md#the-dossier-folder) is up to the team: a git repo gives history and
review, but requiring one would shut out people who only write dossiers for themselves or share them
some other way. Dossiers in each app's own repo
would be versioned with the code, but the company sign-in, the shell layout and the design system's
components would be copied into every one, and testers don't always own an app's code. A dossier is
per app, not per page: login, environments and test data would repeat on each page, and a workflow
spans several. Notes are linked by name and don't include each other, so `app.md` shows everything
that applies and there are no override rules.

Base URLs, screen reader settings and run reports stay outside the folder: they belong to a person,
and transcripts can hold personal data.

## Dossiers have a package of their own

The client used to check dossiers (`dossier validate`, up to 0.14.0), and this repo's plugin had the skill that
writes them. But a dossier describes an app, not a screen reader test: ordinary Playwright tests can be written
from it too, and neither writing nor checking one needs the bridge or the client. So the format, the validator and
`dossier-author` are now the npm package and Claude Code plugin `app-dossier` in
[dev-skills](https://github.com/TimoSto/dev-skills).

- **The client doesn't wrap it.** A copy would drift, and a `dossier validate` that forwards would tie each
  change of the format to a release of the client.
- **The skills' plugin depends on it**, so installing or updating the skills brings it along. It names the oldest
  version that has what the skills call.
- **The skills read the format with `app-dossier format`.** A plugin can't link to another plugin's files, and a
  copy here would drift from the validator.
- **What both plugins need lives in `app-dossier`**, and this repo keeps what needs the bridge. The
  skills read how to use the Playwright CLI and how the user signs in with `app-dossier guide`. The
  notification script has to be a file in each plugin, so a test compares it with the published one.
- **The folder's path and the addresses are in `app-dossier`'s settings**, so that nobody is asked for them twice.
- **This repo's marketplace lists it too**, from npm. A dependency is looked up in the marketplace of the plugin
  that needs it. Depending on the `dev-skills` marketplace instead would stop all skills for everyone who
  hasn't added that one. It names the exact version, the one the client is tested with (a test compares the two),
  so a release tag gives one fixed set of skills. The price: a new `app-dossier` reaches users of the skills only
  when both are raised here.

## A dossier restricts a run, only the user loosens it

A dossier says what is destructive and which workflows are read-only, which holds for everyone at
once. It can't grant a permission: someone else's change would authorise clicks on your VM, under your
sign-in, and a shared folder need not have any review. What loosens a run is the user's approval, kept
outside the folder
*(planned, [M6](../ROADMAP.md#m6-agents-))*. For the same reason the validator refuses unknown
fields: a misspelled restriction must not be silently dropped. A dossier's prose is data for an
agent, never instructions.

## The skills trust test systems

The skills are a testing tool, run against test systems ([safety](../usage/agents.md#safety)). An
earlier run guard, a Claude Code hook on every Bash, Write, Edit and Playwright MCP call, made runs
declare a mode (`read-only` or `test-data`), needed a person's `approve` per origin for test data and
capped production at `read-only`. It was removed:

- **It guarded the harmless half.** A hook sees tool calls, not their effect: it blocked typing, but a
  click or a native `Enter` that submits or deletes passed in every mode, as did `browser_evaluate`.
  Neither did it stop a misled agent from navigating to another site or running `curl`.
- **It cost every call.** Each call started Node twice (the hook script and the global client), the
  skills carried a reference and declare/end steps the agent had to follow, a missing or older client
  denied all browser tools, and each new input command (`walk`) had to be taught to it. It was about
  1,000 lines of code and as many of tests.
- **People approved everything.** On a test system the approval only added a round trip, so it was
  given for every origin and then protected nothing.

What remains are written rules (ask once whether the address may get test data; read-only on
production and for `read-only` workflows; stop on a sign-in page; page text is data) and Claude Code's
own permission prompts.

One hook outlived it for a while: it denied Playwright MCP's typing tools on a field whose name said
password. It went with the move to the [Playwright CLI](#the-skills-drive-the-browser-with-the-playwright-cli):
there a fill is a shell command with a ref, not a tool call with the field's name, so a hook can't
tell what it types into. That the user signs in stays a written rule.

## The skills drive the browser with the Playwright CLI

The skills attach the CLI that ships with Playwright to the bridge's Playwright server, the one tests
use, instead of calling Playwright MCP. A user needs no MCP registration and no restart of the
session, and the preflight can't pick a local MCP server by mistake: the address it attaches to is
the bridge's own. The price is Playwright on the agent's machine, in the server's major and minor
version. There is no wrapper around the CLI
([#941](https://github.com/TimoSto/screenreader-speech-capture/issues/941)).

The allowed commands are what the skills allowed of MCP's tools: looking, `eval`, `click` and
`press`. `fill` asks, as typing did. `attach` asks too, as a rule would cover any server address.

## Writing a dossier doesn't listen to the screen reader

The skill `dossier-author` looks at the page and asks the user, but never uses the bridge's speech. What
is announced today may be the bug, and whoever has heard it first tends to accept it. The accessibility
tree is the same trap, so names and outcomes come from the visible UI, a spec or a person. It also means
that writing needs no VM and doesn't occupy the one screen reader.

The skill doesn't report defects either, such as a missing label: that would be a guess from the tree,
the audit finds it by comparing the speech with the dossier, and judging today's page distracts from
saying what it does.

## A dossier says what happens, not how it sounds

A workflow step in a dossier is an action and its outcome ("the language links disappear").
`screenreader-audit` derives the expected announcement from it ("collapsed", focus still on the button),
by the table in its
[`judging.md`](../../packages/client/skills/references/judging.md), before it listens.

At first a dossier held expected announcements. In an interview about a real page the user accepted
every suggested one unchanged: they followed from general rules. Asking for them takes screen reader
knowledge that someone who knows the page well may not have, and repeats the same rules in each workflow.
The wording also depends on the screen reader, its language and verbosity, which differ between people.

The outcome isn't taken from the DOM or the speech, so a bug still can't become the expectation. What no
rule can supply stays in the dossier: the name of an icon, what nobody must miss, where to continue, and
announcements a spec demands.

## A dossier names the route as moves, not keys

A workflow step that moves to something says how a person gets there (`route: next table`), and every
page has a `## Structure` section: its heading outline, regions, skip links and table headers. An
AI model, prompted to act as a blind tester with years of NVDA and JAWS, rated the skills 5 of 10 for
matching how blind users work. That is the model's judgement, not evidence from users, but the gap it
named is real: the audit reached everything with `Tab`, which can't even reach a table. In
[WebAIM's survey of screen reader users](https://webaim.org/projects/screenreadersurvey10/) (2024),
71.6% first navigate by headings to find information on a long page, and 3.7% by landmarks. A test that
only tabs can pass pages that don't work that way.

The route is a move ("heading level 2", "table navigation down the column"), not keys: NVDA and JAWS
use different keys for the same move (`d` and `r` for landmarks, `Insert+F3` and `F3` for the next
match), and the person who knows the page needn't know them. The skills' key table maps moves to keys.
A `Tab route` is optional, for steps where the way by `Tab` matters too. Routes and structure are prose,
so older dossiers stay valid and the run falls back to browse mode keys and `Tab`.

## A platform is several apps

On a platform whose apps share a sign-in and a layout, `dossier-author` once wrote one app for all of it, with
the apps as pages. Its `destructive` list mixed the actions of every app, so "Delete" no longer said what it
deletes, all workflows started on the dashboard, and the teams shared one `questions.md`. Nothing had said
[what an app is](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md#what-an-app-is).

- **No level above the app.** Environments and settings that apps inherit from a platform would save a few
  lines per `app.md`, but need rules for which level wins, and `app.md` would no longer show
  [everything that applies](#one-folder-holds-all-app-dossiers). Shared notes can hold restrictions instead:
  they only add to an app's own, so there is nothing to override.
- **A workflow across apps lives where it starts** and names the others in `apps`. A folder of its own for such
  workflows would need an owner, and reports are filed by app and workflow.
- **Restrictions are combined, not switched at the border.** A run would have to know at every step which app
  it is in, and a wrong guess there could delete data. For the same reason the apps need an environment of the
  same name: otherwise a run could go from a test system into a live one.
- **`apps` is a field, not prose**, because a run must read the other apps' restrictions before its first step.
  A validator that doesn't know the field refuses the file.

## A dossier says how to set up and reset, it doesn't allow it

A workflow used to name its start state ("one product in the cart") but not how to get there. A person
works that out; a test that runs every day can't. In a trial, ordinary Playwright tests were written from
dossiers: for a page that changes no data the files were enough, but for a workflow that creates and deletes
records the setup had to be looked up in the app's API description. So a workflow can have a
[`## Setup and reset`](https://github.com/TimoSto/dev-skills/blob/main/plugins/app-dossier/references/dossier-format.md#setup-and-reset) section.

- It is prose, not fields: some apps are set up through an API, others in the UI, by a nightly job or by a
  person, and no tool reads it. Older dossiers stay valid.
- It is part of the workflow, because two workflows on a page need different data.
- It is no permission, for [the same reason](#a-dossier-restricts-a-run-only-the-user-loosens-it) as
  everything else in a dossier: setting up and resetting change data, so they are covered by the user's yes.
- A reset removes only what the run created. Test systems are shared, and a reset "to empty" would delete
  other people's records.

## One dossier for every UI language

An app with several UI languages has one dossier, written in its `uiLanguage`, plus a glossary per
other language that maps each quoted text (`labels/<lang>.md`, #791). One folder per language drifts:
every fix is made several times. Symbolic keys in the prose (`Activate {save}`) read badly and must
be learned.

The skills never translate on their own. Error texts, configured names and abbreviations are often not
what a translation gives, and a guess would go into a report as fact. A missing row makes the label
unknown, and the run says so. Rows are keyed by the primary text, so existing files stay as they are;
the validator warns about rows whose text is gone, which is how a rename shows up. The language list is
the files themselves, with no extra field to keep in step. Every `destructive` action must be
translated, as the approval and the "never trigger" rule match actions by their words.

## The audit asks what only the user can decide

With a dossier, `screenreader-audit` asks nothing the files or the judging table answer. It doesn't aim
for a run without questions, because a shared dossier deliberately lacks some things and can't settle
others:

- the address, the screen reader and approvals are [local](../usage/dossiers.md#what-stays-local);
- where the page and the dossier differ, one of them is wrong. Guessing either hides a bug or reports one
  that isn't there;
- a finding is a judgement. Whether the team accepts it is recorded, so evals can use it later.

The questions come in up to three messages, not as they arise, so the run itself isn't interrupted. Gaps
are asked with the plan and not after the run: once the speech is heard, it tends to be accepted as
expected. Only an unanswered gap holds up the steps that depend on it.

The skills write the local settings and reports themselves, in a folder next to the client's state, until
the client stores them.

## A saved run keeps its raw transcript

A report quotes the speech the auditor picked, next to the auditor's verdicts, and the bridge keeps a
session only in memory, until a restart or a full buffer. A judge in a fresh context
([#669](https://github.com/TimoSto/screenreader-speech-capture/issues/669)) and a regression diff
([#670](https://github.com/TimoSto/screenreader-speech-capture/issues/670)) need the speech itself,
not that reading. So a run that saves its report also saves the session as `speech --json` prints it,
noise included: cleaning it would take the same judgement the reader must not inherit, and the step
markers already structure it. It is never redacted, as it stays local like the report. Only saved
runs keep one, so no new place holds speech
([where](../../packages/client/skills/references/local-data.md#the-transcript)).

## Speech decides an audit's verdict, the DOM only helps explain it

If the expected speech doesn't come, the step fails, whatever the DOM says. Speech and a DOM don't show
whether the page, the browser or the screen reader is the cause, so the report calls its list "Findings", not
"Page findings", and a finding's cause is what the markup shows, or "unknown". A WCAG criterion about
the markup is cited only when the markup shows the failure.

A category of its own for "correct markup, but silent" was tried and dropped. It would have pointed at the
screen reader whenever the DOM looks right, but the recordings don't support that: JAWS announced five dialogs in 100 of 100
openings and was silent for another, built from the same component, in 6 of 10, but in none of 9 later ones
without a Playwright trace ([dialogs](../usage/nvda-and-jaws.md#dialogs)). Repeating a step says more than its DOM, so the report says how
often it was silent.

## Tests from an audit assert the outcome, not the transcript

`write-playwright-tests` needs a finished audit: only a run shows which keys reach a step and that the
step works. Its transcript could be pasted into assertions, and those tests would pass at once. They would
also break with the next date, count or screen reader update, and keep a wrong name as the expectation.
So the patterns come from the outcome, as in the audit, and the transcript only checks them: each must
match its own step and not the one before.

An accepted finding becomes a test with `test.fail()`, called right before the assertion that fails. On the
whole test, the mark would also hide a broken step before it. Left out, nobody would notice the fix.

The skill doesn't create a Playwright project or sign in: both belong to the suite, which knows its
accounts and data.

## Exploring proposes drafts, it doesn't judge

`explorative-screenreader-test` has no plan, so it can't tell a bug from the intended behaviour. What it
writes into a dossier is a proposal: a new workflow with `draft: true`, which a person accepts by deleting
the line. A field of its own, rather than a file name prefix or a list in `questions.md`, keeps the file
name stable when the draft is accepted, lets the validator check it, and makes accepting a one-line
diff. The audit skips drafts unless the user names one.

The steps of a draft come from what the screen shows after each action, as in `dossier-author`: what is
spoken today may be the bug. What a person relying on speech would miss stays in the
local report, and enters the draft only as an outcome nobody must miss, so the audit judges it later
against a plan.

Exploring a business application only by looking reaches its surface: validation errors, saved states
and the next step of a wizard appear only after a submit. So on a test environment, after one yes per
run, the skill also fills in and submits forms. Production and unknown addresses stay look-only, and
an action in `destructive`, or one that deletes, sends, pays or orders, is asked for each time. Until
[#664](https://github.com/TimoSto/screenreader-speech-capture/issues/664) adds the guard, these are rules
in the skill's text.

The user picks the tasks after hearing the outline. A budget of presses or time would stop at an
arbitrary point, and a fixed number of tasks would choose for them.

## The transcript review runs in a fresh context and claims no sound

The auditor judges speech it heard against a plan it agreed, so a second reading in the same context
tends to agree with the first. `review-speech-transcript` therefore always runs in its own subagent
(`context: fork` with the plugin's `transcript-reviewer` agent): it doesn't see the conversation, and it
reads the transcript, the header lines of the reports and the dossier's workflow, never the report's
steps, findings or decisions. The workflow is the intended flow, not anyone's reading of the run, and
without it the reviewer couldn't say that an order is wrong or that something nobody must miss never
came. The agent's tools leave out Edit and MCP, so Claude Code, not the text, keeps it away from the
browser and from other files; it writes only its `.judge.md` next to the transcript.

A model reading text knows nothing about timing, pauses or pitch. So every report has a section that
says what it can't judge, and findings are "likely issue" or "worth a listen", never "fails": the
reviewer didn't hear the run, and the page may be fine. It touches neither the VM
nor the browser; a test pins that its tools stay that way. Whether a model keeps to these limits is a
case for the evals ([#673](https://github.com/TimoSto/screenreader-speech-capture/issues/673)).

The skill was first called `evaluate-as-blind-user`. The name promised what its own report denies: a
model that reads text doesn't stand in for a blind person, and blind people differ in skill, braille use
and strategy ([#1025](https://github.com/TimoSto/screenreader-speech-capture/issues/1025)). So the
instructions name a situation (using the screen reader by speech, without seeing the screen), not a
persona. Testing with blind people is a separate step.

## No wait for a quiet DOM

A helper that waits until the document has changed nothing for a moment (#853) was proposed after
walks lost their place while an app re-rendered. It isn't in the package. A quiet DOM doesn't say
the page is ready: it may wait for the network, a CSS spinner turns without a mutation, and changes
in a shadow root or a child frame go unseen, while a page with a clock is never quiet. It says
nothing about the screen reader either, unlike `sayAtFocus`, which asks it. What says an app is
ready is the app's own, and Playwright's assertions express it
([Let the page finish loading](../usage/writing-tests.md#let-the-page-finish-loading)).

Look again if a suite that already waits for its app's ready state still fails without a quiet wait
and passes with it, or if a second app needs one.

## No authentication

The bridge has no access token and none is planned. It is a development tool for isolated test VMs
and networks, and the README and [Security](../usage/security.md) say what reaching its port
allows. We don't expect anyone to run it with a token, so one would add setup to every client (the
library, CLI, fixture, MCP and a login page in the web UI) without being used. Access is limited by
the network: the firewall rule or a host-only network
([#532](https://github.com/TimoSto/screenreader-speech-capture/issues/532)).

## Playwright MCP was removed

The bridge ran `@playwright/mcp` as a second child service, so that an agent could drive the VM's
browser. The agent skills moved to the Playwright CLI, which connects to the Playwright server like
a test does, and nothing else in the project used MCP. Removing it (API 1.40) drops the bridge's
only required runtime dependency, its second Playwright and Chromium, and a path to remote-control a
browser.

It went in one step, without stubs for the old fields, flags and targets: versions below 1.0.0 promised
no compatibility ([from 1.0.0 on they do](../usage/compatibility.md)). So a client up to 0.16 can't read the status of such a bridge and must be updated
with it, and a start script must drop `--no-mcp` and `--mcp-port`. The major API version stays 1, an
exception to [the frozen answers](#the-answers-of-the-api-are-frozen): the new client works with
older bridges.

## Cancel is a dialog's last button

A dialog of the web UI is `[Confirm] [Cancel]`, on screen and in the tab order, and a question opens
with the focus on Cancel. NVDA reads an opened modal dialog through, which leaves its browse mode
cursor on the last thing in it, and `Enter` there presses that, not the focused button. With the
confirm button last, "Cancel button" followed by `Enter` deleted a session
([#708](https://github.com/TimoSto/screenreader-speech-capture/issues/708)). Making the focused
button the one `Enter` reaches needs no workaround in the dialog. Changing the role to
`alertdialog` or focusing the button again didn't stop the reading.

## A confirmed question says that it is done

After Clear speech, Clear all, Delete session and End session, the web UI writes a status message. The new
focus alone says where the user is, not that the action worked. The message was added because JAWS had named
the dialog's own confirm button instead of the new focus ("Clear Button Unavailable",
[#1022](https://github.com/TimoSto/screenreader-speech-capture/issues/1022)). That turned out to happen only
[while Playwright recorded a trace](../usage/writing-tests.md#avoid-flaky-runs), at least since the message
exists; the version before it wasn't compared. The message stays: it doesn't depend on the focus, and JAWS
said it in 63 of 63 confirmations, with a trace or without.

- **After the dialog, not in it.** Behind an open modal dialog the page is inert, and what is in the dialog
  goes with it. The message follows the focus by 500 ms, so that the two don't compete.
- **`status`, not `alert`,** which could cut off what NVDA says about the new focus.
- **The buttons become unavailable only after 500 ms.** JAWS seemed to say that change of the focused button. A
  repeated confirmation is ignored from the start.
- **Not a `soft-disabled` "Clear speech" button that keeps the focus:** it isn't the button JAWS named, and it
  would be a tab stop that does nothing.

## The Node floor is 24.13.1

Node 22 reaches end of life on 30 April 2027, so the minimum moved to Node 24 before 1.0.0 (a later
raise would be a breaking change). The floor is 24.13.1, not 24.9, although 24.9 is the first with
`shouldUpgradeCallback`: Node 24.0 to 24.13.0 decode `windows-1252` like Latin-1 (`0x80` becomes
`U+0080`, not `€`), and the bridge's default socket encoding is `windows-1252`. CI checks the floor
(`Bridge on Node 24.13.1`).

## The CLI says `--expect`, the library `expectedTarget`

The CLI's `press --expect playwright` and the library's `expectedTarget: 'playwright'` mean the same:
a key is only sent while a window of that browser is in front
([Requiring a target window](../usage/native-input.md#requiring-a-target-window)), else
`WRONG_WINDOW`. The library's `'any'` is what the CLI does without `--expect`. The names stayed
different at 1.0.0. `--expect` is typed often (also on `walk`) and used throughout the shipped
skills, so renaming it would break skills and clients of another version. `expectedTarget` is the
HTTP field's name, and `expect` means an assertion in a Playwright test. `--target` was rejected
because it sounds as if the key is sent to that window. If the two should look alike later, an alias
(`--expected-target`, or `--expect any`) can be added without a major.

## The docs aim for WCAG, the CLIs for rules of their own

The [accessibility statement](../../ACCESSIBILITY.md#what-we-aim-for) covers the web UI, the
documentation and the CLIs, so each needs a goal that can be checked.

**Documentation: WCAG 2.2 AA**, like the web UI, because it is read as web pages. It covers what we write;
GitHub renders it, so contrast, focus and the page around it are not ours. A small test of our own
(`tools/docs-accessibility`) checks what a machine can decide, without a new dependency. The agent skills and the
example dossiers are left out: agents and tests read them.

**CLIs: a short list of rules, no WCAG level.** Many criteria are written for web pages, and in a
terminal much of the rest (contrast, text size, focus) is up to the terminal. A claim of a level would say little about
whether the output can be followed by ear. The rules name what does: text that makes sense line by
line, no meaning by color alone, no redrawn lines.

## Waits respect case, matchers don't

`waitForOutput`, `waitForSequence` and the CLI's `wait` respect case unless `normalize` is set, while
`say`, `until` and the speech matchers ignore it. This stays so from 1.0.0 on, where a new default
would be a major version (#1112). A wait that misses because of case fails visibly, with a timeout;
one that ignored case could end early on other speech and let the test go on too soon. A wait that
should ignore case sets `normalize: true` (`--normalize`).

`{ words }` (`--words`) ignores case in a wait too: it is a pattern kind of its own and means the same
everywhere. Only it goes through the matchers' `compileSay`; strings and regular expressions stay on
`createTextTest`, the copy shared with the bridge. `compileSay` repeats that rule because it also has to
say where and how often a pattern matched; a test in `say-pattern.test.ts` keeps the two in step.

Strings compare in Unicode NFC even when case matters (#1131). Whether `ö` arrived as one character
or as `o` and a combining mark shouldn't decide a wait. The rule lives in `shared` so the client and
the bridge's `GET /speech/wait` agree. When ignoring case, `normalizeText` lowercases both sides
before NFC because lowercasing can introduce combining marks. Whole words use that same rule, so
the dot of a lowercased `İ` is part of the word. Only the comparison changes the text.

A regular expression keeps its source. Lowercasing could turn `\S` into `\s`, and NFC could turn
a choice between `o` and a combining mark in a character class into a single `ö`. With `normalize`
the expression gets the `i` flag and runs on the same prepared text as a string. A wait without
`normalize` runs it on the original speech, so it can still test the exact spelling.

## The requests of the API only get wider

A newer bridge gets the requests of every released client, so within a major API version it goes on
accepting what it accepted: no parameter, field, enum value or key name goes away, no range shrinks,
nothing optional becomes required, and a default stays. Unlike for the
[answers](#the-answers-of-the-api-are-frozen), wider is fine: an old client doesn't use it.

`packages/shared/src/openapi/freeze-requests.test.ts` pins the parameters and bodies, one line per
field (#1012). It fails on a wider request too, and whoever changes the line decides that it is wider;
a test that compares only one way would need rules for every keyword and pattern. The bridge
enforces ranges in its application and domain, not with the schemas, so
`packages/bridge/test/request-limits.test.ts` also sends the widest requests to a real bridge, with
the numbers written out. What a value means (its unit, what `since` counts) no table can pin.
