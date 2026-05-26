import pino from "pino";
import pinoHttp from "pino-http";

export function summarizeText(text, maxLength = 120) {
  if (typeof text !== "string") {
    return "";
  }

  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength)}...`;
}

export const logger = pino({
  level: process.env.LOG_LEVEL || "info"
});

export function createHttpLogger() {
  return pinoHttp({
    logger,
    autoLogging: false,
    serializers: {
      req(request) {
        return {
          method: request.method,
          path: request.url,
          ip: request.ip
        };
      },
      res(response) {
        return {
          statusCode: response.statusCode
        };
      }
    }
  });
}
