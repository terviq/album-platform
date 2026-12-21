import type { ErrorCode } from '@album/contracts';

// Throw this from any module. The global filter turns it into the contract's error envelope.
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly options: Readonly<{ retryable?: boolean; currentVersion?: number }> = {},
  ) {
    super(code);
  }
}
