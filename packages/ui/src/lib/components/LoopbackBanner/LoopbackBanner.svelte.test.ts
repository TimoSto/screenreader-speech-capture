import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import LoopbackBanner from './LoopbackBanner.svelte';

describe('LoopbackBanner', () => {
  it('is a note that says the log is hidden because the page is opened locally', async () => {
    await render(LoopbackBanner, { version: null, log: 'hidden' });
    const note = page.getByRole('note');
    await expect.element(note).toBeVisible();
    const text = note.element().textContent;
    expect(text).toContain('hidden from the screen reader');
    // Said to the people who use the page: no attribute names.
    expect(text).not.toContain('aria-');
    expect(text).toContain('loopback');
    expect(text).toContain('Pause log');
  });

  it.each([
    ['paused', 'The log is paused: a screen reader can read it.'],
    ['ended', 'This session has ended: a screen reader can read its log.'],
  ] as const)(
    'says that a log that is %s can be read, and is still recorded',
    async (log, says) => {
      await render(LoopbackBanner, { version: null, log });
      const text = page.getByRole('note').element().textContent;
      expect(text).toContain(says);
      expect(text).toContain('still recorded');
      expect(text).not.toContain('hidden');
    },
  );

  it('links to the known limitations of the accessibility statement', async () => {
    await render(LoopbackBanner, { version: null, log: 'hidden' });
    await expect
      .element(
        page.getByRole('link', {
          name: 'Accessibility statement: what you can do instead (opens in new tab)',
        }),
      )
      .toHaveAttribute(
        'href',
        'https://github.com/TimoSto/screenreader-speech-capture/blob/main/ACCESSIBILITY.md#known-limitations',
      );
  });

  it('is not a live region, and hides its icon from a screen reader', async () => {
    const { container } = await render(LoopbackBanner, { version: null, log: 'hidden' });
    expect(container.querySelector('[role="status"], [role="alert"], [aria-live]')).toBeNull();
    expect(container.querySelector('md-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('has no axe violations', async () => {
    const { container } = await render(LoopbackBanner, { version: null, log: 'hidden' });
    await expectNoAxeViolations(container);
  });
});
