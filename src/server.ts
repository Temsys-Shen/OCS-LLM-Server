import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import type { Server } from "node:http";
import { ensureEnvFile } from "./bootstrap/init-env.ts";
import {
  answerQuestion,
  createLangChainModel,
  createOpenAIClient
} from "./llm.ts";
import { validateEnv } from "./env.ts";
import { createHttpLogger, logger, summarizeText } from "./logger.ts";
import { printStartupSummary } from "./ocs-config.ts";
import {
  formatSearchRequestError,
  searchRequestSchema
} from "./request-schema.ts";
import { createSearchAgent } from "./search-agent.ts";
import { createSearchTool } from "./search-tools.ts";
import type {
  OpenAIClientLike,
  SearchAgentLike
} from "./types.ts";

function createApp({
  client,
  model,
  searchAgent
}: {
  client: OpenAIClientLike;
  model: string;
  searchAgent?: SearchAgentLike;
}): express.Express {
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

  async function handleSearch(req: express.Request, res: express.Response) {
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

      let searchContext: string | undefined;

      if (searchAgent) {
        try {
          const searchResult = await searchAgent.search({
            title,
            options
          });

          searchContext = searchResult.searchContext;

          req.log.info(
            {
              ip: req.ip,
              type: typeLabel,
              provider: searchResult.provider,
              rounds: searchResult.rounds.length,
              resultCount: searchResult.results.length,
              queries: searchResult.rounds.map((round) => round.query)
            },
            "search_agent_completed"
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "未知错误";

          req.log.warn(
            {
              ip: req.ip,
              type: typeLabel,
              title: summarizeText(title),
              error: summarizeText(message, 160)
            },
            "search_failed_fallback_to_llm"
          );
        }
      }

      const result = await answerQuestion({
        client,
        model,
        title,
        options,
        type,
        searchContext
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
let activeServer: Server | undefined;

function installShutdownHandlers(server: Server): void {
  const shutdown = (signal: string): void => {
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

async function main(): Promise<void> {
  await ensureEnvFile();
  dotenv.config();
  const env = validateEnv(process.env);

  const client = createOpenAIClient({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL
  });
  const searchModel = createLangChainModel({
    apiKey: env.OPENAI_API_KEY,
    baseURL: env.OPENAI_BASE_URL,
    model: env.OPENAI_MODEL
  });
  const searchTool = createSearchTool({
    provider: env.SEARCH_PROVIDER,
    exaApiKey: env.EXA_API_KEY,
    baiduSearchApiKey: env.BAIDU_SEARCH_API_KEY
  });
  const searchAgent = createSearchAgent({
    model: searchModel,
    searchTool
  });
  const app = createApp({ client, model: env.OPENAI_MODEL, searchAgent });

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
  void main().catch((error: unknown) => {
    logger.error(
      { err: error instanceof Error ? error : new Error(String(error)) },
      "服务启动异常"
    );
    process.exitCode = 1;
  });
}
