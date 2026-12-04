import { describe, expect, it, vi } from 'vitest';
import { page as view } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { expectNoAxeViolations } from '../../../test/axe.js';
import { statusWith } from '../../../test/status.js';
import BridgeStatus from './BridgeStatus.svelte';

const props = (reachable = false) => ({
  status: reachable ? statusWith() : null,
  reachable,
  reading: false,
  onRefresh: vi.fn(),
});

const refresh = () => view.getByRole('button', { name: 'Refresh status', exact: true });

describe('BridgeStatus', () => {
  it('shows the bridge as unreachable, with a refresh button', async () => {
    await render(BridgeStatus, props());
    await expect.element(view.getByRole('list', { name: 'Bridge status' })).toBeInTheDocument();
    await expect.element(refresh()).toBeInTheDocument();
  });

  it('has no refresh button while the bridge answers', async () => {
    await render(BridgeStatus, props(true));
    await expect.element(view.getByRole('list', { name: 'Bridge status' })).toBeInTheDocument();
    expect(refresh().elements()).toHaveLength(0);
  });

  it('refreshes from the button', async () => {
    const given = props();
    await render(BridgeStatus, given);
    await refresh().click();
    expect(given.onRefresh).toHaveBeenCalledOnce();
  });

  it('has no axe violations', async () => {
    const { container } = await render(BridgeStatus, props());
    await expectNoAxeViolations(container);
  });
});
