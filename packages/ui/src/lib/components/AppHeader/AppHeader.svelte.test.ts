import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import AppHeader from './AppHeader.svelte';

const props = () => ({
  version: '1.2.3',
  children: createRawSnippet(() => ({ render: () => '<span>Bridge ready</span>' })),
});

describe('AppHeader', () => {
  it('shows the title, the bridge version and what it is given', async () => {
    await render(AppHeader, props());
    await expect.element(page.getByText('Screenreader Speech Capture')).toBeInTheDocument();
    await expect.element(page.getByText('Bridge 1.2.3')).toBeInTheDocument();
    await expect.element(page.getByText('Bridge ready')).toBeInTheDocument();
  });

  it('has no subtitle while the version is unknown', async () => {
    const { container } = await render(AppHeader, { ...props(), version: null });
    await expect.element(page.getByText('Screenreader Speech Capture')).toBeInTheDocument();
    expect(container.querySelector('.meta')).toBeNull();
  });

  it('starts with the logo', async () => {
    const { container } = await render(AppHeader, props());
    expect(container.querySelector('header > .logo-slot .logo svg')).not.toBeNull();
  });

  it.each([320, 400, 1280])('keeps the name beside the logo at %i px', async (width) => {
    document.documentElement.style.setProperty('--app-rail-width', '80px');
    await page.viewport(width, 600);
    const { container } = await render(AppHeader, props());
    const box = (selector: string) => container.querySelector(selector)!.getBoundingClientRect();
    expect(box('.title').left).toBeGreaterThanOrEqual(box('.logo-slot').right);
    expect(box('.title').top).toBeLessThan(box('.logo-slot').bottom);
    expect(box('.name').right).toBeLessThanOrEqual(width);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  });

  it('has no axe violations', async () => {
    const { container } = await render(AppHeader, props());
    await expectNoAxeViolations(container);
  });
});
