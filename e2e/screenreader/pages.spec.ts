// What every page of the UI has to say (docs/ROADMAP.md#m9-e2e-tests-, `pages.spec.ts`).
import { expect, openAndListen, test } from './fixtures.js';
import { nvda } from './nvda.js';

// `heading` is the level 1 heading, which names the main area, `landmarks` what is in it, in order.
const PAGES = [
  { path: './', name: 'Monitor', heading: 'Monitor', landmarks: ['Sessions', 'Speech log'] },
  {
    path: 'settings',
    name: 'Settings',
    heading: 'Settings',
    landmarks: ['Speech capture', 'Playwright and MCP', 'Bridge log', 'Appearance'],
  },
  { path: 'setup', name: 'Setup', heading: 'Setup', landmarks: ['Setup', 'Status', 'Speech test'] },
  {
    path: 'setup/instructions',
    name: 'Setup instructions',
    heading: 'Setup',
    landmarks: ['Setup', 'Socket voice', 'Screen reader', 'Test machine'],
  },
];

const texts = (recording: { entries: readonly { text: string }[] }) =>
  recording.entries.map((entry) => entry.text);

/** An utterance that starts with `name`: what is named further in doesn't count. */
const startsWith = (name: string): unknown => expect.stringMatching(new RegExp(`^${name}\\b`));

for (const { path, name, heading, landmarks } of PAGES) {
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

  test(`${name}: the landmark keys reach each landmark, which says its name`, async ({
    page,
    speech,
    recordKeys,
  }) => {
    // The banner has no name of its own: it is known by what it starts with.
    const all = ['Speech Capture', 'Pages', heading, ...landmarks];

    await openAndListen(page, speech, path);
    // Reading the page after loading has left the screen reader at its end. At the top it is in
    // the banner, so the first jump goes to the second landmark.
    await recordKeys(nvda.top);

    for (const landmark of all.slice(1)) {
      const said = texts(await recordKeys(nvda.nextLandmark));
      expect.soft(said, `forward to ${landmark}`).toContainEqual(startsWith(landmark));
    }
    // After the last one there is no further landmark.
    const after = texts(await recordKeys(nvda.nextLandmark));
    for (const landmark of all) {
      expect.soft(after, 'after the last landmark').not.toContainEqual(startsWith(landmark));
    }
    // The way back to the banner passes the same ones: a landmark too many would put it out of step.
    for (const landmark of all.slice(0, -1).reverse()) {
      const said = texts(await recordKeys(nvda.previousLandmark));
      expect.soft(said, `back to ${landmark}`).toContainEqual(startsWith(landmark));
    }
  });
}
