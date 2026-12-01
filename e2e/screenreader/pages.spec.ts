// What every page of the UI has to say (docs/ROADMAP.md#m9-e2e-tests-, `pages.spec.ts`).
import { expect, openAndListen, test } from './fixtures.js';
import { nvda } from './nvda.js';

const PAGES = [
  { path: './', name: 'Monitor' },
  { path: 'settings', name: 'Settings' },
  { path: 'setup', name: 'Setup' },
  { path: 'setup/instructions', name: 'Setup instructions' },
];

const texts = (recording: { entries: readonly { text: string }[] }) =>
  recording.entries.map((entry) => entry.text);

for (const { path, name } of PAGES) {
  test(`${name}: the title is announced on load and read with Insert+T`, async ({
    page,
    speech,
    recordKeys,
  }) => {
    // The title as one utterance, so that a heading or a link of the page doesn't count. Between
    // its parts is the "·", which the screen reader may leave out or name.
    const title = expect.stringMatching(new RegExp(`^${name}\\W+Speech Capture`));

    const loaded = await openAndListen(page, speech, path);
    await expect(page).toHaveTitle(`${name} · Speech Capture`);
    expect(texts(loaded), 'said on load').toContainEqual(title);

    const read = await recordKeys(nvda.readTitle);
    expect(texts(read), 'said for Insert+T').toContainEqual(title);
  });
}
