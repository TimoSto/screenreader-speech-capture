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
  it('installs the engine and always makes a voice per language', async () => {
    await render(VoiceInstructions, props());
    await expect.element(page.getByText(/text-to-socket-engine-register/)).toBeVisible();
    await expect
      .element(
        page.getByText(/add-voice sscEnglish "Text To Socket 127\.0\.0\.1:4449 \(English\)"/),
      )
      .toBeVisible();
    await expect.element(page.getByText(/add-voice sscGerman /)).toBeVisible();
  });

  it('marks the German voice with German only', async () => {
    await render(VoiceInstructions, props());
    await expect
      .element(page.getByText(/sscGerman\\Attributes" \/v Language .* \/d 407 /))
      .toBeVisible();
  });

  it('drops the voice register makes, so only these voices are left to select', async () => {
    await render(VoiceInstructions, props());
    await expect.element(page.getByText(/remove-voice textToSocketVoice/)).toBeVisible();
  });

  it('sends the voice to the port the bridge listens on', async () => {
    const given = props(5000);
    await render(VoiceInstructions, given);
    await page.getByRole('button', { name: 'Copy the voice commands' }).click();
    expect(given.onCopy).toHaveBeenCalledWith(expect.stringContaining('127.0.0.1 5000'));
  });

  it('shows the default port while the bridge is unknown', async () => {
    await render(VoiceInstructions, { ...props(), tcp: null, version: null });
    await expect
      .element(
        page.getByText(/add-voice sscEnglish "Text To Socket 127\.0\.0\.1:4449 \(English\)"/),
      )
      .toBeVisible();
  });

  it('has no axe violations', async () => {
    const { container } = await render(VoiceInstructions, props(5000));
    await expectNoAxeViolations(container);
  });
});
