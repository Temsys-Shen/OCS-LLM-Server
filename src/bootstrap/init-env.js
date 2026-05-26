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

const defaultFields = {
  HOST: "0.0.0.0",
  PORT: "5050"
};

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
  const mergedEnv = {
    ...defaultFields,
    ...currentEnv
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
  } else if (!("HOST" in currentEnv) || !("PORT" in currentEnv)) {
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
