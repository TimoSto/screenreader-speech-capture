import { test, expect } from '@screenreader-speech-capture/client/playwright';

// Speech of an earlier step must not satisfy a later wait (issue #308).

const html = `<!doctype html>
<html lang="de">
  <head><title>Alte Ansagen</title></head>
  <body>
    <p>Einleitung</p>
    <h2>Kontakt</h2>
    <button type="button">Absenden</button>
  </body>
</html>`;

// A data: URL, not `setContent`: a page without a URL is gone after a reload (about:blank).
const pageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

test('the speech of focusing the window is not left for the test', async ({ speech }) => {
  // Give announcements that come late the time to arrive: the test did nothing yet, so there must
  // be nothing to find after the cursor.
  await speech.waitForSilence({ firstWithin: 2000 });
  expect(await speech.getText()).toBe('');
});

test('the speech recordKeys returned does not satisfy a later wait', async ({
  page,
  speech,
  recordKeys,
}) => {
  await page.goto(pageUrl);
  // The screen reader reads the page on load: let it finish.
  await speech.waitForSilence({ firstWithin: 2000 });
  // Browse mode: to the top of the page, then H to the heading.
  await recordKeys('Control+Home');
  const heading = await recordKeys('h');
  expect(heading.entries.map((e) => e.text).join(' ')).toMatch(/Kontakt/);

  // Tab announces the button, not the heading.
  await page.keyboard.press('Tab');
  await expect(speech.waitForOutput(/Kontakt/, { timeout: 3000 })).rejects.toThrow(
    /No speech matched/,
  );
  await speech.waitForOutput(/Absenden/);
});
