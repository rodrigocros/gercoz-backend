import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { getAllowedOrigins } from './common/cors.config';
import { buildValidationExceptionFactory } from './common/validation';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: getAllowedOrigins(), credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: buildValidationExceptionFactory(),
    }),
  );
  await app.listen(Number(process.env.PORT) || 3001);
}
bootstrap();
