import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import UpdateInstructions from './UpdateInstructions.svelte';

const props = () => ({
  version: '0.9.0',
  onCopy: vi.fn(() => Promise.resolve(true)),
});

describe('UpdateInstructions', () => {
  it('copies the command that installs the newest bridge', async () => {
    const given = props();
    await render(UpdateInstructions, given);
    await page.getByRole('button', { name: 'Copy the update command' }).click();
    expect(given.onCopy).toHaveBeenCalledWith(
      'npm i -g @screenreader-speech-capture/bridge@latest',
    );
  });

  it('has no axe violations', async () => {
    const { container } = await render(UpdateInstructions, props());
    await expectNoAxeViolations(container);
  });
});
