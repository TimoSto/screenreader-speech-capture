# Docs review: what's left

Handoff notes for the docs fixes from the newcomer review (2026-12-02). Delete this file once the
work is done; don't commit it.

## Status

- **PR #433**, **PR #435**: merged.
- **PR #436** (`docs/test-lifecycle-diagram`, based on `main`): open. Covers PR 3.
- **PR #437** (`docs/shorter-input-mcp-sentences`, based on `main`): open. The optional part of
  PR 2 item 5 (`native-input.md`, `playwright-mcp.md`).
- Still open: the items under "Needs a decision first".

## PR 2: `docs: make the client guide easier to scan` (stacked on #433)

All in `docs/usage/client.md` unless noted.

1. **Fixture example follows the rules** (section "Playwright fixture"): replace
   `toContain('Submit, button')` / `toContain('Name, edit, blank')` with assertions on the page's
   names (`toMatch(/Submit/)`, `toMatch(/Name/)`). Fix the odd order (Tab from "Submit" to "Name"):
   focus "Name" first, then Tab to "Submit". The `recordKeys('h')` heading check can stay
   (`/heading/` or the heading's text).
2. **Split "The fixture:" bullets** into:
   - "What the fixture does for you" (3–4 bullets): connects to the bridge's Playwright server with
     `headless: false`, checks the Playwright version (`PlaywrightVersionError`), focuses the browser
     window before each test and consumes that speech, starts a session per test and attaches the
     transcript.
   - "Fixture options": a table. Options in the code (`packages/client/src/adapters/in/playwright/`):
     `speechCaptureUrl`, `speechCaptureExposeNetwork`, `speechCaptureFocus`, `speechCaptureGuard`,
     `speechCaptureAttach` (`'always' | 'on-failure' | 'off'`, default `'always'`). Read the defaults of
     the others from the source before writing them down.
   - Keep the rest (native input fixtures, `expectedTarget`, session warnings
     `speech-session-replaced` / `speech-session-lost`) in a "Details" subsection after the table.
3. **Move the migration notes** out of the introductions into a "Migrating from older versions"
   section at the end of each page:
   - `client.md`: package renamed from `screenreader-speech-capture-client` (up to 1.0.1).
   - `vm-setup.md` "Install the bridge": package renamed from `screenreader-speech-capture` (up to
     0.11.3), command renamed (up to 0.0.1 of the new package).
4. **One package manager in user docs:** `client.md` and `examples/playwright/README.md` ("Use it
   in your own project") use `pnpm add -D`; the README and `agents.md` use `npm i`. Switch the user
   docs to `npm i -D` (the monorepo's own commands stay pnpm).
5. **Shorter sentences** in "Setting up a test project", especially step 4 (Playwright version: four
   facts, three links in one item). Same treatment, if there's time, for `native-input.md` and
   `playwright-mcp.md`: fewer parenthetical links per sentence, and move API-version asides
   ("API 1.32, Windows") out of the guide text into the reference pages.
6. Update the `client.md` row in `docs/README.md` if the sections change.

## PR 3: `docs: add a test lifecycle diagram` (stacked on PR 2)

- A mermaid sequence diagram "A test with the fixture, step by step": session start → window focus
  → speech consumed → `record` of each step → session end → transcript attached. Per the docs
  conventions it goes in a flow file (`docs/usage/flows/playwright-mcp.md` has the fixture flows:
  extend it, or add one there), with a contents-list entry, and links to the prose in `client.md`.
  Link it from the fixture section.

## Needs a decision first (code, not docs)

These came out of the review but change code or need a real VM. Ask the maintainer before doing them.

- **A helper for recordings:** done as `recording.text` (PR #438).
- **Readable timeouts:** tracked in #439.
- **English, standalone example:** tracked in #440.
- **`setup-vm.ps1`:** tracked in #441.

## Facts gathered (so they needn't be looked up again)

- `status` text format: `packages/client/src/adapters/in/cli/format.ts` (`formatStatus`); samples in
  `format.test.ts`. API version is in `packages/shared/src/api-version.ts`, the MCP version in
  `packages/bridge/package.json`, default ports in `packages/bridge/src/domain/config/defaults.ts`.
- `packages/ui/src/lib/core/instructions.test.ts` requires `vm-setup.md` to contain the install,
  add-voice and firewall commands exactly as the UI shows them: don't reword those.
- `packages/ui/src/lib/core/setup.test.ts` links to `vm-setup.md#firewall` and
  `troubleshooting.md#speech`: keep those anchors.
- Markdown isn't run through prettier (`.prettierignore` has `*.md`), and no test checks links:
  check anchors by hand.
- Stacked PRs are squash-merged: after #433 merges, rebase PR 2 onto `main` (see the memory note on
  stacked PR conflicts).
