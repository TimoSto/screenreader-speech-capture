<script lang="ts">
  import '@material/web/button/filled-button.js';
  import '@material/web/icon/icon.js';
  import '@material/web/progress/linear-progress.js';
  import { onMount, tick, untrack } from 'svelte';
  import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
  import {
    BUFFER_SIZE,
    LOG_LEVEL,
    MCP_ENABLED,
    PLAYWRIGHT_ENABLED,
    PLAYWRIGHT_VERSION,
    TCP_PORT,
    TEXT_ENCODING,
    waitingForRestart,
  } from '#lib/core/settings.js';
  import type { Theme } from '#lib/core/theme.js';
  import { appStores } from '#lib/app-context.js';
  import Pane from '#lib/components/Pane/Pane.svelte';
  import RestartSummary from '#lib/components/RestartSummary/RestartSummary.svelte';
  import SettingsForm from '#lib/components/SettingsForm/SettingsForm.svelte';
  import ThemeSetting from '#lib/components/ThemeSetting/ThemeSetting.svelte';
  import type { PageProps } from './$types';

  let { data }: PageProps = $props();

  const { config: configStore, status: statusStore, theme: themeStore } = appStores();

  // The config the load read (`+page.server.ts`), already while rendering, so the server's HTML has
  // the settings.
  untrack(() => configStore.seed(data.config));

  const settingContext = $derived({
    runningPlaywright: statusStore.status?.playwright.version ?? null,
    playwrightOff: configStore.saved?.playwright.enabled === false,
  });

  const waiting = $derived(
    configStore.active === null || configStore.saved === null
      ? []
      : waitingForRestart(
          configStore.active,
          configStore.saved,
          configStore.overrides,
          settingContext,
        ),
  );

  async function checkAgain(): Promise<void> {
    await Promise.all([configStore.refresh(), statusStore.refresh()]);
  }

  let retryButton = $state<HTMLElement>();
  let firstHeading = $state<HTMLElement>();

  async function retry(): Promise<void> {
    await configStore.refresh();
    await tick();
    // The progress bar replaced the button. It only comes back if the read failed; then it gets the
    // focus again. Otherwise the settings did, and the first section's heading takes the focus, so
    // a screen reader says that they are there instead of nothing.
    (retryButton ?? firstHeading)?.focus();
  }

  onMount(() => {
    // Only if the load failed: try from the browser, which then says that the bridge is gone.
    if (data.config === null) void configStore.refresh();
  });
</script>

<svelte:head>
  <title>Settings · Speech Capture</title>
</svelte:head>

<Pane heading="Settings">
  <p class="note intro">
    Bridge settings apply when the bridge is restarted. Appearance applies at once and is kept in
    this browser.
  </p>

  {#if configStore.active !== null && configStore.saved !== null}
    <RestartSummary changes={waiting} reachable={configStore.reachable} onRefresh={checkAgain} />

    <section class="part" aria-labelledby="capture-heading">
      <!-- Takes the focus after a successful Try again (`retry`). -->
      <h2 id="capture-heading" tabindex="-1" bind:this={firstHeading}>Speech capture</h2>
      <SettingsForm
        name="speech capture"
        settings={[TCP_PORT, TEXT_ENCODING, BUFFER_SIZE]}
        active={configStore.active}
        saved={configStore.saved}
        overrides={configStore.overrides}
        {settingContext}
        onSave={(patch: ConfigPatchDto) => configStore.save(patch)}
      />
    </section>

    <section class="part" aria-labelledby="playwright-heading">
      <h2 id="playwright-heading">Playwright and MCP</h2>
      <SettingsForm
        name="Playwright and MCP"
        settings={[[PLAYWRIGHT_ENABLED, PLAYWRIGHT_VERSION], MCP_ENABLED]}
        active={configStore.active}
        saved={configStore.saved}
        overrides={configStore.overrides}
        {settingContext}
        onSave={(patch: ConfigPatchDto) => configStore.save(patch)}
      />
    </section>

    <section class="part" aria-labelledby="log-heading">
      <h2 id="log-heading">Bridge log</h2>
      <SettingsForm
        name="bridge log"
        settings={[LOG_LEVEL]}
        active={configStore.active}
        saved={configStore.saved}
        overrides={configStore.overrides}
        {settingContext}
        onSave={(patch: ConfigPatchDto) => configStore.save(patch)}
      />
    </section>
  {:else if configStore.reading || configStore.reachable}
    <div class="reading">
      <!-- Hidden from screen readers: the bar's name says the same. -->
      <p class="note" aria-hidden="true">Reading the bridge settings…</p>
      <md-linear-progress indeterminate aria-label="Reading the bridge settings"
      ></md-linear-progress>
    </div>
  {:else}
    <div class="unreachable">
      <md-icon aria-hidden="true">cloud_off</md-icon>
      <p class="note" role="alert">The bridge is not reachable, so its settings can't be read.</p>
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <md-filled-button type="button" bind:this={retryButton} onclick={() => void retry()}>
        Try again
      </md-filled-button>
    </div>
  {/if}

  <section class="part" aria-labelledby="appearance-heading">
    <h2 id="appearance-heading">Appearance</h2>
    <ThemeSetting value={themeStore.current} onChange={(theme: Theme) => themeStore.set(theme)} />
  </section>
</Pane>

<style>
  .note {
    margin: 0 0 12px;
  }

  /* As wide as the sections, the label centred above the bar. */
  .reading {
    max-width: 720px;
    margin-bottom: 12px;
    padding-top: 24px;
    padding-bottom: 12px;
    text-align: center;
  }

  md-linear-progress {
    display: block;
  }

  .unreachable {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 720px;
    padding: 16px 0;
    text-align: center;
  }

  .unreachable md-icon {
    --md-icon-size: 48px;
    margin-bottom: 8px;
    color: var(--md-sys-color-on-surface-variant);
  }
</style>
