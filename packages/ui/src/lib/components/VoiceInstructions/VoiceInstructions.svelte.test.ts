import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import VoiceInstructions from './VoiceInstructions.svelte';

const props = (port = 4449) => ({
  tcp: { host: '127.0.0.1', port },
  version: '0.9.0',
  onCopy: vi.fn(() => Promise.resolve(true)),
});

describe('VoiceInstructions', () => {
  it('installs the default voice', async () => {
    await render(VoiceInstructions, props());
    await expect.element(page.getByText(/text-to-socket-engine-register/)).toBeVisible();
    expect(
      page.getByRole('button', { name: 'Copy the add-voice command' }).elements(),
    ).toHaveLength(0);
  });

  it('adds a voice for another port', async () => {
    const given = props(5000);
    await render(VoiceInstructions, given);
    await page.getByRole('button', { name: 'Copy the add-voice command' }).click();
    expect(given.onCopy).toHaveBeenCalledWith(expect.stringContaining('127.0.0.1 5000'));
  });

  it('shows the default voice while the bridge is unknown', async () => {
    await render(VoiceInstructions, { ...props(), tcp: null, version: null });
    await expect.element(page.getByText(/text-to-socket-engine-register/)).toBeVisible();
    expect(
      page.getByRole('button', { name: 'Copy the add-voice command' }).elements(),
    ).toHaveLength(0);
  });

  it('has no axe violations', async () => {
    const { container } = await render(VoiceInstructions, props(5000));
    await expectNoAxeViolations(container);
  });
});
