import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import ScreenReaderSteps from './ScreenReaderSteps.svelte';

const props = (port = 4449) => ({ tcp: { host: '127.0.0.1', port }, version: '0.9.0' });

const select = (name: string) => page.getByText(`Under Voice, select ${name}.`);

describe('ScreenReaderSteps', () => {
  it('names the voice that sends to where the bridge listens', async () => {
    await render(ScreenReaderSteps, props(5000));
    await expect.element(select('Text To Socket 127.0.0.1:5000')).toBeVisible();
  });

  it('names the voice by its id for JAWS, in every language', async () => {
    await render(ScreenReaderSteps, props(5000));
    const step =
      'Select sscVoice as the Voice in every language the profile lists, apply it to all contexts and save the profile.';
    await expect.element(page.getByText(step)).toBeVisible();
  });

  it('names the default voice while the bridge is unknown', async () => {
    await render(ScreenReaderSteps, { tcp: null, version: null });
    await expect.element(select('Text To Socket 127.0.0.1:4449')).toBeVisible();
  });

  it('has no axe violations', async () => {
    const { container } = await render(ScreenReaderSteps, props());
    await expectNoAxeViolations(container);
  });
});
