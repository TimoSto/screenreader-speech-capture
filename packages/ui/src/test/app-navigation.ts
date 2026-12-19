/** Stands in for SvelteKit's `$app/navigation` in component tests. */
const callbacks: (() => void)[] = [];

export const beforeNavigate = (callback: () => void): void => {
  callbacks.push(callback);
};

/** Runs what was registered, as the start of a client navigation does. */
export const startNavigation = (): void => callbacks.forEach((callback) => callback());
