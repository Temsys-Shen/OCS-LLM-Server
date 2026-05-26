import test from "node:test";
import assert from "node:assert/strict";
import { validateEnv } from "../src/env.js";

test("validateEnv should apply defaults for host and port", () => {
  const env = validateEnv({
    OPENAI_BASE_URL: "https://api.openai.com/v1",
    OPENAI_API_KEY: "test-key",
    OPENAI_MODEL: "gpt-4o-mini"
  });

  assert.equal(env.HOST, "0.0.0.0");
  assert.equal(env.PORT, 5050);
});

test("validateEnv should reject invalid base url", () => {
  assert.throws(
    () =>
      validateEnv({
        HOST: "0.0.0.0",
        PORT: "5050",
        OPENAI_BASE_URL: "not-a-url",
        OPENAI_API_KEY: "test-key",
        OPENAI_MODEL: "gpt-4o-mini"
      }),
    /环境变量校验失败/
  );
});
