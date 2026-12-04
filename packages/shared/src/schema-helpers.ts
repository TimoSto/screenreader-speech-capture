// Building blocks the schemas share. Not part of the package's exports.
import * as v from 'valibot';

export const integer = (min: number) => v.pipe(v.number(), v.integer(), v.minValue(min));
export const timestamp = v.pipe(v.string(), v.isoTimestamp());
