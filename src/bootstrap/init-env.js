import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import prompts from "prompts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..", "..");
const envPath = path.join(projectRoot, ".env");

const requiredFields = [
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

const searchProviderChoices = [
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
];

const defaultFields = {
  HOST: "0.0.0.0",
  PORT: "5050",
  SEARCH_PROVIDER: "duckduckgo"
};

const managedEnvKeys = [
  "HOST",
  "PORT",
  "OPENAI_BASE_URL",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "SEARCH_PROVIDER",
  "EXA_API_KEY",
  "BAIDU_SEARCH_API_KEY"
];

function getRuntimeEnvOverrides() {
  return Object.fromEntries(
    managedEnvKeys
      .filter((key) => typeof process.env[key] === "string" && process.env[key].trim() !== "")
      .map((key) => [key, process.env[key].trim()])
  );
}

export function resolveSearchBootstrap({ currentEnv, runtimeEnv }) {
  const shouldAskSearchProvider =
    !("SEARCH_PROVIDER" in currentEnv) && !("SEARCH_PROVIDER" in runtimeEnv);
  const provider =
    runtimeEnv.SEARCH_PROVIDER ||
    currentEnv.SEARCH_PROVIDER ||
    defaultFields.SEARCH_PROVIDER;
  const providerKeyFields = {
    exa: {
      key: "EXA_API_KEY",
      message: "请输入Exa API Key"
    },
    baidu: {
      key: "BAIDU_SEARCH_API_KEY",
      message: "请输入百度搜索API Key"
    }
  };
  const providerKeyField = providerKeyFields[provider];
  const shouldAskProviderKey =
    Boolean(providerKeyField) &&
    !(providerKeyField.key in runtimeEnv) &&
    (typeof currentEnv[providerKeyField.key] !== "string" ||
      currentEnv[providerKeyField.key].trim() === "");

  return {
    provider,
    providerKeyField,
    shouldAskSearchProvider,
    shouldAskProviderKey
  };
}

async function readEnvFile() {
  try {
    const raw = await fs.readFile(envPath, "utf8");
    return dotenv.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") {
      return {};
    }

    throw error;
  }
}

function stringifyEnv(envObject) {
  return `${Object.entries(envObject)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n")}\n`;
}

export async function ensureEnvFile() {
  const currentEnv = await readEnvFile();
  const runtimeEnv = getRuntimeEnvOverrides();
  const mergedEnv = {
    ...defaultFields,
    ...currentEnv,
    ...runtimeEnv
  };

  const missingFields = requiredFields.filter(({ key }) => {
    const value = mergedEnv[key];
    return typeof value !== "string" || value.trim() === "";
  });

  if (missingFields.length > 0) {
    const questions = missingFields.map(({ key, message, initial }) => ({
      type: "text",
      name: key,
      message,
      initial,
      validate: (value) => {
        if (typeof value !== "string" || value.trim() === "") {
          return `${key}不能为空`;
        }

        return true;
      }
    }));

    const answers = await prompts(questions, {
      onCancel: () => {
        throw new Error("初始化已取消，服务未启动。");
      }
    });

    for (const { key } of missingFields) {
      mergedEnv[key] = answers[key].trim();
    }

    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
    console.log(`已写入配置文件: ${envPath}`);
  }

  let searchBootstrap = resolveSearchBootstrap({
    currentEnv,
    runtimeEnv
  });

  if (searchBootstrap.shouldAskSearchProvider) {
    const answer = await prompts(
      {
        type: "select",
        name: "SEARCH_PROVIDER",
        message: "请选择搜索提供商",
        choices: searchProviderChoices,
        initial: 0
      },
      {
        onCancel: () => {
          throw new Error("初始化已取消，服务未启动。");
        }
      }
    );

    mergedEnv.SEARCH_PROVIDER = answer.SEARCH_PROVIDER;
    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
    console.log(`已写入配置文件: ${envPath}`);
    searchBootstrap = resolveSearchBootstrap({
      currentEnv: mergedEnv,
      runtimeEnv
    });
  }

  const providerKeyField = searchBootstrap.providerKeyField;

  if (searchBootstrap.shouldAskProviderKey) {
    const answer = await prompts(
      {
        type: "text",
        name: providerKeyField.key,
        message: providerKeyField.message,
        validate: (input) => {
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
    );

    mergedEnv[providerKeyField.key] = answer[providerKeyField.key].trim();
    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
    console.log(`已写入配置文件: ${envPath}`);
  }

  if (
    (!("HOST" in currentEnv) && !("HOST" in runtimeEnv)) ||
    (!("PORT" in currentEnv) && !("PORT" in runtimeEnv)) ||
    (!("SEARCH_PROVIDER" in currentEnv) && !("SEARCH_PROVIDER" in runtimeEnv))
  ) {
    await fs.writeFile(envPath, stringifyEnv(mergedEnv), "utf8");
  }

  for (const [key, value] of Object.entries(mergedEnv)) {
    process.env[key] = value;
  }

  return {
    envPath,
    values: mergedEnv
  };
}
