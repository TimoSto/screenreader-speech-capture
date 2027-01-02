# @screenreader-speech-capture/client

Test client for the screenreader-speech-capture bridge: library, Playwright fixture and CLI.

It talks to the bridge's HTTP API so your tests and agents can wait for and check what the screen reader announced.

## Install

```bash
npm install --save-dev @screenreader-speech-capture/client@<version>
```

Node.js ≥ 24.13.1. Your project needs `@types/node`. `@playwright/test` is an optional peer dependency, needed
only for the Playwright fixture: 1.62.0 or later, with the same major and minor as the bridge's
Playwright. See
[Setting up a test project](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md#setting-up-a-test-project).

## Point it at the bridge

```bash
npx @screenreader-speech-capture/client config set url http://my-test-vm:5151   # once per user
npx @screenreader-speech-capture/client status                                   # checks the connection
```

`SR_SPEECH_URL` (handy in CI) or an explicit URL win over the stored one
([Bridge URL](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md#bridge-url)).

## Playwright fixture

```ts
import { test, expect } from '@screenreader-speech-capture/client/playwright';

test('submit button is announced', async ({
  page,
  screenReader: { speech, recordKeys, gotoAndListen },
}) => {
  // The screen reader reads the page after it has loaded: record that as a step of its own,
  // or that speech can satisfy the next assertion.
  await gotoAndListen('https://example.org/form');
  // An action and what it said
  const focused = await speech.record(() => page.getByRole('button', { name: 'Submit' }).focus());
  expect(focused).toSay({ words: 'Submit' });

  // Screen reader commands and what they said: from the top, `h` only reaches headings
  await recordKeys('Control+Home');
  const heading = await recordKeys('h');
  expect(heading).toSay({ words: 'Delivery address' });
});
```

The fixture opens the browser on the VM through the bridge, brings it to the front, and gives each
test its own session with the transcript in the report. Run with `workers: 1`
and a test `timeout` of 90 s, as reading a page aloud takes time
([Playwright fixture](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md#playwright-fixture)).
To combine it with the fixtures you have, see
[Adding it to an existing suite](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md#adding-it-to-an-existing-suite).

## Library

```ts
import { SpeechCaptureClient } from '@screenreader-speech-capture/client';

const sr = new SpeechCaptureClient(); // URL from SR_SPEECH_URL or the stored one
await sr.startSession('checkout');
const { entries } = await sr.recordKeys('Insert+T'); // presses the keys, returns what was said
console.log(entries.map((e) => e.text)); // [ 'Checkout - Google Chrome' ]
await sr.endSession();
```

Where others use the same screen reader, `startSession` returns the session and
`endSession({ session: id })` ends only that one.

All functions: [Functions](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client-api.md#functions).

## CLI for agents and scripts

```bash
npm i -g @screenreader-speech-capture/client@<version>
screenreader-speech-capture-client config set output json
screenreader-speech-capture-client session start "audit checkout page"
screenreader-speech-capture-client focus                    # the browser to the front
screenreader-speech-capture-client press h --capture        # a screen reader command and what it said
screenreader-speech-capture-client --help --json            # every command with its JSON Schema
```

Agents drive the browser with the Playwright CLI, attached to `ws://my-test-vm:5151/playwright`. The
loop, exit codes and recovery are in [Agents](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/agents.md).

## Compatibility

From 1.0.0 on, the package follows semver: a change that breaks the library, the Playwright fixture or
the CLI with its `--json` output is a major version. What exactly is covered:
[Compatibility promise](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/compatibility.md).

The client checks the bridge's API major version on every answer (`IncompatibleBridgeError` when it
differs); the package versions don't have to match. Against a bridge with an older minor version, a
call that needs more says to update the bridge
([Versioning](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/http-api.md#versioning)).

## Links

- [Repository](https://github.com/TimoSto/screenreader-speech-capture)
- [Client documentation](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/usage/client.md)
- [All documentation](https://github.com/TimoSto/screenreader-speech-capture/blob/main/docs/README.md)
- [The bridge](https://www.npmjs.com/package/@screenreader-speech-capture/bridge)

## License

[MIT](https://github.com/TimoSto/screenreader-speech-capture/blob/main/LICENSE)
