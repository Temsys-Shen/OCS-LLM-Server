import test from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, validateAnswer } from "../src/llm.ts";

test("buildPrompt should include single choice instruction", () => {
  const prompt = buildPrompt({
    title: "1+1=?",
    options: "A.1\nB.2\nC.3",
    type: "single",
    searchContext: undefined
  });

  assert.match(prompt, /单选题/);
  assert.match(prompt, /只返回一个大写选项字母/);
});

test("buildPrompt should include search context", () => {
  const prompt = buildPrompt({
    title: "测试题",
    options: "A.甲\nB.乙",
    type: "single",
    searchContext: "标题：测试资料\n摘要：答案是B"
  });

  assert.match(prompt, /搜索证据/);
  assert.match(prompt, /答案是B/);
});

test("validateAnswer should accept valid multiple answer", () => {
  const result = validateAnswer("A#C#D", "multiple");
  assert.equal(result.ok, true);
});

test("validateAnswer should reject invalid judgement answer", () => {
  const result = validateAnswer("对", "judgement");
  assert.equal(result.ok, false);
  assert.match(result.reason ?? "", /判断题答案必须/);
});
