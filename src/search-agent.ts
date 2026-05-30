import type {
  PlannerModelLike,
  SearchContextResult,
  SearchResult,
  SearchTool
} from "./types.ts";

const maxQueryLength = 72;

function getMessageText(message: unknown): string {
  if (typeof message === "string") {
    return message;
  }

  if (Array.isArray(message)) {
    return message
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }

        if (typeof part === "object" && part !== null && "text" in part) {
          const text = (part as { text?: unknown }).text;
          return typeof text === "string" ? text : "";
        }

        return "";
      })
      .filter(Boolean)
      .join("\n");
  }

  if (typeof message === "object" && message !== null && "content" in message) {
    const content = (message as { content?: unknown }).content;

    if (typeof content === "string") {
      return content;
    }

    if (Array.isArray(content)) {
      return getMessageText(content);
    }
  }

  return "";
}

export function normalizeQuery(
  query: string,
  maxLength = maxQueryLength
): string {
  return query
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

function buildPlannerPrompt({
  title,
  options,
  previousQuery,
  previousResults
}: {
  title: string;
  options: string | undefined;
  previousQuery: string | undefined;
  previousResults: string | undefined;
}): string {
  const lines = [
    "请为网课题目生成一个用于搜索答案的中文短查询。",
    `题目：${title}`
  ];

  if (options) {
    lines.push(`选项：${options}`);
  }

  if (previousQuery) {
    lines.push(`上一轮查询：${previousQuery}`);
  }

  if (previousResults) {
    lines.push(`上一轮结果摘要：${previousResults}`);
  }

  lines.push(
    "只返回搜索查询本身，不要解释。",
    `查询长度不要超过${maxQueryLength}个字符。`
  );

  return lines.join("\n");
}

export function formatResultsForPrompt(results: SearchResult[]): string {
  return results
    .map((result, index) => {
      const lines = [
        `${index + 1}. 标题：${result.title || "无标题"}`,
        `来源：${result.provider}`,
        `链接：${result.url || "无"}`
      ];

      if (result.snippet) {
        lines.push(`摘要：${result.snippet}`);
      }

      if (result.content) {
        lines.push(`正文：${result.content.slice(0, 500)}`);
      }

      return lines.join("\n");
    })
    .join("\n\n");
}

function hasUsableResults(results: SearchResult[]): boolean {
  return results.some((result) => result.title || result.snippet || result.content);
}

async function planQuery({
  model,
  title,
  options,
  previousQuery,
  previousResults
}: {
  model: PlannerModelLike;
  title: string;
  options: string | undefined;
  previousQuery: string | undefined;
  previousResults: string | undefined;
}): Promise<string> {
  const response = await model.invoke([
    {
      role: "system",
      content: "你是一个搜索查询规划器。必须返回短查询，不要返回解释。"
    },
    {
      role: "user",
      content: buildPlannerPrompt({
        title,
        options,
        previousQuery,
        previousResults
      })
    }
  ]);

  const query = normalizeQuery(getMessageText(response));

  if (!query) {
    throw new Error("搜索Agent未生成有效查询");
  }

  return query;
}

export function createSearchAgent({
  model,
  searchTool,
  maxRounds = 2
}: {
  model: PlannerModelLike;
  searchTool: SearchTool;
  maxRounds?: number;
}): {
  search(input: { title: string; options: string | undefined }): Promise<SearchContextResult>;
} {
  return {
    async search({ title, options }) {
      const rounds: SearchContextResult["rounds"] = [];
      let previousQuery: string | undefined;
      let previousResults = "";

      for (let round = 1; round <= maxRounds; round += 1) {
        const query = await planQuery({
          model,
          title,
          options,
          previousQuery,
          previousResults
        });
        const results = await searchTool.search(query);

        rounds.push({
          round,
          query,
          results
        });

        if (hasUsableResults(results)) {
          return {
            provider: searchTool.provider,
            rounds,
            results,
            searchContext: formatResultsForPrompt(results)
          };
        }

        previousQuery = query;
        previousResults = "没有可用结果";
      }

      throw new Error("搜索Agent执行完成后没有获得可用结果");
    }
  };
}
