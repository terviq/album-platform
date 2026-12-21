import { randomUUID } from 'node:crypto';
import { ERROR_STATUS, type ErrorCode, ErrorResponse } from '@album/contracts';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ApiError } from './api-error.js';

const FRAMEWORK_CODES: Readonly<Record<number, ErrorCode>> = {
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  503: 'TEMPORARILY_UNAVAILABLE',
};

const internal = (traceId: string) => ({
  status: ERROR_STATUS.INTERNAL,
  body: { code: 'INTERNAL', traceId, retryable: false } satisfies ErrorResponse,
});

// Messages and stacks never reach the body. Only an ApiError can mark a response retryable.
// A framework exception keeps its own HTTP status; one without a code of its own gets a
// fallback code. An ApiError that does not fit the contract is reported as INTERNAL.
export function toFailure(
  error: unknown,
  traceId: string,
): { status: number; body: ErrorResponse } {
  if (error instanceof ApiError) {
    const { retryable = false, currentVersion } = error.options;
    const body = ErrorResponse.safeParse({
      code: error.code,
      traceId,
      retryable,
      ...(currentVersion === undefined ? {} : { currentVersion }),
    });
    return body.success ? { status: ERROR_STATUS[error.code], body: body.data } : internal(traceId);
  }
  if (error instanceof HttpException) {
    const status = error.getStatus();
    if (status < 400 || status > 599) return internal(traceId);
    const code = FRAMEWORK_CODES[status] ?? (status < 500 ? 'INVALID_REQUEST' : 'INTERNAL');
    return { status, body: { code, traceId, retryable: false } };
  }
  return internal(traceId);
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost) {
    const { httpAdapter } = this.adapterHost;
    const response = host.switchToHttp().getResponse();
    const { status, body } = toFailure(error, randomUUID());
    const line = `${body.traceId} ${status} ${body.code}`;
    if (status >= 500)
      this.logger.error(line, error instanceof Error ? error.stack : String(error));
    else this.logger.debug(line);
    // A response that already started cannot carry the envelope. Close it instead.
    if (httpAdapter.isHeadersSent(response)) httpAdapter.end(response);
    else httpAdapter.reply(response, body, status);
  }
}
