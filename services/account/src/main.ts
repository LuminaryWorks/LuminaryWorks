import "reflect-metadata";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import type { AccountConfig } from "./config/account.config";

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false }),
    { logger: ["error", "warn", "log"] },
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: false,
      transform: false,
      forbidUnknownValues: false,
    }),
  );

  const swagger = new DocumentBuilder()
    .setTitle("LuminaryWorks Account API")
    .setDescription("Cross-product account data. Product BFFs call this service; browsers do not.")
    .setVersion("0.1.0")
    .build();
  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, swagger));

  const settings = app.get(ConfigService).getOrThrow<AccountConfig>("account");
  if (settings.serviceKey.length < 16) {
    throw new Error("ACCOUNT_SERVICE_KEY must be at least 16 characters");
  }

  await app.listen(settings.port, "0.0.0.0");
  console.log(`Account service listening on :${settings.port} (OpenAPI /docs)`);
}

bootstrap();
