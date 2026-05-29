import { createAgent, tool } from "langchain";
import { z } from "zod";

const maxQueryLength = 72;

function getMessageText(message) {
  const content = message?.content;

  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => part.text)
      .filter(Boolean)
      .join("\n");
  }

  return "";
}

function normalizeQuery(query, maxLength = maxQueryLength) {
  return query
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

function buildPlannerPrompt({ title, options, previousQuery, previousResults }) {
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

function formatResultsForPrompt(results) {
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

function hasUsableResults(results) {
  return results.some((result) => result.title || result.snippet || result.content);
}

async function planQuery({ model, title, options, previousQuery, previousResults }) {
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

export function createSearchAgent({ model, searchTool, maxRounds = 2 }) {
  const langChainSearchTool = tool(
    async ({ query }) => searchTool.search(query),
    {
      name: `${searchTool.provider}_search`,
      description: "Search web pages for answering OCS course questions.",
      schema: z.object({
        query: z.string().min(1)
      })
    }
  );
  const agent = createAgent({
    model,
    tools: [langChainSearchTool]
  });

  return {
    agent,
    async search({ title, options }) {
      const rounds = [];
      let previousQuery;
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

export { formatResultsForPrompt, normalizeQuery };
