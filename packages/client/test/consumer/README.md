# Consumer check

What a test project sees of the published client. CI copies this folder and installs the packed
client into it. It is not part of this package's own type check.

- The job `peer-range` does so with the oldest and the current `@playwright/test` the client accepts,
  type-checks the tests and lists them (no bridge, no browser).
- The job `node-versions` does so on each Node release line the client accepts, and also runs
  `smoke.mjs`: the library and the CLI against a real bridge.
- The job `playwright-real` starts a bridge with its real Playwright server and Playwright MCP
  (`wait-ready.mjs` waits for them) and runs `real/real.spec.ts` with
  `playwright.real.config.ts`: headless, no native input.
