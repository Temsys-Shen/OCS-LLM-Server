import test from "node:test";
import assert from "node:assert/strict";
import { resolveSearchBootstrap } from "../src/bootstrap/init-env.ts";

test("resolveSearchBootstrap should ask provider when no config exists", () => {
  const result = resolveSearchBootstrap({
    currentEnv: {},
    runtimeEnv: {}
  });

  assert.equal(result.provider, "duckduckgo");
  assert.equal(result.shouldAskSearchProvider, true);
  assert.equal(result.shouldAskProviderKey, false);
});

test("resolveSearchBootstrap should not ask api key for duckduckgo", () => {
  const result = resolveSearchBootstrap({
    currentEnv: {
      SEARCH_PROVIDER: "duckduckgo"
    },
    runtimeEnv: {}
  });

  assert.equal(result.shouldAskSearchProvider, false);
  assert.equal(result.shouldAskProviderKey, false);
});

test("resolveSearchBootstrap should ask exa api key when missing", () => {
  const result = resolveSearchBootstrap({
    currentEnv: {
      SEARCH_PROVIDER: "exa"
    },
    runtimeEnv: {}
  });

  assert.equal(result.shouldAskSearchProvider, false);
  assert.equal(result.shouldAskProviderKey, true);
  assert.equal(result.providerKeyField?.key, "EXA_API_KEY");
});

test("resolveSearchBootstrap should honor runtime search provider", () => {
  const result = resolveSearchBootstrap({
    currentEnv: {},
    runtimeEnv: {
      SEARCH_PROVIDER: "baidu",
      BAIDU_SEARCH_API_KEY: "runtime-key"
    }
  });

  assert.equal(result.provider, "baidu");
  assert.equal(result.shouldAskSearchProvider, false);
  assert.equal(result.shouldAskProviderKey, false);
});
