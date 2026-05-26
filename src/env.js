import { cleanEnv, port, str, url } from "envalid";

function throwOnEnvError({ errors }) {
  const messages = Object.entries(errors).map(([key, error]) => `${key}: ${error.message}`);

  if (messages.length > 0) {
    throw new Error(`环境变量校验失败: ${messages.join("; ")}`);
  }
}

export function validateEnv(environment) {
  return cleanEnv(
    environment,
    {
      HOST: str({ default: "0.0.0.0" }),
      PORT: port({ default: 5050 }),
      OPENAI_BASE_URL: url(),
      OPENAI_API_KEY: str(),
      OPENAI_MODEL: str()
    },
    {
      reporter: throwOnEnvError
    }
  );
}
