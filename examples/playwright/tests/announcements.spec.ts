import { test, expect } from '@screenreader-speech-capture/client/playwright';

const page1 = `<!doctype html>
<html lang="en">
  <head>
    <!-- Without it, Chrome offers to translate the page, and the screen reader reads the offer. -->
    <meta name="google" content="notranslate" />
    <title>Example form</title>
  </head>
  <body>
    <main>
      <h1>Contact</h1>
      <label>Name <input name="name" /></label>
      <button type="button" id="send">Submit</button>
      <div role="status" id="status"></div>
      <script>
        document.getElementById('send').addEventListener('click', () => {
          document.getElementById('status').textContent = 'Message sent';
        });
      </script>
    </main>
  </body>
</html>`;

// A data: URL, not `setContent`: a page without a URL is gone after a reload (about:blank).
const pageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(page1)}`;

// The screen reader reads a page after it has loaded, with pauses: recorded as a step of its own,
// so that speech can't satisfy a later assertion. JAWS says its page summary again about 3 s after
// the first, so the pause that ends the recording is longer than that.
const loadOptions = { firstWithin: 5000, quietFor: 4500, timeout: 45_000 };

test.beforeEach(async ({ page, screenReader: { speech } }) => {
  await speech.record(() => page.goto(pageUrl), loadOptions);
});

test('the page title and heading are announced', async ({
  page,
  screenReader: { speech, recordKeys, keys },
}) => {
  // Reloading makes the screen reader announce the page again.
  const reloaded = await speech.record(() => page.reload(), loadOptions);
  expect(reloaded).toSay({ words: 'Example form' });
  // NVDA goes on to read the page by itself, JAWS doesn't: start say all, from the top.
  await recordKeys(keys.top);
  const read = await recordKeys(keys.sayAll, loadOptions);
  expect(read).toSay({ words: 'Contact' });
});

test('a focused input is announced with its name', async ({ page, screenReader: { speech } }) => {
  const focused = await speech.record(() => page.keyboard.press('Tab'));
  // Only the name the page sets: the words for the role depend on the screen reader and its
  // language.
  expect(focused).toSay({ words: 'Name' });
});

test('Tab moves to the next control and announces it', async ({
  page,
  screenReader: { speech },
}) => {
  await page.getByLabel('Name').focus();
  const next = await speech.record(() => page.keyboard.press('Tab'));
  expect(next).toSay({ words: 'Submit' });
});

test('a live region announces its update', async ({ page, screenReader: { speech } }) => {
  await page.getByRole('button', { name: 'Submit' }).click();
  await speech.waitForOutput(/Message sent/);
});
