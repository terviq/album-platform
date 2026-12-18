import { z } from 'zod';

// Opaque and case-sensitive. Never parsed for meaning and never reused.
export const Id = z.string().regex(/^\S+$/);
export type Id = z.infer<typeof Id>;

export const PositiveInt = z.int().min(1);
export type PositiveInt = z.infer<typeof PositiveInt>;

export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
export type Sha256 = z.infer<typeof Sha256>;
