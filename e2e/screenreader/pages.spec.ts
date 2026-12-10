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

// NVDA says a landmark's name before its role (default settings, recorded on the VM). That order is
// what `startsWith` relies on; the role words themselves are never asserted (e2e/README.md#rules).
// `expectWalk` matches the whole speech of a press (its utterances joined), so `^` holds when the
// landmark's utterance comes first in the press.

/** A press whose speech starts with `name`: what is named further in doesn't count. */
const startsWith = (name: string): RegExp => new RegExp(`^${name}\\b`, 'i');

/**
 * A landmark without a name of its own, known by `name`: the page's text, wherever the screen
 * reader puts it between the role words of its language and its separators.
 */
const mentions = (name: string): RegExp => new RegExp(`\\b${name}\\b`, 'i');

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
    expectWalk,
  }) => {
    // The banner and the main area have no name of their own. By position, not by name: on the
    // Setup pages the main area and a landmark in it are both "Setup".
    const all = [
      { name: 'Speech Capture', said: mentions('Speech Capture') },
      { name: 'Pages', said: startsWith('Pages') },
      { name: heading, said: mentions(heading) },
      ...landmarks.map((name) => ({ name, said: startsWith(name) })),
    ];

    await openAndListen(page, speech, path);
    // Reading the page after loading has left the screen reader at its end, in browse mode: no page
    // puts the focus in a field when it loads, or `d` would be typed there. At the top it is in the
    // banner, so the first jump goes to the second landmark.
    await recordKeys(nvda.top);

    await expectWalk(nvda.nextLandmark, [
      ...all
        .slice(1)
        .map((landmark) => ({ say: landmark.said, label: `forward to ${landmark.name}` })),
      {
        // After the last one there is no further landmark.
        say: null,
        label: 'after the last landmark',
        check: (step) => {
          for (const landmark of all) expect(step.text, landmark.name).not.toMatch(landmark.said);
        },
      },
    ]);
    // The way back to the banner passes the same ones: a landmark too many would put it out of step.
    await expectWalk(
      nvda.previousLandmark,
      all
        .slice(0, -1)
        .reverse()
        .map((landmark) => ({ say: landmark.said, label: `back to ${landmark.name}` })),
    );
  });
}
