# Example: Playwright tests with speech capture

Tests that drive a page and check what the screen reader says, using the client's
[Playwright fixture](../../docs/usage/client.md#playwright-fixture).

They need a VM with the bridge, a screen reader and the socket voice
([VM setup](../../docs/usage/vm-setup.md#checklist)), so they do not run in CI. Only `tests/checkout/axe.spec.ts` needs no VM.

The pages and assertions are English. The tests assert only on the names the pages set, never on
the screen reader's words for roles and states, so the screen reader's language doesn't matter
([Assert on what the page controls](../../docs/usage/writing-tests.md#assert-on-what-the-page-controls)).
They run with NVDA and JAWS, except `tests/wcag`: it was recorded with NVDA only and is skipped with JAWS
([how the two differ](../../docs/usage/nvda-and-jaws.md#why-one-test-rarely-passes-with-both)).

## Run them

1. Point them at the bridge: copy `.env.example` to `.env.local` (gitignored) and set the VM's
   address. `playwright.config.ts` loads it; `SR_SPEECH_URL` set in the shell wins, and without
   either the client uses its [stored URL](../../docs/usage/client.md#bridge-url).
2. With Git, Node.js ≥ 24.13.1 and [pnpm](https://pnpm.io/installation), from a clone of this
   repository (the example uses the built client, so build it after every change to it):

   ```bash
   git clone https://github.com/TimoSto/screenreader-speech-capture.git
   cd screenreader-speech-capture
   pnpm install
   pnpm build
   pnpm --filter @screenreader-speech-capture/example-playwright test
   ```

   Create `.env.local` from step 1 in the clone's `examples/playwright` before the last command.

`@playwright/test` is pinned to `1.66.1`, the bridge's default Playwright version. A bridge started
with another `--playwright-version` needs the same major and minor here
([Version](../../docs/usage/playwright-server.md#version)).

## What they show

| File | Test |
|---|---|
| `tests/announcements.spec.ts` | The page title on load and the heading with say all, a focused input, `Tab` to the next control, a live region update. |
| `tests/native-input.spec.ts` | Screen reader commands as native keys with `recordKeys`, which returns what they caused: `h` (next heading) and `Insert+T` (page title). `expectWalk('h', …)` through the headings, checking only the speech ([Asserting a walk](../../docs/usage/client.md#asserting-a-walk)). |
| `tests/existing-fixture.spec.ts` | A suite's own fixture, which signs in, merged with the speech fixture ([Adding it to an existing suite](../../docs/usage/client.md#adding-it-to-an-existing-suite)). |
| `tests/tab-walk.spec.ts` | `expectWalk('Tab', …)` through a sign-in form, against stops written by hand, with the focus checked per stop ([Asserting a walk](../../docs/usage/client.md#asserting-a-walk)). |
| `tests/wcag/wcag-overview.spec.ts` | Tests written from an audit of a dossier ([`w3c-wai`](../dossier/apps/w3c-wai/)) against the live W3C page: a jump through "Page Contents", a language switch and back, a button that hides links, and a known bug marked with `test.fail`. Shared helpers in `tests/wcag/screen-reader-fixtures.ts`. NVDA only: they skip under JAWS. Only these: `pnpm --filter @screenreader-speech-capture/example-playwright test:wcag`. |
| `tests/checkout/checkout.spec.ts` | Six bugs that axe doesn't find, on a [demo page](../inaccessible-checkout/) in a broken and a fixed version: the same tests fail on one (`test.fail`) and pass on the other. The page is served with `page.route`. Only these and the next: `pnpm --filter @screenreader-speech-capture/example-playwright test:checkout`. |
| `tests/checkout/axe.spec.ts` | axe finds nothing on that page, in either version. Plain Playwright: runs in your own Chrome, without the VM. |
| `tests/stale-speech.spec.ts` | Speech of an earlier step doesn't satisfy a later wait: neither what focusing the window said nor what `recordKeys` returned ([The cursor](../../docs/usage/client.md#the-cursor)). |

- `workers: 1` and `channel: 'chrome'` in `playwright.config.ts`: one screen reader, one foreground
  window, the browser real users run.
- Each test gets its own [session](../../docs/usage/speech-capture.md#sessions), and its speech is
  attached to the Playwright report as `speech-transcript`.
- Before each test the fixture gives the browser window OS-level focus, so native keys such as
  `pressKeys('h')` reach the page: the bridge brings the window to the front, or, where it can't, the
  fixture clicks the page content and reloads it
  ([Bringing the browser to the front](../../docs/usage/native-input.md#bringing-the-browser-to-the-front)).
  Set `speechCaptureFocus: false` in `use` where the bridge has no
  [native input](../../docs/usage/native-input.md).

## Use it in your own project

The example depends on the client through the workspace (`workspace:*`). In your own project,
install it pinned instead and copy `playwright.config.ts` and a test:

```bash
npm i -D @screenreader-speech-capture/client@<version> @playwright/test@1.66.1 @types/node
```

The steps are in [Setting up a test project](../../docs/usage/client.md#setting-up-a-test-project).
