<script lang="ts">
  import { resolve } from '$app/paths';
  import type { ServiceStatusDto } from '@screenreader-speech-capture/shared';
  import CommandBlock from '#lib/components/CommandBlock/CommandBlock.svelte';
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import {
    agentCliCommands,
    clientCommands,
    firewallCommand,
    mcpAddCommand,
    mcpClientConfig,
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
    /** The services as the status has them; `null` until known. */
    playwright: ServiceStatusDto | null;
    mcp: ServiceStatusDto | null;
    version: string | null;
    onCopy: (text: string) => Promise<boolean>;
  };

  let { address, local, loopbackOnly, httpPort, playwright, mcp, version, onCopy }: Props =
    $props();

  const docs = (path: string) => docsUrl(version, path);
</script>

<div class="prose">
  {#if loopbackOnly}
    <p class="warning">
      The bridge only listens on its own machine, so other machines can't connect. Start it without
      <code>--http-host</code>, or with an address they reach.
    </p>
  {/if}

  {#if local}
    <p>
      Windows can block the port without asking. On the bridge's machine, in an
      <strong>administrator</strong> PowerShell (<ExternalLink
        href={docs('usage/vm-setup.md#firewall')}
      >
        firewall
      </ExternalLink>):
    </p>
    <CommandBlock label="the firewall command" text={firewallCommand(httpPort)} {onCopy} />
    <p>
      Replace <code>&lt;test-machine-ip&gt;</code> with the test machine's address, or its subnet.
    </p>
  {:else}
    <p>This machine already reaches the bridge, so the firewall lets it through.</p>
  {/if}

  <p>On the test machine (Node 22 or newer), store the bridge's address and check it:</p>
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
    <ExternalLink href={docs('usage/client.md')}>
      Set up the tests with the test client
    </ExternalLink>
  </p>

  <h3>AI agents</h3>
  <p>
    On the agent's machine, install the CLI globally (the agent skills need it) and store the
    address:
  </p>
  <CommandBlock
    label="the agent CLI commands"
    text={agentCliCommands(address.url, version)}
    {onCopy}
  />
  {#if mcp?.state === 'stopped'}
    <p>
      Playwright MCP is off. <a href={resolve('/settings')}>Turn on Playwright MCP in Settings.</a>
    </p>
  {:else}
    <p>In Claude Code, add the bridge's MCP server:</p>
    <CommandBlock label="the MCP add command" text={mcpAddCommand(address.url)} {onCopy} />
    <p>Or point another MCP client's configuration at the bridge:</p>
    <CommandBlock label="the MCP configuration" text={mcpClientConfig(address.url)} {onCopy} />
  {/if}
  <p>
    Install the agent skills as a Claude Code plugin, then restart the session. The plugin installs
    neither the CLI nor the MCP server.
  </p>
  <CommandBlock label="the skills commands" text={SKILL_COMMANDS} {onCopy} />
  <p>
    <ExternalLink href={docs('usage/agents.md#agent-skills')}>What the skills do</ExternalLink>
  </p>
  <p>
    <ExternalLink href={docs('usage/agents.md')}>How agents use the bridge</ExternalLink>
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
</style>
