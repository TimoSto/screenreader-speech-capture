<script lang="ts">
  import '@material/web/icon/icon.js';
  import '@material/web/ripple/ripple.js';
  import { arrowNavigation } from '#lib/components/arrow-navigation.js';
  import { isCurrent, type NavItem } from '#lib/core/navigation.js';

  type Props = {
    items: NavItem[];
    currentPath: string;
    /** The accessibility statement, on another site. */
    statementUrl?: string;
  };

  let { items, currentPath, statementUrl }: Props = $props();

  const id = $props.id();
  const statementId = `${id}-statement`;

  /** Long enough for a screen reader to notice the emptied region before the next text. */
  const ANNOUNCE_DELAY_MS = 100;

  let announcement = $state('');
  let timer: ReturnType<typeof setTimeout> | undefined;

  // An announcement belongs to the page it was made on: clear it when the page changes.
  $effect(() => {
    void currentPath;
    return () => {
      clearTimeout(timer);
      announcement = '';
    };
  });

  /**
   * The link to the page already shown: navigating would change nothing, say nothing and send the
   * focus back to the start of the page. Stay, and say that this is the current page.
   */
  function onclick(event: MouseEvent & { currentTarget: HTMLAnchorElement }, label: string) {
    // With a modifier the browser opens the link somewhere else.
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    // Compare the whole URL: on `/ui/?session=7`, a link to `/ui/` still leads somewhere else.
    const link = event.currentTarget;
    if (link.href !== link.ownerDocument.URL) return;
    event.preventDefault();
    clearTimeout(timer);
    announcement = '';
    // Emptied first, so the same words are spoken again.
    timer = setTimeout(() => (announcement = `${label}, current page`), ANNOUNCE_DELAY_MS);
  }

  /** Links only react to Enter by themselves; a navigation rail's items also take Space. */
  function onkeydown(event: KeyboardEvent & { currentTarget: HTMLAnchorElement }) {
    if (event.key !== ' ') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault(); // no scrolling
    if (!event.repeat) event.currentTarget.click();
  }
</script>

<nav aria-label="Pages">
  <ul {@attach arrowNavigation('a', { leftRight: true })}>
    {#each items as item, index (item.href)}
      {@const current = isCurrent(item, currentPath)}
      {@const linkId = `${id}-link-${index}`}
      {@const labelId = `${linkId}-label`}
      <li>
        <!-- Named by the label alone: from the content, Chromium also reads the icon's
             ligature text ("settings Settings"), despite its aria-hidden. -->
        <!-- No reset: SvelteKit would move the focus to the body after changing pages. Its
             announcer still says the new page's title. -->
        <!-- The layout passes hrefs it built with resolve(). -->
        <!-- eslint-disable svelte/no-navigation-without-resolve -->
        <a
          id={linkId}
          href={item.href}
          aria-labelledby={labelId}
          aria-current={current ? 'page' : undefined}
          data-sveltekit-reset="false"
          onclick={(event) => onclick(event, item.label)}
          {onkeydown}
        >
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
          <span class="indicator" class:current>
            <!-- Hover and press on the whole link show in the indicator. -->
            <md-ripple for={linkId} aria-hidden="true"></md-ripple>
            <md-icon aria-hidden="true">{item.icon}</md-icon>
          </span>
          <span id={labelId} class="label">{item.label}</span>
        </a>
      </li>
    {/each}
  </ul>
  {#if statementUrl !== undefined}
    <!-- Not a page: below the list, and not part of its arrow keys. In the same place on every
         page. Named by `aria-label`, which starts with the visible word. -->
    <!-- A new tab, so a running check stays. Another site's URL, so nothing to `resolve`. -->
    <!-- eslint-disable svelte/no-navigation-without-resolve -->
    <a
      id={statementId}
      class="statement"
      href={statementUrl}
      target="_blank"
      rel="noreferrer"
      aria-label="Accessibility statement (opens in new tab)"
    >
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
      <span class="indicator">
        <md-ripple for={statementId} aria-hidden="true"></md-ripple>
        <md-icon aria-hidden="true">accessibility_new</md-icon>
      </span>
      <span class="label">Accessibility</span>
    </a>
  {/if}
</nav>
<!-- Outside the navigation, so reading through it doesn't run into this. -->
<span class="visually-hidden" role="status">{announcement}</span>

<style>
  nav {
    display: flex;
    flex: none;
    flex-direction: column;
    width: var(--app-rail-width);
    /* With the links' own 4px, the first icon sits one gutter below the top. */
    padding: calc(var(--app-gutter) - 4px) 0;
    /* Large text in a low window. */
    overflow-y: auto;
    background: var(--md-sys-color-surface);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  a {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-height: 48px;
    /* Room for the focus ring around the icon and the label. */
    padding: 4px 0;
    color: var(--md-sys-color-on-surface-variant);
    text-decoration: none;
  }

  /* At the bottom of the rail. */
  .statement {
    margin-top: auto;
  }

  /* Inside the link: the rail is at the window's edge and clips what sticks out. */
  a:focus-visible {
    outline-offset: calc(-1 * var(--md-sys-state-focus-indicator-thickness));
  }

  .indicator {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 56px;
    height: 32px;
    border: var(--app-border-width) solid transparent;
    box-sizing: border-box;
    border-radius: var(--md-sys-shape-corner-large);
    --md-ripple-hover-color: currentColor;
    --md-ripple-pressed-color: currentColor;
  }

  .indicator.current {
    border-color: var(--md-sys-color-outline);
    background: var(--md-sys-color-secondary-container);
    color: var(--md-sys-color-on-secondary-container);
  }

  a[aria-current='page'] {
    color: var(--md-sys-color-on-surface);
  }

  /* The whole label stays visible at large text sizes: it wraps and the item grows. */
  .label {
    max-width: 100%;
    text-align: center;
    hyphens: auto;
    overflow-wrap: anywhere;
    font-family: var(--md-sys-typescale-label-medium-font);
    font-size: var(--md-sys-typescale-label-medium-size);
    line-height: var(--md-sys-typescale-label-medium-line-height);
    font-weight: var(--md-ref-typeface-weight-medium);
  }

  /* Windows contrast themes drop the background and give a transparent border a visible color. */
  @media (forced-colors: active) {
    .indicator {
      border-color: Canvas;
    }

    .indicator.current {
      /* Or the browser paints a Canvas box behind the icon's text: a solid square. */
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
    }
  }

  /* The compact layout (`+layout.svelte`): a bar above the page instead of a rail beside it. */
  @media (width < 800px), (height < 500px) {
    nav,
    ul {
      flex-flow: row wrap;
    }

    nav {
      width: auto;
      padding: 4px 8px 0;
      overflow-y: visible;
    }

    a {
      min-width: 64px;
    }

    .statement {
      margin-top: 0;
      margin-left: auto;
    }
  }
</style>
