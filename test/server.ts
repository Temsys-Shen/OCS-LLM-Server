import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.ts";

async function withServer(
  app: ReturnType<typeof createApp>,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("无法获取测试服务器端口");
  }

  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }
}

test("GET /health should return ok", async () => {
  const client = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{ message: { content: "B" } }]
          };
        }
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    const body: unknown = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, { code: 1, msg: "ok" });
  });
});

test("POST /search should reject missing title", async () => {
  const client = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{ message: { content: "B" } }]
          };
        }
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({})
    });
    const body: unknown = await response.json();

    assert.equal(response.status, 400);
    assert.equal((body as { code?: number }).code, 0);
    assert.match((body as { msg?: string }).msg ?? "", /title/);
  });
});

test("POST /search should return model answer", async () => {
  let prompt = "";
  const client = {
    chat: {
      completions: {
        async create(request: { messages: Array<{ content: string }> }) {
          prompt = request.messages[1]?.content ?? "";

          return {
            choices: [{ message: { content: "A#C" } }]
          };
        }
      }
    }
  };
  const searchAgent = {
    async search() {
      return {
        provider: "exa" as const,
        rounds: [{ query: "测试题", results: [], round: 1 }],
        results: [
          {
            title: "测试资料",
            url: "",
            snippet: "答案是A和C",
            content: "",
            provider: "exa" as const
          }
        ],
        searchContext: "标题：测试资料\n摘要：答案是A和C"
      };
    }
  };

  const app = createApp({ client, model: "test-model", searchAgent });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "测试题",
        options: "A.甲\nB.乙\nC.丙",
        type: "multiple"
      })
    });
    const body: unknown = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      code: 1,
      question: "测试题",
      answer: "A#C"
    });
    assert.match(prompt, /搜索证据/);
    assert.match(prompt, /答案是A和C/);
  });
});

test("POST /search should fallback to llm when search agent fails", async () => {
  const client = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{ message: { content: "B" } }]
          };
        }
      }
    }
  };
  const searchAgent = {
    async search() {
      throw new Error("搜索服务不可用");
    }
  };

  const app = createApp({ client, model: "test-model", searchAgent });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "测试题",
        options: "A.甲\nB.乙",
        type: "single"
      })
    });
    const body: unknown = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      code: 1,
      question: "测试题",
      answer: "B"
    });
  });
});

test("GET /search should reject invalid type", async () => {
  const client = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{ message: { content: "B" } }]
          };
        }
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/search?title=${encodeURIComponent("测试题")}&type=essay`
    );
    const body: unknown = await response.json();

    assert.equal(response.status, 400);
    assert.equal((body as { code?: number }).code, 0);
    assert.match((body as { msg?: string }).msg ?? "", /不支持的题型/);
  });
});

test("GET /search should share the same schema as POST", async () => {
  const client = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{ message: { content: "正确" } }]
          };
        }
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/search?title=${encodeURIComponent("天空是蓝色的")}&type=judgement`
    );
    const body: unknown = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      code: 1,
      question: "天空是蓝色的",
      answer: "正确"
    });
  });
});

test("POST /search should return 500 when model answer format is invalid", async () => {
  const client = {
    chat: {
      completions: {
        async create() {
          return {
            choices: [{ message: { content: "答案是A和C" } }]
          };
        }
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        title: "测试题",
        options: "A.甲\nB.乙\nC.丙",
        type: "multiple"
      })
    });
    const body: unknown = await response.json();

    assert.equal(response.status, 500);
    assert.equal((body as { code?: number }).code, 0);
    assert.match((body as { msg?: string }).msg ?? "", /多选题答案必须/);
  });
});
