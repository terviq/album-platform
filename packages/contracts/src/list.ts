import { z } from 'zod';

export const LIST_LIMIT_MAX = 100;

// Query strings arrive as text. limit accepts plain decimal digits only.
export const ListQuery = z.strictObject({
  cursor: z.string().min(1).optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number)
    .pipe(z.int().max(LIST_LIMIT_MAX))
    .optional(),
});
export type ListQuery = z.infer<typeof ListQuery>;

// nextCursor is opaque and null on the last page.
export function listOf<Item extends z.ZodType>(item: Item) {
  return z.strictObject({ items: z.array(item), nextCursor: z.string().min(1).nullable() });
}
