import { test, expect } from '@screenreader-speech-capture/client/playwright';

const html = `<!doctype html>
<html lang="de">
  <head><title>Überschriften</title></head>
  <body>
    <h1>Start</h1>
    <h2>Details</h2>
  </body>
</html>`;

// A data: URL, not `setContent`: a page without a URL is gone after a reload (about:blank).
const pageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

// The fixture gives the browser window OS-level focus before each test (turn off with
// `speechCaptureFocus: false`), so native keys reach the page.
test('the screen reader jumps to the next heading', async ({ page: p, recordKeys }) => {
  await p.goto(pageUrl);
  // Browse mode: H moves to the next heading (NVDA / JAWS quick navigation). The bridge records
  // from right before the key until the speech pauses.
  const { entries } = await recordKeys('h');
  expect(entries.map((e) => e.text).join(' ')).toMatch(/Überschrift/i);
});

test('Insert + T gives the page title', async ({ page: p, speech, recordKeys }) => {
  await p.goto(pageUrl);
  // The screen reader announces the title on load too: let that finish, so it can't satisfy the
  // test. Then the native input Insert + T makes NVDA read the page title.
  await speech.waitForSilence({ firstWithin: 2000 });
  const { entries } = await recordKeys('Insert+T');
  expect(entries.map((e) => e.text).join(' ')).toMatch(/Überschriften/);
});
