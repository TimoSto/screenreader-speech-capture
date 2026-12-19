import type { Attachment } from 'svelte/attachments';

type Options = {
  /**
   * Make the items a single tab stop, on the item with the focus, else the selected one
   * (`aria-selected`), else the first. Items may be added, moved or removed at any time.
   * Home and End then go to the first and the last item, as in any composite widget.
   */
  singleTabStop?: boolean;
  /** Down on the last item goes to the first, and up on the first to the last. */
  wrap?: boolean;
  /** Arrow Right works like Arrow Down, and Arrow Left like Arrow Up. */
  leftRight?: boolean;
};

/** Lets the arrow keys move between the elements matching `selector` inside the container. */
export function arrowNavigation(
  selector: string,
  { singleTabStop = false, wrap = false, leftRight = false }: Options = {},
): Attachment<HTMLElement> {
  const steps = new Map([
    ['ArrowDown', 1],
    ['ArrowUp', -1],
  ]);
  if (leftRight) steps.set('ArrowRight', 1).set('ArrowLeft', -1);

  /** Counted from the end when negative. */
  const ends = new Map([
    ['Home', 0],
    ['End', -1],
  ]);

  return (container) => {
    const items = () => [...container.querySelectorAll<HTMLElement>(selector)];

    const setTabStop = () => {
      const all = items();
      const stop =
        all.find((item) => item === document.activeElement) ??
        all.find((item) => item.getAttribute('aria-selected') === 'true') ??
        all[0];
      for (const item of all) item.tabIndex = item === stop ? 0 : -1;
    };

    /** When the focus leaves the items, the tab stop goes back to the selected one. */
    const onFocusOut = (event: FocusEvent) => {
      if (!items().includes(event.relatedTarget as HTMLElement)) setTabStop();
    };

    const onKeydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const step = steps.get(event.key);
      const end = singleTabStop ? ends.get(event.key) : undefined;
      if (step === undefined && end === undefined) return;
      const all = items();
      const index = all.indexOf(event.target as HTMLElement);
      if (index === -1) return;
      // Also at the ends, so the arrows never scroll while an item has the focus.
      event.preventDefault();
      const moved = end ?? index + step!;
      const next = wrap || end !== undefined ? (moved + all.length) % all.length : moved;
      all[next]?.focus();
    };

    let observer: MutationObserver | undefined;
    if (singleTabStop) {
      setTabStop();
      observer = new MutationObserver(setTabStop);
      observer.observe(container, {
        childList: true,
        subtree: true,
        attributeFilter: ['aria-selected'],
      });
      container.addEventListener('focusin', setTabStop);
      container.addEventListener('focusout', onFocusOut);
    }
    container.addEventListener('keydown', onKeydown);

    return () => {
      observer?.disconnect();
      container.removeEventListener('focusin', setTabStop);
      container.removeEventListener('focusout', onFocusOut);
      container.removeEventListener('keydown', onKeydown);
    };
  };
}
