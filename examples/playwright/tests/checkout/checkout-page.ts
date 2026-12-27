// The demo page examples/inaccessible-checkout, in both versions.
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

export const versions = ['broken', 'fixed'] as const;
export type Version = (typeof versions)[number];

const folder = fileURLToPath(new URL('../../../inaccessible-checkout/', import.meta.url));
const origin = 'http://checkout.example';

/** Serves the page's files from this machine, also to the VM's browser: no web server needed. */
export async function serveCheckout(page: Page) {
  await page.route(`${origin}/**`, (route) => {
    const file = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    return ['index.html', 'checkout.js'].includes(file)
      ? route.fulfill({ path: folder + file })
      : route.fulfill({ status: 404 });
  });
}

export const checkoutUrl = (version: Version) => `${origin}/${version === 'fixed' ? '?fixed' : ''}`;
