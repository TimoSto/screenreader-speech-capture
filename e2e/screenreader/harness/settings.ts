// The page objects of Settings.
import type { Page } from '@playwright/test';

/** The text field `name`. */
export const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

/** The select `name`. */
export const select = (page: Page, name: string) =>
  page.getByRole('combobox', { name, exact: true });

export const bufferField = (page: Page) => field(page, 'Speech buffer size');
