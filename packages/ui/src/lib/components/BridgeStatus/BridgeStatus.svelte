<script lang="ts">
  import StatusChips from '#lib/components/StatusChips/StatusChips.svelte';
  import StatusRefresh from '#lib/components/StatusRefresh/StatusRefresh.svelte';
  import { announcement, deriveChips } from '#lib/core/status.js';
  import type { StatusDto } from '@screenreader-speech-capture/shared';

  type Props = {
    /** `null` until the status was read once. */
    status: StatusDto | null;
    /** Whether the last read of the status worked. */
    reachable: boolean;
    /** Whether a read of the status is under way. */
    reading: boolean;
    onRefresh: () => void;
  };

  let { status, reachable, reading, onRefresh }: Props = $props();

  const chips = $derived(deriveChips(status, reachable));
</script>

<StatusChips {chips} announcement={announcement(chips, reachable)} />
<!-- Status is read once, so the button only shows when there is something to recover from. -->
{#if !reachable}
  <StatusRefresh {reading} {onRefresh} />
{/if}
