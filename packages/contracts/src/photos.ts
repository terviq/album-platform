import { z } from 'zod';
import { Id, PositiveInt } from './ids.js';
import { SchoolScope } from './scope.js';

// Issued by the server and used as is: an absolute http(s) URL or a root-relative path.
export const AssetUrl = z.string().regex(/^(https?:\/\/|\/)[^\s\\/][^\s\\]*$/);
export type AssetUrl = z.infer<typeof AssetUrl>;

const identity = { ...SchoolScope.shape, photoId: Id };

// Only a READY photo carries size and URLs. imageUrl is the asset the editor places, and
// widthPx and heightPx are its pixels, never those of the thumbnail.
export const Photo = z.discriminatedUnion('state', [
  z.strictObject({ ...identity, state: z.enum(['PROCESSING', 'FAILED']) }),
  z.strictObject({
    ...identity,
    state: z.literal('READY'),
    widthPx: PositiveInt,
    heightPx: PositiveInt,
    imageUrl: AssetUrl,
    thumbnailUrl: AssetUrl,
  }),
]);
export type Photo = z.infer<typeof Photo>;
