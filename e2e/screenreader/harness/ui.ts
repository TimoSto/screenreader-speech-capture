// Locators every page of the UI uses. Those of one area are in its `harness/<area>.ts`.
import type { Page } from '@playwright/test';

/** The button `name`: a string is its exact name. */
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name });

// A question is an alert dialog, a form a dialog.
export const dialog = (page: Page) => page.getByRole('dialog').or(page.getByRole('alertdialog'));

/** The live status that shows `text`. */
export const status = (page: Page, text: string) =>
  page.getByRole('status').filter({ hasText: text });
