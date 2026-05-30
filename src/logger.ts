import type { IncomingMessage, ServerResponse } from "node:http";
import pino from "pino";
import { pinoHttp } from "pino-http";

export function summarizeText(text: unknown, maxLength = 120): string {
  if (typeof text !== "string") {
    return "";
  }

  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength)}...`;
}

function getRequestIp(request: IncomingMessage): string {
  const enhancedRequest = request as IncomingMessage & { ip?: string };
  return enhancedRequest.ip ?? request.socket?.remoteAddress ?? "";
}

export const logger = pino({
  level: process.env["LOG_LEVEL"] || "info"
});

export function createHttpLogger() {
  return pinoHttp({
    logger,
    autoLogging: false,
    serializers: {
      req(request: IncomingMessage) {
        return {
          method: request.method,
          path: request.url,
          ip: getRequestIp(request)
        };
      },
      res(response: ServerResponse) {
        return {
          statusCode: response.statusCode
        };
      }
    }
  });
}
