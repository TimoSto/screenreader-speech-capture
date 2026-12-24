import { test, expect } from '@screenreader-speech-capture/client/playwright';

const signIn = `<!doctype html>
<html lang="en">
  <head>
    <!-- Without it, Chrome offers to translate the page, and the screen reader reads the offer. -->
    <meta name="google" content="notranslate" />
    <title>Sign in</title>
  </head>
  <body>
    <main>
      <h1>Sign in</h1>
      <form>
        <label>Email <input type="email" autocomplete="off" /></label>
        <label>Password <input type="password" /></label>
        <label><input type="checkbox" /> Remember me</label>
        <button type="button">Sign in</button>
      </form>
    </main>
  </body>
</html>`;

// A data: URL, not `setContent`: a page without a URL is gone after a reload (about:blank).
const pageUrl = `data:text/html;charset=utf-8,${encodeURIComponent(signIn)}`;

test('Tab from Email reaches each control of the sign-in form, by name', async ({
  page,
  screenReader: { speech, expectWalk },
}) => {
  await speech.record(() => page.goto(pageUrl), {
    firstWithin: 5000,
    quietFor: 3000,
    timeout: 45_000, // reading a page can take longer than the default 10 s
  });
  // Start from a known element, not from the top of the page.
  await speech.record(() => page.getByLabel('Email').focus());

  // The stops, written by hand from the design: never collected from the page
  // (docs/usage/writing-tests.md#write-the-expected-tab-stops-yourself). The speech is checked by
  // the fixture, the focus by each stop's own `check`.
  await expectWalk('Tab', [
    {
      say: { words: 'Password' },
      check: () => expect(page.getByLabel('Password')).toBeFocused(),
    },
    {
      say: { words: 'Remember me' },
      check: () => expect(page.getByLabel('Remember me')).toBeFocused(),
    },
    {
      say: { words: 'Sign in' },
      check: () => expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused(),
    },
  ]);
});
