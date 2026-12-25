<script lang="ts">
  import { isCurrent, type NavItem } from '#lib/core/navigation.js';

  type Props = {
    /** Names the navigation landmark. */
    label: string;
    items: Pick<NavItem, 'href' | 'label' | 'exact'>[];
    currentPath: string;
  };

  let { label, items, currentPath }: Props = $props();
</script>

<!-- Pages that look like tabs: links, so each has its own address and "back" works. -->
<nav aria-label={label}>
  <ul>
    {#each items as item (item.href)}
      <li>
        <!-- No reset, as in the navigation rail: SvelteKit would move the focus to the body, and
             the next Tab would start from the top. Its announcer still says the new title. -->
        <!-- The caller passes hrefs it built with resolve(). -->
        <!-- eslint-disable svelte/no-navigation-without-resolve -->
        <a
          href={item.href}
          aria-current={isCurrent(item, currentPath) ? 'page' : undefined}
          data-sveltekit-reset="false"
        >
          <!-- eslint-enable svelte/no-navigation-without-resolve -->
          {item.label}
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  nav {
    border-bottom: 1px solid var(--md-sys-color-outline-variant);
    border-width: 0 0 max(1px, var(--app-border-width));
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  a {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding: 0 16px;
    /* Always there, so the label doesn't move when the tab becomes the current one. */
    border-bottom: 3px solid transparent;
    color: var(--md-sys-color-on-surface-variant);
    font-size: var(--md-sys-typescale-body-medium-size);
    font-weight: 500;
    line-height: var(--md-sys-typescale-body-medium-line-height);
    text-decoration: none;
  }

  a:hover {
    background: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent);
  }

  a[aria-current='page'] {
    border-bottom-color: var(--md-sys-color-primary);
    color: var(--md-sys-color-on-surface);
  }

  /* Windows contrast themes give a transparent border a visible color, so every tab would look
     current. The current one is filled: an underline would only differ from the bar's line by hue. */
  @media (forced-colors: active) {
    /* No Canvas border instead: it would cover the corner of the neighbour's focus ring. */
    a:not([aria-current='page']) {
      padding-bottom: 3px;
      border-bottom-width: 0;
    }

    a[aria-current='page'] {
      /* Or the browser paints a Canvas box behind the label. */
      forced-color-adjust: none;
      border-bottom-color: Highlight;
      background: Highlight;
      color: HighlightText;
      /* The focus ring: not forced here either. */
      outline-color: Highlight;
    }
  }
</style>
