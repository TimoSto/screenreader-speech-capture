import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import ScreenReaderSteps from './ScreenReaderSteps.svelte';

const props = (port = 4449) => ({ tcp: { host: '127.0.0.1', port }, version: '0.9.0' });

const lists = (language: string, name: string, id: string) =>
  page.getByText(`${language}: NVDA lists it as ${name}, JAWS as ${id}.`);

describe('ScreenReaderSteps', () => {
  it('names the voices that send to where the bridge listens, for NVDA and JAWS', async () => {
    await render(ScreenReaderSteps, props(5000));
    await expect
      .element(lists('English', 'Text To Socket 127.0.0.1:5000 (English)', 'sscEnglish'))
      .toBeVisible();
    await expect
      .element(lists('German', 'Text To Socket 127.0.0.1:5000 (German)', 'sscGerman'))
      .toBeVisible();
  });

  it('picks a voice per language of the JAWS profile', async () => {
    await render(ScreenReaderSteps, props(5000));
    const step =
      'Select the voice of each language the profile lists (sscEnglish for English, sscGerman for German), apply them to all contexts and save the profile.';
    await expect.element(page.getByText(step)).toBeVisible();
  });

  it('names the default voices while the bridge is unknown', async () => {
    await render(ScreenReaderSteps, { tcp: null, version: null });
    await expect
      .element(lists('English', 'Text To Socket 127.0.0.1:4449 (English)', 'sscEnglish'))
      .toBeVisible();
  });

  it('has no axe violations', async () => {
    const { container } = await render(ScreenReaderSteps, props());
    await expectNoAxeViolations(container);
  });
});
