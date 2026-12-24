import "reflect-metadata";
import { ConsoleLogger, ValidationPipe } from "@nestjs/common";
import type { LogLevel } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { json } from "express";
import { AppModule } from "./app.module.js";
import { requestCorrelationLogger } from "./common/request-logging.middleware.js";
import type { AppEnvironment } from "./config/environment.js";

const levelsByMinimum: Record<AppEnvironment["LOG_LEVEL"], LogLevel[]> = {
  fatal: ["fatal"],
  error: ["fatal", "error"],
  warn: ["fatal", "error", "warn"],
  log: ["fatal", "error", "warn", "log"],
  debug: ["fatal", "error", "warn", "log", "debug"],
  verbose: ["fatal", "error", "warn", "log", "debug", "verbose"],
};

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: new ConsoleLogger({ json: true }),
  });
  const config = app.get(ConfigService);
  app.useLogger(
    new ConsoleLogger({
      json: true,
      logLevels:
        levelsByMinimum[
          config.getOrThrow<AppEnvironment["LOG_LEVEL"]>("LOG_LEVEL")
        ],
    }),
  );
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.disable("x-powered-by");
  app.use(helmet());
  app.use(json({ limit: "32kb", strict: true }));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      disableErrorMessages: config.get("NODE_ENV") === "production",
    }),
  );
  app.use(requestCorrelationLogger);
  app.enableShutdownHooks();
  await app.listen(
    config.getOrThrow<number>("APP_PORT"),
    config.getOrThrow<string>("APP_HOST"),
  );
}

void bootstrap().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "unknown startup failure";
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "fatal",
      event: "startup.failed",
      message,
    }),
  );
  process.exitCode = 1;
});
