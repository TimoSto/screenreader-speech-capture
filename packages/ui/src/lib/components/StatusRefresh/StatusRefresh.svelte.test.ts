import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import StatusRefresh from './StatusRefresh.svelte';

describe('StatusRefresh', () => {
  it('calls onRefresh once per click', async () => {
    const onRefresh = vi.fn();
    await render(StatusRefresh, { reading: false, onRefresh });
    await page.getByRole('button', { name: 'Refresh status', exact: true }).click();
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('spins the icon only while reading', async () => {
    const screen = await render(StatusRefresh, { reading: false, onRefresh: () => {} });
    const icon = document.querySelector('md-icon');
    expect(icon?.classList.contains('spin')).toBe(false);
    await screen.rerender({ reading: true, onRefresh: () => {} });
    expect(icon?.classList.contains('spin')).toBe(true);
  });
});

describe('StatusRefresh accessibility', () => {
  it('has no axe violations', async () => {
    const { container } = await render(StatusRefresh, { reading: false, onRefresh: () => {} });
    await expectNoAxeViolations(container);
  });
});
