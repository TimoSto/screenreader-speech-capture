<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import favicon from '#lib/assets/favicon.svg';
  import iconFont from '@fontsource/material-symbols-outlined/files/material-symbols-outlined-latin-400-normal.woff2?url';
  import AppHeader from '#lib/components/AppHeader/AppHeader.svelte';
  import BridgeStatus from '#lib/components/BridgeStatus/BridgeStatus.svelte';
  import NavRail from '#lib/components/NavRail/NavRail.svelte';
  import { markIconFontReady, provideAppStores } from '#lib/composition.js';
  import type { NavItem } from '#lib/core/navigation.js';
  import { repoFileUrl } from '#lib/core/setup.js';
  import '#lib/styles/fonts.css';
  import '#lib/styles/tokens.css';
  import '#lib/styles/global.css';
  import type { LayoutProps } from './$types';

  let { data, children }: LayoutProps = $props();

  // One set of stores per app: per request on the server, once in the browser.
  const { theme: themeStore, status: statusStore } = provideAppStores();

  // The status the load read (`+layout.server.ts`), already while rendering, so the header and the
  // pages show it in the server's HTML too.
  untrack(() => statusStore.seed(data.status));

  const navItems: NavItem[] = [
    { href: resolve('/'), label: 'Monitor', icon: 'monitor', exact: true },
    { href: resolve('/settings'), label: 'Settings', icon: 'settings' },
    { href: resolve('/setup'), label: 'Setup', icon: 'build' },
  ];

  onMount(() => {
    themeStore.init();
    statusStore.init();
    void markIconFontReady();
  });
</script>

<svelte:head>
  <link rel="icon" href={favicon} />
  <link rel="preload" as="font" type="font/woff2" href={iconFont} crossorigin="anonymous" />
  <meta name="color-scheme" content="light dark" />
</svelte:head>

<div class="app">
  <AppHeader version={statusStore.status?.bridge.version ?? null}>
    <BridgeStatus
      status={statusStore.status}
      reachable={statusStore.reachable}
      reading={statusStore.reading}
      onRefresh={() => statusStore.refresh()}
    />
  </AppHeader>

  <div class="body">
    <NavRail
      items={navItems}
      currentPath={page.url.pathname}
      statementUrl={repoFileUrl(statusStore.status?.bridge.version ?? null, 'ACCESSIBILITY.md')}
    />
    <main>
      {@render children()}
    </main>
  </div>
</div>

<style>
  /* The window height is fixed, so a page can fill what is left below the header (which grows
     when its chips wrap). */
  .app {
    display: flex;
    flex-direction: column;
    height: 100dvh;
  }

  .body {
    display: flex;
    flex: 1;
    align-items: stretch;
    min-height: 0;
  }

  main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: 0 16px;
    overflow: auto;
  }

  /* The compact layout, for small windows and high zoom: areas stack and the page scrolls, as a
     window's height would leave no room for its content. The same query is in every component that
     changes with it (docs/implementation/decisions.md#small-windows-scroll-the-page). */
  @media (width < 800px), (height < 500px) {
    .app {
      height: auto;
      min-height: 100dvh;
    }

    .body {
      flex: 1 0 auto;
      flex-direction: column;
    }

    main {
      flex: 1 0 auto;
      overflow: visible;
    }
  }
</style>
