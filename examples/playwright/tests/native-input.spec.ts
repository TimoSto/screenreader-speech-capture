import { test, expect } from '@screenreader-speech-capture/client/playwright';

const html = `<!doctype html>
<html lang="en">
  <head>
    <!-- Without it, Chrome offers to translate the page, and the screen reader reads the offer. -->
    <meta name="google" content="notranslate" />
    <title>Your basket</title>
  </head>
  <body>
    <p>Introduction</p>
    <h2>Delivery address</h2>
    <p>Main Street 1</p>
    <h2>Payment</h2>
    <p>Invoice</p>
    <h2>Summary</h2>
  </body>
</html>`;

// A data: URL, not `setContent`: a page without a URL is gone after a reload (about:blank).
const pageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

// The screen reader reads a page after it has loaded, with pauses: recorded as a step of its own,
// so that speech can't satisfy a later assertion.
const loadOptions = { firstWithin: 5000, quietFor: 3000, timeout: 45_000 };

// The fixture gives the browser window OS-level focus before each test (turn off with
// `speechCaptureFocus: false`), so native keys reach the page.
test.beforeEach(async ({ page, screenReader: { speech } }) => {
  await speech.record(() => page.goto(pageUrl), loadOptions);
});

test('the screen reader jumps to the next heading', async ({ screenReader: { recordKeys } }) => {
  // Browse mode: to the top of the page, then H, the next heading (NVDA / JAWS quick navigation).
  // The bridge records from right before the key until the speech pauses.
  await recordKeys('Control+Home');
  const heading = await recordKeys('h');
  expect(heading).toSay({ words: 'Delivery address' });
});

test('h walks the headings in order', async ({ screenReader: { recordKeys, expectWalk } }) => {
  await recordKeys('Control+Home');
  // In browse mode the focus doesn't follow the reading position, so the stops check only the
  // speech: no `check` (docs/usage/client.md#asserting-a-walk).
  await expectWalk('h', [
    { say: { words: 'Delivery address' } },
    { say: { words: 'Payment' } },
    { say: { words: 'Summary' } },
  ]);
});

test('Insert + T gives the page title', async ({ screenReader: { recordKeys } }) => {
  // The native input Insert + T makes NVDA read the page title.
  const title = await recordKeys('Insert+T');
  expect(title).toSay({ words: 'Your basket' });
});
