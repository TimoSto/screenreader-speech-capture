// The Settings page's title, landmarks and headings (harness/page-structure.ts).
import { test } from '../harness/fixtures.js';
import {
  announcesTitle,
  walksHeadings,
  walksLandmarks,
  type PageStructure,
} from '../harness/page-structure.js';

const settings: PageStructure = {
  path: 'settings',
  name: 'Settings',
  heading: 'Settings',
  landmarks: ['Speech capture', 'Playwright and MCP', 'Bridge log', 'Appearance'],
  // With no change waiting for a restart, which would add a heading of its own.
  sections: [
    { name: 'Speech capture', level: 2 },
    { name: 'Playwright and MCP', level: 2 },
    { name: 'Bridge log', level: 2 },
    { name: 'Appearance', level: 2 },
  ],
};

test('the title is announced on load and read with Insert+T', announcesTitle(settings));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(settings));
test(
  'the heading keys walk one level 1 heading and the sections below it',
  walksHeadings(settings),
);
