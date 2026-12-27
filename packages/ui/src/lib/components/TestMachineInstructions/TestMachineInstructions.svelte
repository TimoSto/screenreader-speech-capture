<script lang="ts">
  import { resolve } from '$app/paths';
  import type { ServiceStatusDto } from '@screenreader-speech-capture/shared';
  import CommandBlock from '#lib/components/CommandBlock/CommandBlock.svelte';
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import {
    agentCliCommands,
    agentPlaywrightCommand,
    clientCommands,
    firewallCommand,
    playwrightInstall,
    SKILL_COMMANDS,
    type BridgeAddress,
  } from '#lib/core/instructions.js';
  import { docsUrl } from '#lib/core/setup.js';

  type Props = {
    address: BridgeAddress;
    /** The page is opened on the bridge's machine: nothing shows yet that others reach it. */
    local: boolean;
    /** `http.host` keeps other machines out. */
    loopbackOnly: boolean;
    httpPort: number;
    /** The Playwright server as the status has it; `null` until known. */
    playwright: ServiceStatusDto | null;
    version: string | null;
    onCopy: (text: string) => Promise<boolean>;
  };

  let { address, local, loopbackOnly, httpPort, playwright, version, onCopy }: Props = $props();

  const docs = (path: string) => docsUrl(version, path);
</script>

<div class="prose">
  {#if loopbackOnly}
    <p class="warning">
      The bridge only listens on its own machine, so other machines can't connect. Set
      <code>http.host</code> (<code>--http-host</code>) to an address they reach and restart it. If
      it is set already, the bridge's log says why it isn't used.
    </p>
  {/if}

  {#if local}
    <p>
      Windows can block the port without asking. On the bridge's machine, in an
      <strong>administrator</strong> PowerShell (<ExternalLink
        href={docs('usage/vm-setup.md#firewall')}
        text="firewall"
      />):
    </p>
    <CommandBlock label="the firewall command" text={firewallCommand(httpPort)} {onCopy} />
    <p>
      Replace <code>&lt;test-machine-ip&gt;</code> with the test machine's address, or its subnet.
    </p>
  {:else}
    <p>This machine already reaches the bridge, so the firewall lets it through.</p>
  {/if}

  <p>On the test machine (Node 24.13.1 or newer), store the bridge's address and check it:</p>
  <CommandBlock label="the client commands" text={clientCommands(address.url)} {onCopy} />
  {#if address.placeholder}
    <p>
      Replace <code>&lt;vm-ip&gt;</code> with the VM's address: one from the
      <code>HTTP API</code> row of the bridge's start output, or from <code>ipconfig</code> on the VM.
    </p>
  {/if}

  <h3>Playwright tests</h3>
  {#if playwright?.state === 'stopped'}
    <p>
      The Playwright server is off.
      <a href={resolve('/settings')}>Turn on the Playwright server in Settings.</a>
    </p>
  {:else if playwright !== null}
    <p>In the test project, with the bridge's Playwright version:</p>
    <CommandBlock
      label="the test packages command"
      text={playwrightInstall(playwright.version)}
      {onCopy}
    />
  {/if}
  <p>
    <ExternalLink href={docs('usage/client.md')} text="Set up the tests with the test client" />
  </p>

  <h3>AI agents</h3>
  <p>
    On the agent's machine, install the CLI globally (the agent skills need it) and store the
    address:
  </p>
  <CommandBlock label="the agent CLI commands" text={agentCliCommands(address.url)} {onCopy} />
  {#if playwright !== null && playwright.state !== 'stopped'}
    <p>Install Playwright there too, in the bridge's version, to drive the browser on the VM:</p>
    <CommandBlock
      label="the agent Playwright command"
      text={agentPlaywrightCommand(playwright.version)}
      {onCopy}
    />
  {/if}
  <p>
    Install the agent skills as a Claude Code plugin, then restart the session. The plugin installs
    neither the CLI nor Playwright.
  </p>
  <CommandBlock label="the skills commands" text={SKILL_COMMANDS} {onCopy} />
  <p>
    <ExternalLink href={docs('usage/agents.md#agent-skills')} text="What the skills do" />
  </p>
  <p>
    <ExternalLink href={docs('usage/agents.md')} text="How agents use the bridge" />
  </p>
</div>

<style>
  .warning {
    padding: 12px 16px;
    border-radius: var(--md-sys-shape-corner-medium);
    background: var(--app-warning-container);
    color: var(--app-on-warning-container);
  }

  code {
    font-family: var(--app-font-mono);
    font-size: 0.95em;
  }

  /* The links to the settings; the doc links style themselves. */
  p a {
    color: var(--md-sys-color-primary);
  }

  /* Windows contrast themes drop the background: the edge shows the block. */
  @media (forced-colors: active) {
    .warning {
      border: 1px solid CanvasText;
    }
  }
</style>
