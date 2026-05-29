import { MultiServerMCPClient } from "@langchain/mcp-adapters";

const defaultResultLimit = 5;

function assertOkResponse(response, provider) {
  if (!response.ok) {
    throw new Error(`${provider}搜索请求失败: HTTP ${response.status}`);
  }
}

function normalizeText(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean).join(" ");
  }

  return typeof value === "string" ? value : "";
}

function normalizeSearchResult(rawResult, provider) {
  const title = normalizeText(rawResult.title || rawResult.name);
  const url = normalizeText(rawResult.url || rawResult.link);
  const snippet = normalizeText(
    rawResult.snippet ||
      rawResult.summary ||
      rawResult.description ||
      rawResult.highlights
  );
  const content = normalizeText(rawResult.content || rawResult.text);

  return {
    title,
    url,
    snippet,
    content,
    provider
  };
}

function compactResults(results, limit = defaultResultLimit) {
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

function extractArray(body, provider) {
  const candidates = [
    body?.results,
    body?.data?.results,
    body?.data?.webPages?.value,
    body?.webPages?.value
  ];

  const results = candidates.find(Array.isArray);

  if (!results) {
    throw new Error(`${provider}搜索响应缺少results数组`);
  }

  return results;
}

export function createExaSearchTool({ apiKey, fetchImpl = fetch }) {
  return {
    provider: "exa",
    async search(query) {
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
      const body = await response.json();
      const rawResults = extractArray(body, "Exa");

      return compactResults(
        rawResults.map((result) =>
          normalizeSearchResult(
            {
              ...result,
              snippet: result.highlights || result.summary,
              content: result.text
            },
            "exa"
          )
        )
      );
    }
  };
}

export function createBaiduSearchTool({ apiKey, fetchImpl = fetch }) {
  return {
    provider: "baidu",
    async search(query) {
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
      const body = await response.json();
      const rawResults = extractArray(body, "百度");

      return compactResults(
        rawResults.map((result) => normalizeSearchResult(result, "baidu"))
      );
    }
  };
}

function getMcpResultText(rawResult) {
  if (typeof rawResult === "string") {
    return rawResult;
  }

  if (Array.isArray(rawResult?.content)) {
    return rawResult.content
      .map((item) => item.text)
      .filter(Boolean)
      .join("\n");
  }

  if (typeof rawResult?.content === "string") {
    return rawResult.content;
  }

  return JSON.stringify(rawResult);
}

function parseDuckDuckGoTextResults(text) {
  const matches = [...text.matchAll(
    /\n?(\d+)\.\s+(.+?)\n\s+URL:\s+(.+?)\n\s+Summary:\s+([\s\S]*?)(?=\n\n\d+\.|\s*$)/g
  )];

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

function parseDuckDuckGoMcpResults(rawResult) {
  const text = getMcpResultText(rawResult);

  try {
    const parsed = JSON.parse(text);
    if (typeof parsed.text === "string") {
      const parsedTextResults = parseDuckDuckGoTextResults(parsed.text);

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

export function createDuckDuckGoMcpSearchTool() {
  let client;
  let searchTool;

  async function getSearchTool() {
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

    const tools = await client.getTools();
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
    async search(query) {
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

export function createSearchTool(config) {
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
