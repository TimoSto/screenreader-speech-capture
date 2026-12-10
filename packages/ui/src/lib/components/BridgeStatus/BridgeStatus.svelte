<script lang="ts">
  import { tick } from 'svelte';
  import StatusChips from '#lib/components/StatusChips/StatusChips.svelte';
  import StatusRefresh from '#lib/components/StatusRefresh/StatusRefresh.svelte';
  import { deriveChips, refreshResult } from '#lib/core/status.js';
  import type { StatusDto } from '@screenreader-speech-capture/shared';

  type Props = {
    /** `null` until the status was read once. */
    status: StatusDto | null;
    /** Whether the last read of the status worked. */
    reachable: boolean;
    /** Whether a read of the status is under way. */
    reading: boolean;
    /** Reads the status again; settles when the new one is shown. */
    onRefresh: () => Promise<void>;
  };

  let { status, reachable, reading, onRefresh }: Props = $props();

  const chips = $derived(deriveChips(status, reachable));

  /** Long enough for a screen reader to notice the emptied region before the next text. */
  const ANNOUNCE_DELAY_MS = 100;
  /**
   * How long the result stays in the live region. Spoken by then, it is emptied, so reading the
   * page later doesn't hear it again next to the chips.
   */
  const ANNOUNCEMENT_KEPT_MS = 5000;

  let announcement = $state('');
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  /** `null` again once the component is gone, which a refresh can outlast. */
  let container = $state<HTMLElement | null>(null);

  $effect(() => () => clearTimeout(clearTimer));

  async function refresh() {
    clearTimeout(clearTimer);
    // Emptied first, so a second failure in a row is spoken again.
    announcement = '';
    const focused = container?.ownerDocument.activeElement;
    // Checked now: once the button is gone, the status no longer contains it.
    const hadFocus = focused !== null && focused !== undefined && !!container?.contains(focused);
    await Promise.all([
      onRefresh(),
      new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS)),
    ]);
    announcement = refreshResult(deriveChips(status, reachable), reachable);
    clearTimer = setTimeout(() => (announcement = ''), ANNOUNCEMENT_KEPT_MS);

    // A bridge that answers takes the button away. If it had the focus, the focus would fall to
    // the page's body: it goes to the status instead. Not when the user has moved on.
    await tick();
    if (container === null || !hadFocus || focused.isConnected) return;
    const now = container.ownerDocument.activeElement;
    if (now === null || now === container.ownerDocument.body) container.focus();
  }
</script>

<!-- Takes the focus when the refresh button goes away while it has it (no role: it says its chips). -->
<div class="bridge-status" tabindex="-1" bind:this={container}>
  <StatusChips {chips} {announcement} />
  <!-- Status is read once, so the button only shows when there is something to recover from. -->
  {#if !reachable}
    <StatusRefresh {reading} onRefresh={() => void refresh()} />
  {/if}
</div>

<style>
  .bridge-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 16px;
  }
</style>
