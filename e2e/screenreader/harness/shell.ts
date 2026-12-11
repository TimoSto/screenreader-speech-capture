// The page objects of the shell: the navigation rail and the Setup tabs.
import type { Locator, Page } from '@playwright/test';

/** The rail's link to the page `name`. */
export const railLink = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true });

/** The Setup tab `name`. */
export const setupTab = (page: Page, name: string): Locator =>
  page.getByRole('navigation', { name: 'Setup' }).getByRole('link', { name, exact: true });
