import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { ensureEnvFile } from "./bootstrap/init-env.js";
import { answerQuestion, createOpenAIClient } from "./llm.js";
import { validateEnv } from "./env.js";
import { createHttpLogger, logger, summarizeText } from "./logger.js";
import { printStartupSummary } from "./ocs-config.js";
import {
  formatSearchRequestError,
  searchRequestSchema
} from "./request-schema.js";

function createApp({ client, model }) {
  const app = express();
  app.set("trust proxy", true);
  app.use(createHttpLogger());
  app.use(express.json());
  app.use((req, res, next) => {
    const startedAt = Date.now();

    res.on("finish", () => {
      req.log.info(
        {
          ip: req.ip,
          method: req.method,
          path: req.path,
          type: res.locals.questionType || "unknown",
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt
        },
        "request completed"
      );
    });

    next();
  });

  app.get("/health", (_req, res) => {
    res.status(200).json({
      code: 1,
      msg: "ok"
    });
  });

  async function handleSearch(req, res) {
    const startedAt = Date.now();
    const source = req.method === "GET" ? req.query : req.body;
    const parsedRequest = searchRequestSchema.safeParse(source);

    if (!parsedRequest.success) {
      const message = formatSearchRequestError(parsedRequest.error);

      req.log.warn(
        {
          ip: req.ip,
          method: req.method,
          path: req.path,
          error: summarizeText(message, 160)
        },
        "invalid search request"
      );

      res.status(400).json({
        code: 0,
        msg: message
      });
      return;
    }

    const { title, options, type } = parsedRequest.data;
    const typeLabel = type || "unknown";
    res.locals.questionType = typeLabel;

    try {
      req.log.info(
        {
          ip: req.ip,
          method: req.method,
          path: req.path,
          type: typeLabel,
          title: summarizeText(title),
          options: summarizeText(options || "")
        },
        "received search request"
      );

      const result = await answerQuestion({
        client,
        model,
        title,
        options,
        type
      });
      const duration = Date.now() - startedAt;

      req.log.info(
        {
          ip: req.ip,
          type: result.normalizedType || "unknown",
          answer: summarizeText(result.answer, 80),
          durationMs: duration
        },
        "question answered"
      );

      res.status(200).json({
        code: 1,
        question: title,
        answer: result.answer
      });
    } catch (error) {
      const duration = Date.now() - startedAt;
      const message = error instanceof Error ? error.message : "未知错误";

      req.log.error(
        {
          ip: req.ip,
          type: typeLabel,
          title: summarizeText(title),
          durationMs: duration,
          error: summarizeText(message, 160)
        },
        "question answer failed"
      );

      res.status(500).json({
        code: 0,
        msg: message
      });
    }
  }

  app.get("/search", handleSearch);
  app.post("/search", handleSearch);

  return app;
}

export { createApp };

const currentFilePath = fileURLToPath(import.meta.url);
let activeServer;

function installShutdownHandlers(server) {
  const shutdown = (signal) => {
    logger.info({ signal }, "收到停止信号，正在关闭服务");
    server.close((error) => {
      if (error) {
        logger.error({ err: error }, "服务停止失败");
        process.exit(1);
        return;
      }

      logger.info("服务已停止");
      process.exit(0);
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

async function main() {
  await ensureEnvFile();
  dotenv.config();
  const env = validateEnv(process.env);

  const client = createOpenAIClient({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL
  });
  const app = createApp({ client, model: env.OPENAI_MODEL });

  activeServer = app.listen(env.PORT, env.HOST, () => {
    printStartupSummary({
      host: env.HOST,
      port: env.PORT,
      model: env.OPENAI_MODEL,
      baseURL: env.OPENAI_BASE_URL
    });
  });

  installShutdownHandlers(activeServer);

  activeServer.on("error", (error) => {
    logger.error({ err: error }, "服务启动失败");
    process.exit(1);
  });
}

if (process.argv[1] && currentFilePath === path.resolve(process.argv[1])) {
  main().catch((error) => {
    logger.error(
      { err: error instanceof Error ? error : new Error(String(error)) },
      "服务启动异常"
    );
    process.exitCode = 1;
  });
}
