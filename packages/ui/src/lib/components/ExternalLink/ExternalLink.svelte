<script lang="ts">
  import '@material/web/icon/icon.js';

  type Props = {
    /** An absolute URL of another site: a page in the docs (`docsUrl`) or a repository. */
    href: string;
    /** The visible text. */
    text: string;
    /** More of the name, only for a screen reader: "on GitHub". */
    hint?: string;
  };

  let { href, text, hint }: Props = $props();

  const name = $derived(hint === undefined ? text : `${text} ${hint}`);
</script>

<!-- A new tab, so a running check stays. The URL is another site's, so nothing to `resolve`.
     The hidden span holds the whole name, or a screen reader joins the words at its edge:
     docs/implementation/decisions.md#text-only-a-screen-reader-hears-is-whole-in-its-hidden-span -->
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
<a {href} target="_blank" rel="noreferrer">
  <span aria-hidden="true">{text}</span><span class="visually-hidden">
    {name} (opens in new tab)
  </span><md-icon class="icon" aria-hidden="true">open_in_new</md-icon>
</a>

<style>
  a {
    /* Contains the hidden text: outside, it could stretch the page. */
    position: relative;
    color: var(--md-sys-color-primary);
  }

  /* As large as the text, also while the global styles show a placeholder for it. */
  a .icon {
    --md-icon-size: 1em;
    inline-size: 1em;
    block-size: 1em;
    margin-inline-start: 0.2em;
    vertical-align: -0.125em;
  }
</style>
