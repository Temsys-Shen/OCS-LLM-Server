export const questionTypes = [
  "single",
  "multiple",
  "judgement",
  "completion"
];

const supportedTypes = new Set(questionTypes);

export function normalizeQuestionType(questionType) {
  if (!questionType) {
    return undefined;
  }

  return supportedTypes.has(questionType) ? questionType : undefined;
}
