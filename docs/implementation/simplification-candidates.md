# Simplification candidates

A backlog of things to drop or simplify, found by an architect and an engineer review of the code.
Items keep their id (`S1`, …) when others are removed, so a PR can name the one it does.
It is **not a decision record**: nothing here is agreed yet. Once an item is decided, the lasting
reason goes in [Decisions](decisions.md) and the item is removed from here.

    All figures are estimates from reading the code and counting lines. Memory was **not profiled**:
measure the bridge's RSS (`ps -o rss`) before and after any change.

Last checked against the code on 2026-12-05:

| Item | Status |
|---|---|
| S1 child services off by default | Open, valid, needs a decision |
| S2 lower config maxima | Open, valid |
| S3 transcript string and listener copy | Not relevant: not worth doing |
| S4 three "yield every N" mechanisms | Not relevant: the premise doesn't hold |
| S6 simpler releases | Open, valid, needs a decision |
| S7 drop the DTO mapping layer | Open, valid, needs a decision (suggestion: keep) |

## Where the memory goes

- The bridge process itself is lean: a few MB of heap, a bundle of about 250 KB, plain
  `node:http` / `node:net`, no web framework. The speech buffer holds 10,000 entries by default
  (about 3 MB for typical lines).
- `playwright.enabled` and `mcp.enabled` default to `true`
  (`packages/bridge/src/domain/config/defaults.ts`). Starting the bridge therefore starts two more
  Node processes, plus Chromium once a client connects: roughly 100-300 MB or more.
- The configurable maxima allow far more than any screen reader produces: `maxEntries` up to
  1,000,000 and `maxLineBytes` up to 16 MB (`packages/shared/src/rules/limits.ts`). There is no
  total-bytes cap on the speech log, so even the defaults (10,000 lines of up to 64 KB) don't bound
  it to less than hundreds of MB.

## Done

- Client build time: `tsdown` generated declarations from `tsconfig.json`, which includes `test/`,
  so the dts step type-checked the tests too. `packages/client/tsconfig.build.json` (src only)
  halves the build (about 18 s to about 9 s). The generated `index.d.mts` is unchanged.
- Pass-through services: `CaptureService` was the only pure forwarder and is gone. The other
  services hold rules and stay, see [Decisions](decisions.md#services-stay-where-they-hold-a-rule).
- Dead code and needless exports: removed `ConfigPatchDto` and the `export` of `readJson`,
  `MAX_BODY_BYTES`, `errorResponse` and 30 `*Deps` / `*Options` types used only in their own file.
- Config validated once: the bridge uses the shared valibot `ConfigPatchSchema` instead of its own
  `checks.ts` / `schema.ts` and the equivalence test. Child-service ports (min 1) now live in the
  schema, see [Decisions](decisions.md).
- Live `PUT /config` re-apply: settings now apply on the next start, see
  [Decisions](decisions.md#settings-apply-on-the-next-start).
- Client `seen` cap: timeout errors from the client's waits and `waitForSilence` keep the last
  `API_LIMITS.wait.seen` entries, like the bridge.

## Open

- **S1** *(open, needs a decision)* Default `playwright.enabled` and `mcp.enabled` to `false`. Needs
  docs and test updates and a breaking-change PR title (`fix(bridge)!:`). Still the largest memory
  saving, but not a quick win: a default install would lose `/playwright` and `/playwright-mcp`
  until they are switched on. `pnpm dev` already starts without both; that covers development only.
- **S2** *(open, low risk)* Lower the config maxima: `maxEntries.max` to about 100,000,
  `maxLineBytes.max` to about 1 MB (default 64 KB to something like 16 KB). Optionally add a
  total-bytes cap in `SpeechLog`. The limits are unchanged. A config file with a value above a new
  maximum would no longer pass the check, so lowering a maximum is a breaking change too; a lower
  default or a total-bytes cap alone is not.

## Needs a decision (largest payoff, highest risk)

- **S6** *(open)* **`tools/release`** (about 540 lines without tests, plus about 240 lines in
  `publish.yml`, `finalize-releases.yml` and `pr-title.yml`): independent per-package versions from
  Conventional Commit PR titles. Independent versions let one package release without the other
  ([decision](decisions.md#the-client-checks-only-the-major-api-version)), and the tags show it is
  used (bridge 0.4.1, client 0.3.0). If they were always installed together, a single version and
  `npm version` would be enough.
- **S7** *(open)* **DTO mapping layer** (`adapters/in/http/dto/*`, about 260 lines without tests):
  maps field by field. It is a deliberate rule in `CLAUDE.md` and keeps the model apart from the
  wire format; only drop it for less ceremony. Suggestion: keep.

## Not relevant

- **S3** Skip building the transcript string in `TranscriptService` unless debug logging is on; drop
  the listener array copy in `in-process-event-bus.ts`. Not worth doing: `BridgeLog` already drops
  the line below `debug`, so all that is saved is one short string per speech line, at the price of a
  level query on the `Logger` port. Without the copy, a listener that subscribes during a publish
  would also get the event being published.
- **S4** Three "yield every N" mechanisms for replay. There are two, not three: `follow-log.ts` only
  pages through the log and calls the `pace` it is given. `SseHub.pace` (backpressure and a yield
  every 256 frames) and `yieldEvery` in `composition/pace.ts` (waits and captures) share only a
  counter and a `setImmediate`, in layers that may not import each other
  ([Runtime model](architecture.md#runtime-model)). Merging them saves a few lines next to the
  no-gap, no-duplicate SSE guarantee.

## Keep as is

`SpeechLog` and its sessions, the SSE hub and TCP parser (resource handling is correct and
bounded), the `Clock` and `ConfigStore` ports, `tools/fake-speech`, `text-match`.
