import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/global.css';
import { expectNoAxeViolations } from '../../../test/axe.js';
import Pane from './Pane.svelte';

const children = createRawSnippet(() => ({
  // Like a label for screen readers below a long section: absolutely positioned, far down.
  render: () => `<section class="part">
    <div style="height: 2000px"></div>
    <span style="position: absolute">on GitHub</span>
  </section>`,
}));

describe('Pane', () => {
  it('names the page in a level 1 heading', async () => {
    await render(Pane, { heading: 'Setup', children });
    await expect
      .element(page.getByRole('heading', { level: 1, name: 'Setup' }))
      .toBeInTheDocument();
  });

  it('hides the heading from sight with the global class', async () => {
    await render(Pane, { heading: 'Setup', children });
    const heading = document.querySelector('h1')!.getBoundingClientRect();
    expect([heading.width, heading.height]).toEqual([1, 1]);
  });

  // Not contained, such an element would escape the pane's scroll area and make the page scroll.
  it('scrolls by itself, without the page scrolling', async () => {
    const target = document.body.appendChild(document.createElement('div'));
    target.style.height = '300px';
    await render(Pane, { target, props: { heading: 'Setup', children } });
    const pane = document.querySelector('.pane')!;
    expect(pane.scrollHeight).toBeGreaterThan(window.innerHeight);
    const root = document.documentElement;
    expect(root.scrollHeight).toBe(root.clientHeight);
    target.remove();
  });
});

describe('Pane accessibility', () => {
  it('has no axe violations', async () => {
    const { container } = await render(Pane, { heading: 'Setup', children });
    await expectNoAxeViolations(container);
  });
});
