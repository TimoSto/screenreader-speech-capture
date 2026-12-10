// The titles and landmarks of the two Setup pages (harness/page-structure.ts). On both the main
// area is "Setup", with a landmark "Setup" in it.
import { test } from '../harness/fixtures.js';
import { announcesTitle, walksLandmarks, type PageStructure } from '../harness/page-structure.js';

const check: PageStructure = {
  path: 'setup',
  name: 'Setup',
  heading: 'Setup',
  landmarks: ['Setup', 'Status', 'Speech test'],
};

const instructions: PageStructure = {
  path: 'setup/instructions',
  name: 'Setup instructions',
  heading: 'Setup',
  landmarks: ['Setup', 'Socket voice', 'Screen reader', 'Test machine'],
};

test.describe('Check', () => {
  test('the title is announced on load and read with Insert+T', announcesTitle(check));
  test('the landmark keys reach each landmark, which says its name', walksLandmarks(check));
});

test.describe('Instructions', () => {
  test('the title is announced on load and read with Insert+T', announcesTitle(instructions));
  test('the landmark keys reach each landmark, which says its name', walksLandmarks(instructions));
});
