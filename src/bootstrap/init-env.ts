import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import prompts from "prompts";
import type {
  ProviderKeyField,
  SearchBootstrapState,
  SearchProvider
} from "../types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const envPath = path.join(projectRoot, ".env");

type ManagedEnvKey =
  | "HOST"
  | "PORT"
  | "OPENAI_BASE_URL"
  | "OPENAI_API_KEY"
  | "OPENAI_MODEL"
  | "SEARCH_PROVIDER"
  | "EXA_API_KEY"
  | "BAIDU_SEARCH_API_KEY";

type EnvValues = Partial<Record<ManagedEnvKey, string>>;

const requiredFields: Array<{
  key: "OPENAI_BASE_URL" | "OPENAI_API_KEY" | "OPENAI_MODEL";
  message: string;
  initial: string | undefined;
}> = [
  {
    key: "OPENAI_BASE_URL",
    message: "请输入OpenAI兼容接口的Base URL",
    initial: "https://api.openai.com/v1"
  },
  {
    key: "OPENAI_API_KEY",
    message: "请输入OpenAI兼容接口的API Key",
    initial: undefined
  },
  {
    key: "OPENAI_MODEL",
    message: "请输入模型名称",
    initial: "gpt-4o-mini"
  }
];

const searchProviderChoices: Array<{
  title: string;
  value: SearchProvider;
  description: string;
}> = [
  {
    title: "DuckDuckGo",
    value: "duckduckgo",
    description: "无需API Key，默认通过MCP服务搜索。"
  },
  {
    title: "Exa",
    value: "exa",
    description: "需要EXA_API_KEY。"
  },
  {
    title: "百度",
    value: "baidu",
    description: "需要BAIDU_SEARCH_API_KEY。"
  }
] as const;

const defaultFields: EnvValues = {
  HOST: "0.0.0.0",
  PORT: "5050",
  SEARCH_PROVIDER: "duckduckgo"
};

const managedEnvKeys: ManagedEnvKey[] = [
  "HOST",
  "PORT",
  "OPENAI_BASE_URL",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "SEARCH_PROVIDER",
  "EXA_API_KEY",
  "BAIDU_SEARCH_API_KEY"
];

function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error;
}

function getRuntimeEnvOverrides(): EnvValues {
  return Object.fromEntries(
    managedEnvKeys
      .filter((key) => {
        const value = process.env[key];
        return typeof value === "string" && value.trim() !== "";
      })
      .map((key) => [key, process.env[key]!.trim()])
  ) as EnvValues;
}

function getEnvValue(env: EnvValues, key: ManagedEnvKey): string | undefined {
  const value = env[key];
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function resolveSearchBootstrap({
  currentEnv,
  runtimeEnv
}: {
  currentEnv: EnvValues;
  runtimeEnv: EnvValues;
}): SearchBootstrapState {
  const shouldAskSearchProvider =
    !getEnvValue(currentEnv, "SEARCH_PROVIDER") &&
    !getEnvValue(runtimeEnv, "SEARCH_PROVIDER");
  const provider = (
    getEnvValue(runtimeEnv, "SEARCH_PROVIDER") ??
    getEnvValue(currentEnv, "SEARCH_PROVIDER") ??
    "duckduckgo"
  ) as SearchProvider;
  const providerKeyFields: Record<"exa" | "baidu", ProviderKeyField> = {
    exa: {
      key: "EXA_API_KEY",
      message: "请输入Exa API Key"
    },
    baidu: {
      key: "BAIDU_SEARCH_API_KEY",
      message: "请输入百度搜索API Key"
    }
  };
  const providerKeyField =
    provider === "duckduckgo" ? undefined : providerKeyFields[provider];
  const shouldAskProviderKey =
    Boolean(providerKeyField) &&
    !getEnvValue(runtimeEnv, providerKeyField?.key ?? "EXA_API_KEY") &&
    !getEnvValue(currentEnv, providerKeyField?.key ?? "EXA_API_KEY");

  return {
    provider,
    providerKeyField,
    shouldAskSearchProvider,
    shouldAskProviderKey
  };
}

async function readEnvFile(): Promise<EnvValues> {
  try {
    const raw = await fs.readFile(envPath, "utf8");
    return dotenv.parse(raw) as EnvValues;
  } catch (error) {
    if (isErrnoException(error) && error.code === "ENOENT") {
      return {};
    }

    throw error;
  }
}

function stringifyEnv(envObject: EnvValues): string {
  return `${Object.entries(envObject)
    .filter(([, value]) => typeof value === "string" && value.trim() !== "")
    .map(([key, value]) => `${key}=${value}`)
    .join("\n")}\n`;
}

function getRequiredAnswer(
  answers: Record<string, string | undefined>,
  key: string
): string {
  const value = answers[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${key}不能为空`);
  }

  return value.trim();
}

export async function ensureEnvFile(): Promise<void> {
  const currentEnv = await readEnvFile();
  const runtimeEnv = getRuntimeEnvOverrides();
  const mergedEnv: EnvValues = {
    ...defaultFields,
    ...currentEnv,
    ...runtimeEnv
  };

  const missingFields = requiredFields.filter(({ key }) => {
    return typeof mergedEnv[key] !== "string" || mergedEnv[key]!.trim() === "";
  });

  if (missingFields.length > 0) {
    const questions = missingFields.map(({ key, message, initial }) => ({
      type: "text" as const,
      name: key,
      message,
      initial,
      validate: (value: string) => {
        if (typeof value !== "string" || value.trim() === "") {
          return `${key}不能为空`;
        }

        return true;
      }
    }));

    const answers = (await prompts(questions, {
      onCancel: () => {
        throw new Error("初始化已取消，服务未启动。");
      }
    })) as Record<string, string | undefined>;

    for (const { key } of missingFields) {
      mergedEnv[key] = getRequiredAnswer(answers, key);
    }

    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
    console.log(`已写入配置文件: ${envPath}`);
  }

  let searchBootstrap = resolveSearchBootstrap({
    currentEnv,
    runtimeEnv
  });

  if (searchBootstrap.shouldAskSearchProvider) {
    const answer = (await prompts(
      {
        type: "select" as const,
        name: "SEARCH_PROVIDER",
        message: "请选择搜索提供商",
        choices: [...searchProviderChoices],
        initial: 0
      },
      {
        onCancel: () => {
          throw new Error("初始化已取消，服务未启动。");
        }
      }
    )) as Record<string, string | undefined>;

    mergedEnv.SEARCH_PROVIDER = getRequiredAnswer(answer, "SEARCH_PROVIDER");
    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
    console.log(`已写入配置文件: ${envPath}`);
    searchBootstrap = resolveSearchBootstrap({
      currentEnv: mergedEnv,
      runtimeEnv
    });
  }

  const providerKeyField = searchBootstrap.providerKeyField;

  if (searchBootstrap.shouldAskProviderKey && providerKeyField) {
    const answer = (await prompts(
      {
        type: "text" as const,
        name: providerKeyField.key,
        message: providerKeyField.message,
        validate: (input: string) => {
          if (typeof input !== "string" || input.trim() === "") {
            return `${providerKeyField.key}不能为空`;
          }

          return true;
        }
      },
      {
        onCancel: () => {
          throw new Error("初始化已取消，服务未启动。");
        }
      }
    )) as Record<string, string | undefined>;

    mergedEnv[providerKeyField.key] = getRequiredAnswer(answer, providerKeyField.key);
    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
    console.log(`已写入配置文件: ${envPath}`);
  }
}
