<script lang="ts">
  import CommandBlock from '#lib/components/CommandBlock/CommandBlock.svelte';
  import ExternalLink from '#lib/components/ExternalLink/ExternalLink.svelte';
  import { UPDATE_BRIDGE } from '#lib/core/instructions.js';
  import { docsUrl } from '#lib/core/setup.js';

  type Props = {
    version: string | null;
    onCopy: (text: string) => Promise<boolean>;
  };

  let { version, onCopy }: Props = $props();
</script>

<div class="prose">
  <p>
    On the bridge's machine, stop the bridge (close its window), install the newest version, and
    start it again. The settings, the socket voice and the firewall rule stay as they are.
  </p>
  <CommandBlock label="the update command" text={UPDATE_BRIDGE} {onCopy} />
  <p>
    A new version can bring a new Playwright version. If the one under Test machine changed, install
    it again in the test projects and on the agents' machines.
  </p>
  <p>
    <ExternalLink href={docsUrl(version, 'usage/vm-setup.md#updating-the-bridge')}>
      Updating the bridge
    </ExternalLink>
  </p>
</div>
