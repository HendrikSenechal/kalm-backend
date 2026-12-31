import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { type AuthConfig, type CorsConfig } from './config/configuration';
import { VALIDATION } from './lib/validation';
import { HttpExceptionFilter } from './lib/http-exception.filter';
import { DrizzleQueryErrorFilter } from './drizzle/drizzle-query-error.filter';
import { migrateOnStart } from './drizzle/migrate-on-start';

async function bootstrap() {
  // New migrations first (only with RUN_MIGRATIONS=true, see migrate-on-start)
  await migrateOnStart();

  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  // Anyone could sign tokens with an empty or guessable secret
  if (config.getOrThrow<AuthConfig>('auth').jwt.secret.length < 32) {
    throw new Error('AUTH_JWT_SECRET must be at least 32 characters');
  }

  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe(VALIDATION));
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalFilters(new DrizzleQueryErrorFilter());

  const cors = config.getOrThrow<CorsConfig>('cors');
  app.enableCors({ origin: cors.origins, maxAge: cors.maxAge });
  app.use(helmet());

  // The API's description, for developing only
  if (config.get<string>('env') !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Kalm API')
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('docs', app, document);
  }

  await app.listen(config.getOrThrow<number>('port'));
}

void bootstrap();
