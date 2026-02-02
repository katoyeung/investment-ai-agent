import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { Reflector } from "@nestjs/core";
import { AppModule } from "./app.module";
import {
  AllExceptionsFilter,
  LoggingMiddleware,
  CacheInterceptor,
} from "@investment-ai/shared";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS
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

  // Validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    })
  );

  // API prefix
  app.setGlobalPrefix("api");

  // Swagger documentation
  const config = new DocumentBuilder()
    .setTitle("Investment AI - Portfolio Service")
    .setDescription("Portfolio management service for Investment AI Agent")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup("api/docs", app, document);

  const port = process.env.PORT || 3007;
  await app.listen(port);

  console.log(`🚀 Portfolio Service running on port ${port}`);
  console.log(`📚 Swagger docs: http://localhost:${port}/api/docs`);
}

bootstrap();
