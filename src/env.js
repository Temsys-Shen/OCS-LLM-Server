import { cleanEnv, makeValidator, port, str, url } from "envalid";

function throwOnEnvError({ errors }) {
  const messages = Object.entries(errors).map(([key, error]) => `${key}: ${error.message}`);

  if (messages.length > 0) {
    throw new Error(`环境变量校验失败: ${messages.join("; ")}`);
  }
}

export function validateEnv(environment) {
  const searchProvider = makeValidator((value) => {
    if (["exa", "baidu", "duckduckgo"].includes(value)) {
      return value;
    }

    throw new Error("必须是exa、baidu、duckduckgo之一");
  });

  const env = cleanEnv(
    environment,
    {
      HOST: str({ default: "0.0.0.0" }),
      PORT: port({ default: 5050 }),
      OPENAI_BASE_URL: url(),
      OPENAI_API_KEY: str(),
      OPENAI_MODEL: str(),
      SEARCH_PROVIDER: searchProvider({ default: "duckduckgo" }),
      EXA_API_KEY: str({ default: "" }),
      BAIDU_SEARCH_API_KEY: str({ default: "" })
    },
    {
      reporter: throwOnEnvError
    }
  );

  if (env.SEARCH_PROVIDER === "exa" && env.EXA_API_KEY.trim() === "") {
    throw new Error("环境变量校验失败: EXA_API_KEY: SEARCH_PROVIDER=exa时不能为空");
  }

  if (env.SEARCH_PROVIDER === "baidu" && env.BAIDU_SEARCH_API_KEY.trim() === "") {
    throw new Error("环境变量校验失败: BAIDU_SEARCH_API_KEY: SEARCH_PROVIDER=baidu时不能为空");
  }

  return env;
}
