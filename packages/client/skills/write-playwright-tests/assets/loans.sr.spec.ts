// From the audit of the dossier workflow "Extend a loan" (the library example of the plugin app-dossier).
import { ANNOUNCEMENT, expect, openPage, STATE, test } from './fixtures.sr.js';

test('a member finds the overdue loan, extends it and hears the new date', async ({
  page,
  screenReader: { speech, recordKeys, walkTo, keys },
}) => {
  // The title is announced: `openPage` waits for it.
  await openPage({ page, speech, recordKeys, keys }, '/account/loans', /My loans/);

  // The table key only reaches tables, so hearing the name there shows that it is one.
  await walkTo(keys.nextTable, { words: 'Current loans' });

  // The rows are test data that can change; that one is overdue is the state this test needs.
  await walkTo('Down', { words: 'overdue' });

  // The button key only reaches buttons. After the overdue loan, the next one is that loan's.
  const extend = await walkTo(keys.nextButton, { words: 'Extend' }, { max: 1 });
  expect(extend).not.toSay(STATE.unavailable);

  const message = page.getByText(/Extended until/);
  const extended = await speech.record(async () => {
    await recordKeys('Enter');
    await expect(message).toBeVisible();
  }, ANNOUNCEMENT);
  // The date is another one on every run: its shape, not its value.
  expect(extended).toSay(/Extended until \d{1,2} \w+ \d{4}/);
});
