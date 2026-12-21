import { z } from 'zod';
import { Id, PositiveInt } from './ids.js';

// HTTP status per code. Codes that S1 does not raise join with their features.
// INVALID_REQUEST and INTERNAL are not in CD-01. They are the fallback for client and server
// failures that have no code of their own; the HTTP status of such a response may differ.
export const ERROR_STATUS = {
  INVALID_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  CONSENT_REQUIRED: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  IDEMPOTENCY_CONFLICT: 409,
  PHOTO_NOT_READY: 409,
  INVALID_DOCUMENT: 422,
  INTERNAL: 500,
  TEMPORARILY_UNAVAILABLE: 503,
} as const;

export const ErrorCode = z.enum(
  Object.keys(ERROR_STATUS) as [keyof typeof ERROR_STATUS, ...(keyof typeof ERROR_STATUS)[]],
);
export type ErrorCode = z.infer<typeof ErrorCode>;

const base = { traceId: Id, retryable: z.boolean() };

// Every non-2xx body. The server issues traceId. Retry only when retryable is true.
export const ErrorResponse = z.discriminatedUnion('code', [
  z.strictObject({ code: ErrorCode.exclude(['VERSION_CONFLICT']), ...base }),
  // currentVersion is present only when the caller may read the target.
  z.strictObject({
    code: z.literal('VERSION_CONFLICT'),
    ...base,
    currentVersion: PositiveInt.optional(),
  }),
]);
export type ErrorResponse = z.infer<typeof ErrorResponse>;
