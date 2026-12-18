import { z } from 'zod';
import { Id } from './ids.js';

const positiveMm = z.number().positive().finite();

// Shape only. Real sizes and bleed come from the print specification and are not fixed here.
// trimMm is the trimmed spread; frame coordinates start at its top-left corner.
export const SpreadFormat = z.strictObject({
  formatId: Id,
  trimMm: z.strictObject({ width: positiveMm, height: positiveMm }),
});
export type SpreadFormat = z.infer<typeof SpreadFormat>;
