import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AppModule } from "./app.module";
import {
  AllExceptionsFilter,
  LoggingMiddleware,
  CacheInterceptor,
} from "@investment-ai/shared";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS with specific origin (fix for credentials mode)
  app.enableCors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  });

  // Global exception filter for standardized error handling
  app.useGlobalFilters(new AllExceptionsFilter());

  // Logging middleware for request tracking
  const loggingMiddleware = new LoggingMiddleware();
  app.use(
    (req: any, res: any, next: any) => loggingMiddleware.use(req, res, next)
  );

  // Global interceptors
  const reflector = new Reflector();
  app.useGlobalInterceptors(new CacheInterceptor(reflector));

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.setGlobalPrefix("api");

  const port = process.env.PORT || 3002;
  await app.listen(port);

  console.log(`🚀 Market Data Service running on port ${port}`);
}

bootstrap();
