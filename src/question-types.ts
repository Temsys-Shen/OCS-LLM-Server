import { questionTypes, type QuestionType } from "./types.ts";

const supportedTypes = new Set<QuestionType>(questionTypes);

export function normalizeQuestionType(
  questionType: string | undefined
): QuestionType | undefined {
  if (!questionType) {
    return undefined;
  }

  return supportedTypes.has(questionType as QuestionType)
    ? (questionType as QuestionType)
    : undefined;
}

export { questionTypes };
export type { QuestionType };
