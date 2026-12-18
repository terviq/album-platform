import { HealthResponse } from '@album/contracts';
import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  @Get()
  check(): HealthResponse {
    return HealthResponse.parse({ status: 'ok' });
  }
}
