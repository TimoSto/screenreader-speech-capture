// The Monitor's title, landmarks and headings (harness/page-structure.ts).
import { test } from '../harness/fixtures.js';
import {
  announcesTitle,
  walksHeadings,
  walksLandmarks,
  type PageStructure,
} from '../harness/page-structure.js';

const monitor: PageStructure = {
  path: './',
  name: 'Monitor',
  heading: 'Monitor',
  landmarks: ['Sessions', 'Speech log'],
  // The log's heading names what it shows: with no sessions on a new bridge, the speech outside.
  sections: [
    { name: 'Sessions', level: 2 },
    { name: 'Records outside sessions', level: 2 },
  ],
};

test('the title is announced on load and read with Insert+T', announcesTitle(monitor));
test('the landmark keys reach each landmark, which says its name', walksLandmarks(monitor));
test('the heading keys walk one level 1 heading and the sections below it', walksHeadings(monitor));
