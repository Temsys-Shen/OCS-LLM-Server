import OpenAI from "openai";
import { ChatOpenAI } from "@langchain/openai";
import { normalizeQuestionType } from "./question-types.ts";
import type {
  AnswerQuestionResult,
  OpenAIClientLike,
  OpenAIChatCompletionRequest,
  QuestionType,
  ValidationResult
} from "./types.ts";

export function buildPrompt({
  title,
  options,
  type,
  searchContext
}: {
  title: string;
  options: string | undefined;
  type: QuestionType | undefined;
  searchContext: string | undefined;
}): string {
  const lines = [`题目：${title}`];

  if (options) {
    lines.push("", `选项：\n${options}`);
  }

  if (searchContext) {
    lines.push(
      "",
      `搜索证据：\n${searchContext}`,
      "",
      "请优先根据搜索证据判断答案；如果搜索证据不足，再结合题目本身判断。"
    );
  }

  if (type === "single") {
    lines.push("", "这是一道单选题。只返回一个大写选项字母，例如A。不要输出解释。");
  } else if (type === "multiple") {
    lines.push(
      "",
      "这是一道多选题。只返回所有正确选项字母，并使用#分隔，例如A#C#D。不要输出解释。"
    );
  } else if (type === "judgement") {
    lines.push("", '这是一道判断题。只返回“正确”或“错误”。不要输出解释。');
  } else if (type === "completion") {
    lines.push("", "这是一道填空题。直接返回答案。若有多个空，请使用#分隔。不要输出解释。");
  } else {
    lines.push("", "请直接返回答案，不要输出解释。");
  }

  return lines.join("\n");
}

export function validateAnswer(
  answer: string,
  type?: QuestionType
): ValidationResult {
  const trimmed = answer.trim();

  if (trimmed.length === 0) {
    return {
      ok: false,
      reason: "模型返回了空答案。"
    };
  }

  if (type === "single") {
    const ok = /^[A-Z]$/.test(trimmed);
    return {
      ok,
      reason: ok ? undefined : `单选题答案必须是单个大写字母，实际为: ${trimmed}`
    };
  }

  if (type === "multiple") {
    const ok = /^[A-Z](#[A-Z])*$/.test(trimmed);
    return {
      ok,
      reason: ok ? undefined : `多选题答案必须是A#C#D这种格式，实际为: ${trimmed}`
    };
  }

  if (type === "judgement") {
    const ok = trimmed === "正确" || trimmed === "错误";
    return {
      ok,
      reason: ok ? undefined : `判断题答案必须是“正确”或“错误”，实际为: ${trimmed}`
    };
  }

  if (type === "completion") {
    return { ok: true, reason: undefined };
  }

  return { ok: true, reason: undefined };
}

export function createOpenAIClient({
  apiKey,
  baseURL
}: {
  apiKey: string;
  baseURL: string;
}): OpenAI {
  return new OpenAI({
    apiKey,
    baseURL
  });
}

export function createLangChainModel({
  apiKey,
  baseURL,
  model
}: {
  apiKey: string;
  baseURL: string;
  model: string;
}): ChatOpenAI {
  return new ChatOpenAI({
    apiKey,
    model,
    temperature: 0,
    configuration: {
      baseURL
    }
  });
}

function summarizeAnswer(rawAnswer: string): string {
  const singleLine = rawAnswer.replace(/\s+/g, " ").trim();
  return singleLine.slice(0, 80);
}

export async function answerQuestion({
  client,
  model,
  title,
  options,
  type,
  searchContext
}: {
  client: OpenAIClientLike;
  model: string;
  title: string;
  options: string | undefined;
  type: QuestionType | undefined;
  searchContext: string | undefined;
}): Promise<AnswerQuestionResult> {
  const normalizedType = normalizeQuestionType(type);
  const prompt = buildPrompt({
    title,
    options,
    type: normalizedType,
    searchContext
  });

  const request: OpenAIChatCompletionRequest = {
    model,
    temperature: 0,
    messages: [
      {
        role: "system",
        content: "你是一个严谨的答题助手。必须严格按照用户要求的答案格式直接作答。"
      },
      {
        role: "user",
        content: prompt
      }
    ]
  };

  const completion = await client.chat.completions.create(request);
  const answer = completion.choices[0]?.message?.content?.trim() ?? "";
  const validation = validateAnswer(answer, normalizedType);

  if (!validation.ok) {
    const answerSummary = summarizeAnswer(answer);
    throw new Error(`${validation.reason} 原始响应摘要: ${answerSummary || "<empty>"}`);
  }

  return {
    answer,
    normalizedType,
    prompt
  };
}
