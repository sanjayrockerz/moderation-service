import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

const validRequestId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CorrelatedRequest = Request & { correlationId?: string };

export function requestCorrelationLogger(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const startedAt = performance.now();
  const candidate = request.header("x-request-id");
  const requestId =
    candidate && validRequestId.test(candidate) ? candidate : randomUUID();
  (request as CorrelatedRequest).correlationId = requestId;
  response.setHeader("x-request-id", requestId);
  response.once("finish", () => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "info",
        event: "http.response",
        requestId,
        method: request.method,
        statusCode: response.statusCode,
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      }),
    );
  });
  next();
}
