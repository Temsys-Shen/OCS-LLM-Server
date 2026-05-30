import test from "node:test";
import assert from "node:assert/strict";
import { createSearchAgent, normalizeQuery } from "../src/search-agent.ts";

test("normalizeQuery should remove punctuation and cap length", () => {
  const query = normalizeQuery("这是一个很长的题目？？？".repeat(10), 20);

  assert.equal(query.length <= 20, true);
  assert.doesNotMatch(query, /？/);
});

test("search agent should return formatted search context", async () => {
  const calls: string[] = [];
  const model = {
    async invoke(): Promise<unknown> {
      return {
        content: "测试题 正确答案"
      };
    }
  };
  const searchTool = {
    provider: "exa" as const,
    async search(query: string) {
      calls.push(query);
      return [
        {
          title: "测试资料",
          url: "https://example.com",
          snippet: "答案是A",
          content: "",
          provider: "exa" as const
        }
      ];
    }
  };
  const agent = createSearchAgent({
    model,
    searchTool
  });

  const result = await agent.search({
    title: "测试题",
    options: "A.甲\nB.乙"
  });

  assert.deepEqual(calls, ["测试题 正确答案"]);
  assert.equal(result.provider, "exa");
  assert.equal(result.rounds.length, 1);
  assert.match(result.searchContext, /测试资料/);
  assert.match(result.searchContext, /答案是A/);
});

test("search agent should retry once when results are empty", async () => {
  let count = 0;
  const model = {
    async invoke(): Promise<unknown> {
      count += 1;
      return {
        content: `查询${count}`
      };
    }
  };
  const searchTool = {
    provider: "baidu" as const,
    async search() {
      if (count === 1) {
        return [];
      }

      return [
        {
          title: "第二轮资料",
          url: "",
          snippet: "答案是正确",
          content: "",
          provider: "baidu" as const
        }
      ];
    }
  };
  const agent = createSearchAgent({
    model,
    searchTool
  });

  const result = await agent.search({
    title: "判断题",
    options: undefined
  });

  assert.equal(result.rounds.length, 2);
  assert.match(result.searchContext, /第二轮资料/);
});
