// The Settings page's title and landmarks (harness/page-structure.ts).
import { test } from '../harness/fixtures.js';
import { announcesTitle, walksLandmarks, type PageStructure } from '../harness/page-structure.js';

const settings: PageStructure = {
  path: 'settings',
  name: 'Settings',
  heading: 'Settings',
  landmarks: ['Speech capture', 'Playwright and MCP', 'Bridge log', 'Appearance'],
};

test('the title is announced on load and read with Insert+T', announcesTitle(settings));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(settings));
