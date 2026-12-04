/**
 * A time in milliseconds from a caller (docs/usage/client-api.md#times): 0 or more, `Infinity` for no
 * limit. Anything else throws a `RangeError`: `NaN` compares false with every deadline, so a wait
 * would end at once or never.
 */
export function duration(name: string, ms: number): number {
  if (typeof ms !== 'number' || Number.isNaN(ms) || ms < 0) {
    throw new RangeError(`${name} must be a number of milliseconds >= 0, got ${String(ms)}`);
  }
  return ms;
}

/** A {@link duration} the bridge has a maximum for, so `Infinity` is refused too. */
export function finiteDuration(name: string, ms: number): number {
  if (duration(name, ms) === Infinity) {
    throw new RangeError(`${name} can't be Infinity: the bridge limits this time`);
  }
  return ms;
}
