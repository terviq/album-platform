import { Module } from '@nestjs/common';
import { HttpModule } from './infrastructure/http/http.module.js';
import { HealthController } from './modules/health/health.controller.js';

@Module({ imports: [HttpModule], controllers: [HealthController] })
export class AppModule {}
