# Adding the speech fixture to a suite

Propose this, and change files only with a yes. Full description, also for suites that override `page`
or launch their own browser:
<https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md#adding-it-to-an-existing-suite>.
Read that page if the suite's fixtures do more than sign in.

## What to propose

1. **Versions.** `client status --json` gives the bridge's `playwright.version`. The suite's
   `@playwright/test` must have the same major and minor. If it differs, show both ways and let the
   user choose: change the suite's version, or start the bridge with `--playwright-version`. Don't
   change the bridge yourself.
2. **The package**, as an exact version and with the suite's package manager:
   `@screenreader-speech-capture/client`, plus `@types/node` in a TypeScript project that lacks it.
   It needs 0.18.0 or newer, which has the `screenReader` fixture the templates use. Take the
   version of the installed CLI if it is that new, otherwise the newest
   (`npm view @screenreader-speech-capture/client version`). No `playwright install`: the browser runs
   on the VM.
3. **A config of its own**, from [the template](../assets/playwright.screenreader.config.ts). One screen
   reader means `workers: 1`, which would slow the other tests down. Take `baseURL`, `webServer` and
   `testDir` from the existing config.
4. **The existing config skips the new files**: `testIgnore: '**/*.sr.spec.ts'`, added to what it
   already ignores.
5. **A fixtures file**, from [the template](../assets/fixtures.sr.ts), next to the specs.
6. A script in `package.json`, such as `"test:sr": "playwright test -c playwright.screenreader.config.ts"`.

If the suite is only for screen reader tests, put the options into its own config instead of 3 and 4.

The bridge's address goes into `SR_SPEECH_URL` or the client's stored URL, not into a committed file.

## The address under test

The browser runs on the VM, so `localhost` is the VM. For a dev server on the test machine, set
`speechCaptureExposeNetwork: '<loopback>'`.

## The suite's own fixtures

Merge them, so page objects, data and the sign-in keep working. Here `appTest` is the suite's `test`,
whose `app` fixture signs in:

```ts
import { mergeTests } from '@playwright/test';
import { test as speechTest } from '@screenreader-speech-capture/client/playwright';
import { test as appTest } from './app-fixtures.js';

export const test = mergeTests(speechTest, appTest).extend({
  app: async ({ app, screenReader: { speech } }, use) => {
    // Signing in made the screen reader talk: wait for a pause and move past it, so that speech
    // can't satisfy the test's first assertion.
    await speech.record(() => {}, { firstWithin: 5000, quietFor: 3000, timeout: 45_000 });
    await use(app);
  },
});
```

- `speechTest` comes first. If the suite's fixture overrides `page`, it comes last instead.
- A fixture that launches its own browser or sets `headless` doesn't work here: the browser must be the
  one on the VM. Leave it out of the merge and tell the user what is missing then.
- With a `storageState` there is nothing to wait for. Set it in the new config too.
- The transcript in the report contains what was read while signing in. If reports are shared, suggest
  `speechCaptureAttach: 'off'`.

Done when `npx playwright test -c <config> --list` loads without an error.
