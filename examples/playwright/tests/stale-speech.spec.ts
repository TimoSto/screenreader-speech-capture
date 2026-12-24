import { test, expect } from '@screenreader-speech-capture/client/playwright';

// Speech of an earlier step must not satisfy a later wait (issue #308).

const html = `<!doctype html>
<html lang="en">
  <head>
    <!-- Without it, Chrome offers to translate the page, and the screen reader reads the offer. -->
    <meta name="google" content="notranslate" />
    <title>Old announcements</title>
  </head>
  <body>
    <p>Introduction</p>
    <h2>Contact</h2>
    <button type="button">Submit</button>
  </body>
</html>`;

// A data: URL, not `setContent`: a page without a URL is gone after a reload (about:blank).
const pageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;

// The screen reader reads a page after it has loaded, with pauses: recorded as a step of its own,
// so that speech can't satisfy a later assertion.
const loadOptions = { firstWithin: 5000, quietFor: 3000, timeout: 45_000 };

test('the speech of focusing the window is not left for the test', async ({
  page,
  screenReader: { speech },
}) => {
  // Only a test that asks for `page` gets the fixture's focus and drain: without it, the speech of
  // the previous test's window closing would be left after the cursor.
  void page;
  // Give announcements that come late the time to arrive: the test did nothing yet, so there must
  // be nothing to find after the cursor.
  await speech.waitForSilence({ firstWithin: 2000 });
  expect(await speech.getText()).toBe('');
});

test('the speech recordKeys returned does not satisfy a later wait', async ({
  page,
  screenReader: { speech, recordKeys },
}) => {
  await speech.record(() => page.goto(pageUrl), loadOptions);
  // Browse mode: to the top of the page, then H to the heading.
  await recordKeys('Control+Home');
  const heading = await recordKeys('h');
  expect(heading).toSay({ words: 'Contact' });

  // Tab announces the button, not the heading.
  await page.keyboard.press('Tab');
  await expect(speech.waitForOutput(/Contact/, { timeout: 3000 })).rejects.toThrow(
    /No speech matched/,
  );
  await speech.waitForOutput(/Submit/);
});
