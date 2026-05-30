export const questionTypes = [
  "single",
  "multiple",
  "judgement",
  "completion"
] as const;

export type QuestionType = (typeof questionTypes)[number];

export const searchProviders = [
  "duckduckgo",
  "exa",
  "baidu"
] as const;

export type SearchProvider = (typeof searchProviders)[number];

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  content: string;
  provider: SearchProvider;
}

export interface SearchRound {
  round: number;
  query: string;
  results: SearchResult[];
}

export interface SearchContextResult {
  provider: SearchProvider;
  rounds: SearchRound[];
  results: SearchResult[];
  searchContext: string;
}

export interface SearchTool {
  provider: SearchProvider;
  search(query: string): Promise<SearchResult[]>;
  close?(): Promise<void>;
}

export interface SearchAgentLike {
  search(input: {
    title: string;
    options: string | undefined;
  }): Promise<SearchContextResult>;
}

export interface AppEnv {
  HOST: string;
  PORT: number;
  OPENAI_BASE_URL: string;
  OPENAI_API_KEY: string;
  OPENAI_MODEL: string;
  SEARCH_PROVIDER: SearchProvider;
  EXA_API_KEY: string;
  BAIDU_SEARCH_API_KEY: string;
}

export interface SearchRequestInput {
  title: string;
  options: string | undefined;
  type?: QuestionType;
}

export interface ValidationResult {
  ok: boolean;
  reason: string | undefined;
}

export interface OpenAIChatCompletionMessage {
  role: "system" | "user";
  content: string;
}

export interface OpenAIChatCompletionChoice {
  message?: {
    content?: string | null;
  };
}

export interface OpenAIChatCompletionResponse {
  choices: OpenAIChatCompletionChoice[];
}

export interface OpenAIChatCompletionRequest {
  model: string;
  temperature: number;
  messages: OpenAIChatCompletionMessage[];
}

export interface OpenAIClientLike {
  chat: {
    completions: {
      create(
        request: OpenAIChatCompletionRequest
      ): Promise<OpenAIChatCompletionResponse>;
    };
  };
}

export interface PlannerModelLike {
  invoke(input: unknown): Promise<unknown>;
}

export interface ProviderKeyField {
  key: "EXA_API_KEY" | "BAIDU_SEARCH_API_KEY";
  message: string;
}

export interface SearchBootstrapState {
  provider: SearchProvider;
  providerKeyField: ProviderKeyField | undefined;
  shouldAskSearchProvider: boolean;
  shouldAskProviderKey: boolean;
}

export interface AnswerQuestionResult {
  answer: string;
  normalizedType: QuestionType | undefined;
  prompt: string;
}
