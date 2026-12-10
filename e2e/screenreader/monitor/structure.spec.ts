// The Monitor's title and landmarks (harness/page-structure.ts).
import { test } from '../harness/fixtures.js';
import { announcesTitle, walksLandmarks, type PageStructure } from '../harness/page-structure.js';

const monitor: PageStructure = {
  path: './',
  name: 'Monitor',
  heading: 'Monitor',
  landmarks: ['Sessions', 'Speech log'],
};

test('the title is announced on load and read with Insert+T', announcesTitle(monitor));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(monitor));
