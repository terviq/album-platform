import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { FakeAuthGuard } from '../auth/fake-auth.guard.js';
import { ErrorFilter } from './error.filter.js';

// Applies to every route of the application that imports it.
@Module({
  providers: [
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_GUARD, useClass: FakeAuthGuard },
  ],
})
export class HttpModule {}
