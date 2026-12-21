import { describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import type { ComponentProps } from 'svelte';
import '#lib/styles/global.css';
import { statusWith } from '../../../test/status.js';
import { expectNoAxeViolations } from '../../../test/axe.js';
import TestMachineInstructions from './TestMachineInstructions.svelte';

const { playwright } = statusWith();

const props = (
  patch: Partial<ComponentProps<typeof TestMachineInstructions>> = {},
): ComponentProps<typeof TestMachineInstructions> => ({
  address: { url: 'http://win-vm:5151', placeholder: false },
  local: false,
  loopbackOnly: false,
  httpPort: 5151,
  playwright,
  version: '0.9.0',
  onCopy: vi.fn(() => Promise.resolve(true)),
  ...patch,
});

const copy = (what: string) => page.getByRole('button', { name: `Copy ${what}` });

describe('TestMachineInstructions', () => {
  it('fills in the address and the Playwright version', async () => {
    const onCopy = vi.fn<(text: string) => Promise<boolean>>(() => Promise.resolve(true));
    await render(TestMachineInstructions, props({ onCopy }));
    await copy('the client commands').click();
    await copy('the test packages command').click();
    await copy('the agent Playwright command').click();
    const copied = onCopy.mock.calls.map(([text]) => text);
    expect(copied[0]).toContain('config set url http://win-vm:5151');
    expect(copied[1]).toContain('@playwright/test@1.65.0');
    expect(copied[2]).toBe('npm i -g playwright@1.65.0');
  });

  it('shows the agent CLI and skills commands, also with the server off', async () => {
    const onCopy = vi.fn<(text: string) => Promise<boolean>>(() => Promise.resolve(true));
    const stopped = { ...playwright, state: 'stopped' as const };
    await render(TestMachineInstructions, props({ onCopy, playwright: stopped }));
    await copy('the agent CLI commands').click();
    await copy('the skills commands').click();
    const copied = onCopy.mock.calls.map(([text]) => text);
    // Not the bridge's version (0.9.0): the client's versions are its own.
    expect(copied[0]).toContain('npm i -g @screenreader-speech-capture/client\n');
    expect(copied[0]).toContain('config set url http://win-vm:5151');
    expect(copied[1]).toContain('claude plugin install screenreader-speech-capture@');
  });

  it('needs no firewall rule from another machine', async () => {
    await render(TestMachineInstructions, props());
    expect(copy('the firewall command').elements()).toHaveLength(0);
    await expect.element(page.getByText(/already reaches the bridge/)).toBeVisible();
    expect(page.getByText(/Replace/).elements()).toHaveLength(0);
  });

  it("opens the firewall on the bridge's machine and says to fill in the address", async () => {
    const given = props({
      local: true,
      httpPort: 6000,
      address: { url: 'http://<vm-ip>:6000', placeholder: true },
    });
    await render(TestMachineInstructions, given);
    await copy('the firewall command').click();
    expect(given.onCopy).toHaveBeenCalledWith(expect.stringContaining('-LocalPort 6000'));
    await expect.element(page.getByText(/Replace <vm-ip>/)).toBeVisible();
    await expect.element(page.getByText(/Replace <test-machine-ip>/)).toBeVisible();
  });

  it('warns when other machines cannot connect', async () => {
    await render(TestMachineInstructions, props({ loopbackOnly: true }));
    await expect.element(page.getByText(/other machines can't connect/)).toBeVisible();
  });

  it('points to the settings for a service that is off', async () => {
    const stopped = { ...playwright, state: 'stopped' as const };
    await render(TestMachineInstructions, props({ playwright: stopped }));
    expect(copy('the test packages command').elements()).toHaveLength(0);
    expect(copy('the agent Playwright command').elements()).toHaveLength(0);
    // Each link names its service: in a list of links, out of context, they are told apart.
    await expect
      .element(page.getByRole('link', { name: 'Turn on the Playwright server in Settings.' }))
      .toBeVisible();
  });

  it('leaves out the version while the status is unknown', async () => {
    await render(TestMachineInstructions, props({ playwright: null }));
    expect(copy('the test packages command').elements()).toHaveLength(0);
    expect(copy('the agent Playwright command').elements()).toHaveLength(0);
  });

  it('has no axe violations', async () => {
    const { container } = await render(
      TestMachineInstructions,
      props({ local: true, loopbackOnly: true }),
    );
    await expectNoAxeViolations(container);
  });
});
