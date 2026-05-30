import os from "node:os";
import { logger } from "./logger.ts";

function getLocalIPv4Addresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];

  for (const items of Object.values(interfaces)) {
    for (const item of items ?? []) {
      if (item.family === "IPv4" && !item.internal) {
        addresses.push(item.address);
      }
    }
  }

  return addresses;
}

export interface AnswererWrapper {
  name: string;
  url: string;
  method: "post";
  contentType: "json";
  type: "GM_xmlhttpRequest";
  headers: {
    "Content-Type": "application/json";
  };
  data: {
    title: "${title}";
    options: "${options}";
    type: "${type}";
  };
  handler: string;
}

export function createAnswererWrapper(url: string): AnswererWrapper[] {
  return [
    {
      name: "本地LLM题库",
      url,
      method: "post",
      contentType: "json",
      type: "GM_xmlhttpRequest",
      headers: {
        "Content-Type": "application/json"
      },
      data: {
        title: "${title}",
        options: "${options}",
        type: "${type}"
      },
      handler:
        "return (res) => res.code === 1 ? [undefined, res.answer] : [res.msg, undefined]"
    }
  ];
}

export function getStartupConfigs({ port }: { port: number }): {
  localhostUrl: string;
  lanUrls: string[];
} {
  const lanIps = getLocalIPv4Addresses();
  const localhostUrl = `http://localhost:${port}/search`;
  const lanUrls = lanIps.map((ip) => `http://${ip}:${port}/search`);

  return {
    localhostUrl,
    lanUrls
  };
}

export function printStartupSummary({
  host,
  port,
  model,
  baseURL
}: {
  host: string;
  port: number;
  model: string;
  baseURL: string;
}): void {
  const { localhostUrl, lanUrls } = getStartupConfigs({ port });
  const activeLanUrl = lanUrls[0];

  logger.info(
    {
      host,
      port,
      healthUrl: `http://localhost:${port}/health`,
      model,
      baseURL
    },
    "OCS本地LLM题库服务已启动"
  );

  process.stdout.write("\n可用题库配置\n");
  process.stdout.write("----------------------------------------\n");
  process.stdout.write("localhost版本:\n");
  process.stdout.write(`${JSON.stringify(createAnswererWrapper(localhostUrl), null, 2)}\n`);

  if (activeLanUrl) {
    process.stdout.write("\n局域网版本:\n");
    process.stdout.write(`${JSON.stringify(createAnswererWrapper(activeLanUrl), null, 2)}\n`);
  } else {
    logger.info("未检测到可用的局域网IPv4地址，暂未输出局域网版本。");
  }
}
