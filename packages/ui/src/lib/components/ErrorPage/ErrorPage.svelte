<script lang="ts">
  import '@material/web/button/filled-button.js';
  import '@material/web/icon/icon.js';

  interface Props {
    /** The HTTP status of the error: 404 for an address no page has. */
    status: number;
    /** The error's message; a 404 has its own text instead. */
    message?: string | undefined;
    /** Where the button leads: the Monitor page. */
    homeHref: string;
  }

  let { status, message, homeHref }: Props = $props();

  const notFound = $derived(status === 404);
</script>

<div class="error-page">
  <!-- Decoration only: the heading says it all. The favicon's sound wave, run flat. -->
  <svg
    class="illustration"
    viewBox="0 0 160 120"
    aria-hidden="true"
    focusable="false"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      class="bubble"
      d="M24 12h112a16 16 0 0 1 16 16v48a16 16 0 0 1-16 16H64l-22 18v-18H24A16 16 0 0 1 8 76V28a16 16 0 0 1 16-16Z"
    />
    <g class="bars">
      <path d="M32 46v12M42 38v28M52 30v44M62 40v24M72 48v8" />
    </g>
    <path class="flat" d="M84 52h44" />
    {#if notFound}
      <text class="mark" x="136" y="40">?</text>
    {:else}
      <text class="mark" x="136" y="40">!</text>
    {/if}
  </svg>

  <h1>{notFound ? 'Page not found' : 'Something went wrong'}</h1>
  {#if notFound}
    <p class="note">There is no page at this address.</p>
  {:else}
    <p class="note">{message || 'The page could not be shown.'}</p>
    <p class="note status">Error {status}</p>
  {/if}

  <md-filled-button href={homeHref}>
    <md-icon slot="icon" aria-hidden="true">monitor</md-icon>
    Back to Monitor
  </md-filled-button>
</div>

<style>
  .error-page {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 480px;
    margin: 0 auto;
    padding: 64px 0 32px;
    text-align: center;
  }

  .illustration {
    width: min(160px, 50vw);
    height: auto;
    margin-bottom: 16px;
  }

  .bubble {
    fill: var(--md-sys-color-secondary-container);
  }

  .bars path,
  .flat {
    fill: none;
    stroke-width: 6;
    stroke-linecap: round;
  }

  .bars path {
    stroke: var(--md-sys-color-primary);
  }

  .flat {
    stroke: var(--md-sys-color-outline);
    stroke-dasharray: 0 12;
  }

  .mark {
    fill: var(--md-sys-color-primary);
    font-family: var(--md-sys-typescale-headline-medium-font);
    font-size: var(--md-sys-typescale-headline-medium-size);
    font-weight: 700;
    text-anchor: middle;
  }

  h1 {
    margin: 0;
    color: var(--md-sys-color-on-surface);
    font-family: var(--md-sys-typescale-headline-medium-font);
    font-size: var(--md-sys-typescale-headline-medium-size);
    font-weight: var(--md-sys-typescale-headline-medium-weight);
    line-height: var(--md-sys-typescale-headline-medium-line-height);
  }

  .status {
    font-family: var(--app-font-mono);
  }

  md-filled-button {
    margin-top: 24px;
  }
</style>
