import { MultiServerMCPClient } from "@langchain/mcp-adapters";
import type { SearchProvider, SearchResult, SearchTool } from "./types.ts";

const defaultResultLimit = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function assertOkResponse(response: Response, provider: string): void {
  if (!response.ok) {
    throw new Error(`${provider}搜索请求失败: HTTP ${response.status}`);
  }
}

function normalizeTextPart(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  if (isRecord(value) && typeof value["text"] === "string") {
    return value["text"];
  }

  return "";
}

function normalizeText(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map(normalizeTextPart).filter(Boolean).join(" ");
  }

  return typeof value === "string" ? value : "";
}

function normalizeSearchResult(
  rawResult: unknown,
  provider: SearchProvider
): SearchResult {
  const raw = isRecord(rawResult) ? rawResult : {};
  const title = normalizeText(raw["title"] ?? raw["name"]);
  const url = normalizeText(raw["url"] ?? raw["link"]);
  const snippet = normalizeText(
    raw["snippet"] ?? raw["summary"] ?? raw["description"] ?? raw["highlights"]
  );
  const content = normalizeText(raw["content"] ?? raw["text"]);

  return {
    title,
    url,
    snippet,
    content,
    provider
  };
}

function compactResults(
  results: SearchResult[],
  limit = defaultResultLimit
): SearchResult[] {
  return results
    .map((result) => ({
      title: result.title.trim(),
      url: result.url.trim(),
      snippet: result.snippet.trim(),
      content: result.content.trim(),
      provider: result.provider
    }))
    .filter((result) => result.title || result.snippet || result.content)
    .slice(0, limit);
}

function getArrayAtPath(
  value: unknown,
  path: string[]
): unknown[] | undefined {
  let current: unknown = value;

  for (const segment of path) {
    if (!isRecord(current)) {
      return undefined;
    }

    current = current[segment];
  }

  return Array.isArray(current) ? current : undefined;
}

function extractArray(body: unknown, provider: string): unknown[] {
  const candidates = [
    getArrayAtPath(body, ["results"]),
    getArrayAtPath(body, ["data", "results"]),
    getArrayAtPath(body, ["data", "webPages", "value"]),
    getArrayAtPath(body, ["webPages", "value"])
  ];

  const results = candidates.find((candidate) => Array.isArray(candidate));

  if (!results) {
    throw new Error(`${provider}搜索响应缺少results数组`);
  }

  return results;
}

export function createExaSearchTool({
  apiKey,
  fetchImpl = fetch
}: {
  apiKey: string;
  fetchImpl?: typeof fetch;
}): SearchTool {
  return {
    provider: "exa",
    async search(query: string) {
      const response = await fetchImpl("https://api.exa.ai/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey
        },
        body: JSON.stringify({
          query,
          numResults: defaultResultLimit,
          contents: {
            text: true,
            highlights: true
          }
        })
      });

      assertOkResponse(response, "Exa");
      const body: unknown = await response.json();
      const rawResults = extractArray(body, "Exa");

      return compactResults(
        rawResults.map((result) =>
          normalizeSearchResult(
            {
              ...(isRecord(result) ? result : {}),
              snippet: isRecord(result)
                ? result["highlights"] ?? result["summary"]
                : undefined,
              content: isRecord(result) ? result["text"] : undefined
            },
            "exa"
          )
        )
      );
    }
  };
}

export function createBaiduSearchTool({
  apiKey,
  fetchImpl = fetch
}: {
  apiKey: string;
  fetchImpl?: typeof fetch;
}): SearchTool {
  return {
    provider: "baidu",
    async search(query: string) {
      const response = await fetchImpl(
        "https://qianfan.baidubce.com/v2/ai_search/web_search",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            query
          })
        }
      );

      assertOkResponse(response, "百度");
      const body: unknown = await response.json();
      const rawResults = extractArray(body, "百度");

      return compactResults(
        rawResults.map((result) => normalizeSearchResult(result, "baidu"))
      );
    }
  };
}

function getMcpResultText(rawResult: unknown): string {
  if (typeof rawResult === "string") {
    return rawResult;
  }

  if (isRecord(rawResult) && Array.isArray(rawResult["content"])) {
    return rawResult["content"]
      .map(normalizeTextPart)
      .filter(Boolean)
      .join("\n");
  }

  if (isRecord(rawResult) && typeof rawResult["content"] === "string") {
    return rawResult["content"];
  }

  return JSON.stringify(rawResult);
}

function parseDuckDuckGoTextResults(text: string): SearchResult[] {
  const matches = [
    ...text.matchAll(
      /\n?(\d+)\.\s+(.+?)\n\s+URL:\s+(.+?)\n\s+Summary:\s+([\s\S]*?)(?=\n\n\d+\.|\s*$)/g
    )
  ];

  return matches.map((match) => {
    const [, , title, url, snippet] = match;

    return normalizeSearchResult(
      {
        title,
        url,
        snippet
      },
      "duckduckgo"
    );
  });
}

function parseDuckDuckGoMcpResults(rawResult: unknown): SearchResult[] {
  const text = getMcpResultText(rawResult);

  try {
    const parsed: unknown = JSON.parse(text);
    if (isRecord(parsed) && typeof parsed["text"] === "string") {
      const parsedTextResults = parseDuckDuckGoTextResults(parsed["text"]);

      if (parsedTextResults.length > 0) {
        return compactResults(parsedTextResults);
      }
    }

    const array = Array.isArray(parsed) ? parsed : extractArray(parsed, "DuckDuckGo");

    return compactResults(
      array.map((result) => normalizeSearchResult(result, "duckduckgo"))
    );
  } catch {
    const parsedTextResults = parseDuckDuckGoTextResults(text);

    if (parsedTextResults.length > 0) {
      return compactResults(parsedTextResults);
    }

    return compactResults([
      normalizeSearchResult(
        {
          title: "DuckDuckGo搜索结果",
          snippet: text
        },
        "duckduckgo"
      )
    ]);
  }
}

type McpSearchTool = {
  name: string;
  invoke(input: { query: string }): Promise<unknown>;
};

export function createDuckDuckGoMcpSearchTool(): SearchTool {
  let client: MultiServerMCPClient | undefined;
  let searchTool: McpSearchTool | undefined;

  async function getSearchTool(): Promise<McpSearchTool> {
    if (searchTool) {
      return searchTool;
    }

    client = new MultiServerMCPClient({
      mcpServers: {
        duckduckgo: {
          transport: "stdio",
          command: "uvx",
          args: ["duckduckgo-mcp-server"],
          env: {
            DDG_REGION: "cn-zh",
            DDG_SAFE_SEARCH: "MODERATE"
          }
        }
      }
    });

    const tools = (await client.getTools()) as McpSearchTool[];
    searchTool =
      tools.find((tool) => tool.name === "search") ||
      tools.find((tool) => tool.name.includes("search"));

    if (!searchTool) {
      throw new Error("DuckDuckGo MCP服务未提供search工具");
    }

    return searchTool;
  }

  return {
    provider: "duckduckgo",
    async search(query: string) {
      const tool = await getSearchTool();
      const rawResult = await tool.invoke({ query });
      return parseDuckDuckGoMcpResults(rawResult);
    },
    async close() {
      if (client) {
        await client.close();
      }
    }
  };
}

export function createSearchTool(config: {
  provider: SearchProvider;
  exaApiKey: string;
  baiduSearchApiKey: string;
}): SearchTool {
  if (config.provider === "exa") {
    return createExaSearchTool({
      apiKey: config.exaApiKey
    });
  }

  if (config.provider === "baidu") {
    return createBaiduSearchTool({
      apiKey: config.baiduSearchApiKey
    });
  }

  return createDuckDuckGoMcpSearchTool();
}
