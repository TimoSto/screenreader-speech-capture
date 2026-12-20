import { hostname } from 'node:os';
import { expect, it } from 'vitest';
import { machineHostnames } from './hostnames.js';

it("names this machine's hostname", () => {
  expect(machineHostnames()).toEqual([hostname()]);
});
