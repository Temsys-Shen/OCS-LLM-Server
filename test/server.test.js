import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";

async function withServer(app, run) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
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
        create: async () => ({
          choices: [{ message: { content: "B" } }]
        })
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, { code: 1, msg: "ok" });
  });
});

test("POST /search should reject missing title", async () => {
  const client = {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: "B" } }]
        })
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
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.code, 0);
    assert.match(body.msg, /title/);
  });
});

test("POST /search should return model answer", async () => {
  const client = {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: "A#C" } }]
        })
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
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      code: 1,
      question: "测试题",
      answer: "A#C"
    });
  });
});

test("GET /search should reject invalid type", async () => {
  const client = {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: "B" } }]
        })
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/search?title=${encodeURIComponent("测试题")}&type=essay`
    );
    const body = await response.json();

    assert.equal(response.status, 400);
    assert.equal(body.code, 0);
    assert.match(body.msg, /不支持的题型/);
  });
});

test("GET /search should share the same schema as POST", async () => {
  const client = {
    chat: {
      completions: {
        create: async () => ({
          choices: [{ message: { content: "正确" } }]
        })
      }
    }
  };

  const app = createApp({ client, model: "test-model" });

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/search?title=${encodeURIComponent("天空是蓝色的")}&type=judgement`
    );
    const body = await response.json();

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
        create: async () => ({
          choices: [{ message: { content: "答案是A和C" } }]
        })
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
    const body = await response.json();

    assert.equal(response.status, 500);
    assert.equal(body.code, 0);
    assert.match(body.msg, /多选题答案必须/);
  });
});
