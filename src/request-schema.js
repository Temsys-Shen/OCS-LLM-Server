import { z } from "zod";
import { questionTypes } from "./question-types.js";

function trimString(value) {
  return typeof value === "string" ? value.trim() : value;
}

function trimOptionalString(value) {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

const titleSchema = z.preprocess(
  trimString,
  z.string().min(1, "请求缺少title字段。")
);

const optionsSchema = z.preprocess(trimOptionalString, z.string().optional());

const typeSchema = z.preprocess(
  trimOptionalString,
  z.enum(questionTypes, {
    error: () => `不支持的题型，必须是${questionTypes.join("、")}之一。`
  }).optional()
);

export const searchRequestSchema = z.object({
  title: titleSchema,
  options: optionsSchema,
  type: typeSchema
});

export function formatSearchRequestError(error) {
  const issue = error.issues[0];

  if (!issue) {
    return "请求参数不合法。";
  }

  if (issue.path[0] === "title" && issue.code === "invalid_type") {
    return "请求缺少title字段。";
  }

  if (issue.path[0] === "options" && issue.code === "invalid_type") {
    return "options必须是字符串。";
  }

  if (issue.path[0] === "type" && issue.code === "invalid_type") {
    return "type必须是字符串。";
  }

  return issue.message || "请求参数不合法。";
}
