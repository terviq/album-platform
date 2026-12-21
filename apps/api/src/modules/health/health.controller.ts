import { HealthResponse } from '@album/contracts';
import { Controller, Get } from '@nestjs/common';
import { Public } from '../../infrastructure/auth/fake-auth.guard.js';

@Public()
@Controller('health')
export class HealthController {
  @Get()
  check(): HealthResponse {
    return HealthResponse.parse({ status: 'ok' });
  }
}
