// The titles, landmarks and headings of the two Setup pages (harness/page-structure.ts). On both the main
// area is "Setup", with a landmark "Setup" in it.
import { test } from '../harness/fixtures.js';
import {
  announcesTitle,
  walksHeadings,
  walksLandmarks,
  type PageStructure,
} from '../harness/page-structure.js';

const check: PageStructure = {
  path: 'setup',
  name: 'Setup',
  heading: 'Setup',
  landmarks: ['Setup', 'Status', 'Speech test'],
  sections: [
    { name: 'Status', level: 2 },
    { name: 'Speech test', level: 2 },
  ],
};

const instructions: PageStructure = {
  path: 'setup/instructions',
  name: 'Setup instructions',
  heading: 'Setup',
  landmarks: ['Setup', 'Socket voice', 'Screen reader', 'Test machine'],
  sections: [
    { name: 'Socket voice', level: 2 },
    { name: 'Screen reader', level: 2 },
    { name: 'NVDA', level: 3 },
    { name: 'JAWS', level: 3 },
    { name: 'Test machine', level: 2 },
    { name: 'Playwright tests', level: 3 },
    { name: 'AI agents', level: 3 },
  ],
};

test.describe('Check', () => {
  test('the title is announced on load and read with Insert+T', announcesTitle(check));
  test('the landmark keys reach each landmark, which says its name', walksLandmarks(check));
  test('the heading keys walk one level 1 heading and the sections below it', walksHeadings(check));
});

test.describe('Instructions', () => {
  test('the title is announced on load and read with Insert+T', announcesTitle(instructions));
  test('the landmark keys reach each landmark, which says its name', walksLandmarks(instructions));
  test(
    'the heading keys walk one level 1 heading and the sections below it',
    walksHeadings(instructions),
  );
});
