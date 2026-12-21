import 'reflect-metadata';
import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

export async function createApi(module: Type<unknown> = AppModule) {
  const app = await NestFactory.create(module, { abortOnError: false });
  app.setGlobalPrefix('api');
  return app;
}
