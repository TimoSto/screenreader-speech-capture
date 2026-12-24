// Stands in for the fixtures a test suite already has: it signs in and provides the app's
// selectors. It knows nothing about speech capture.
import { test as base, type Locator, type Page } from '@playwright/test';

const html = `<!doctype html>
<html lang="en">
  <head>
    <!-- Without it, Chrome offers to translate the page, and the screen reader reads the offer. -->
    <meta name="google" content="notranslate" />
    <title>Example shop</title>
  </head>
  <body>
    <main>
      <form id="login">
        <label>User <input name="user" /></label>
        <button>Sign in</button>
      </form>
      <section id="orders" hidden>
        <h1>Your orders</h1>
        <button type="button">New order</button>
      </section>
      <script>
        document.getElementById('login').addEventListener('submit', (event) => {
          event.preventDefault();
          event.target.hidden = true;
          document.getElementById('orders').hidden = false;
        });
      </script>
    </main>
  </body>
</html>`;

export interface App {
  newOrder: Locator;
}

async function signIn(page: Page): Promise<App> {
  await page.goto(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await page.getByLabel('User').fill('demo');
  await page.getByRole('button', { name: 'Sign in' }).click();
  return { newOrder: page.getByRole('button', { name: 'New order' }) };
}

export const test = base.extend<{ app: App }>({
  app: async ({ page }, use) => {
    await use(await signIn(page));
  },
});
