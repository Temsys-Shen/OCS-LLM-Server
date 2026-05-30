# OCS LLM Server

一个给OCS网课助手使用的本地题库服务。

它通过OpenAI兼容接口调用大模型，把OCS发来的题目转换成模型请求，再把答案按OCS要求的格式返回。

当前版本特性：

- 基于Node.js和TypeScript运行
- 首次启动自动询问 `OPENAI_BASE_URL`、`OPENAI_API_KEY`、`OPENAI_MODEL`
- 首次启动自动选择搜索提供商，支持 `duckduckgo`、`exa`、`baidu`
- 自动写入 `.env`
- 提供 `/health`和 `/search`接口
- 启动时自动输出可直接粘贴到OCS的题库配置
- 终端实时输出结构化搜题日志、答题结果和报错信息

## 目录说明

```text
.
├── package.json
├── tsconfig.json
├── tsconfig.build.json
├── .env.example
├── src
│   ├── server.ts
│   ├── llm.ts
│   └── ocs-config.ts
└── test
    ├── llm.ts
    └── server.ts
```

## 环境要求

- Node.js26或更高版本
- OpenAI兼容API

## 安装依赖

在项目目录执行：

```bash
npm install
```

开发过程中可以使用：

```bash
npm run typecheck
npm run build
```

## 启动服务

```bash
npm start
```

`npm start`会直接执行`src/server.ts`。

### 首次启动会发生什么

如果当前目录没有 `.env`，或者 `.env`里缺少必要配置，启动时会在终端询问：

- `OPENAI_BASE_URL`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `SEARCH_PROVIDER`
- 如果选择 `exa`，会继续询问 `EXA_API_KEY`
- 如果选择 `baidu`，会继续询问 `BAIDU_SEARCH_API_KEY`
- 如果选择 `duckduckgo`，不需要输入搜索API Key

填写完成后会自动写入 `.env`。

默认还会写入：

```env
HOST=0.0.0.0
PORT=5050
```

## 当前配置文件

项目使用根目录下的 `.env`。

字段说明：

```env
HOST=0.0.0.0
PORT=5050
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-4o-mini
SEARCH_PROVIDER=duckduckgo
EXA_API_KEY=
BAIDU_SEARCH_API_KEY=
```

- `HOST`
  - 默认是 `0.0.0.0`
  - 表示局域网也可以访问
- `PORT`
  - 默认是 `5050`
- `OPENAI_BASE_URL`
  - 你的OpenAI兼容接口地址
- `OPENAI_API_KEY`
  - 你的接口密钥
- `OPENAI_MODEL`
  - 你的模型名称
- `SEARCH_PROVIDER`
  - 搜索提供商，可选 `duckduckgo`、`exa`、`baidu`
  - 默认是 `duckduckgo`
- `EXA_API_KEY`
  - 选择 `SEARCH_PROVIDER=exa`时必填
- `BAIDU_SEARCH_API_KEY`
  - 选择 `SEARCH_PROVIDER=baidu`时必填

## 搜索Agent

服务会先让搜索Agent生成短查询，再调用配置的搜索提供商，最后把搜索证据交给模型答题。

当前搜索策略：

- 每道题最多搜索2轮
- 第1轮根据题干和选项生成查询
- 如果第1轮没有有效结果，会生成第2轮查询
- 搜索成功时，模型会优先根据搜索证据答题
- 搜索失败时，服务会继续用纯LLM答题，并在日志中输出 `search_failed_fallback_to_llm`

### DuckDuckGo

`duckduckgo`不需要API Key。服务默认通过MCP启动搜索工具：

```text
uvx duckduckgo-mcp-server
```

因此本机需要能执行 `uvx`。

### Exa

`exa`通过 `https://api.exa.ai/search`搜索，需要配置：

```env
SEARCH_PROVIDER=exa
EXA_API_KEY=your-exa-api-key
```

### 百度

`baidu`通过千帆百度搜索接口搜索，需要配置：

```env
SEARCH_PROVIDER=baidu
BAIDU_SEARCH_API_KEY=your-baidu-search-api-key
```

## 启动成功后的表现

启动成功后终端会输出：

- 服务监听地址
- 健康检查地址
- 当前模型信息
- `localhost`版本的OCS题库配置
- 局域网版本的OCS题库配置

例如：

```text
监听地址: http://0.0.0.0:5050
健康检查: http://localhost:5050/health
```

## 如何查看日志

前台运行时，当前终端里的内容就是日志。

当OCS发起搜题请求时，你会看到类似输出：

```json
{"level":30,"msg":"received search request","method":"POST","type":"single","title":"1+1=?","options":"A.1 B.2 C.3"}
{"level":30,"msg":"question answered","type":"single","answer":"B","durationMs":832}
```

如果请求参数错误或模型返回格式不符合要求，会看到：

```json
{"level":40,"msg":"invalid search request","method":"POST","path":"/search","error":"请求缺少title字段。"}
{"level":50,"msg":"question answer failed","type":"multiple","title":"测试题","error":"多选题答案必须是A#C#D这种格式，实际为: 答案是A、C"}
```

## 如何停止服务

如果你是前台运行：

```bash
Ctrl + C
```

停止时终端会输出：

```text
收到SIGINT，正在停止服务...
服务已停止。
```

## 如何验证服务是否正常

### 方法1：访问健康检查接口

浏览器打开：

[http://localhost:5050/health](http://localhost:5050/health)

或者命令行执行：

```bash
curl http://localhost:5050/health
```

正常返回：

```json
{"code":1,"msg":"ok"}
```

### 方法2：手动测试搜题接口

```bash
curl -X POST http://localhost:5050/search \
  -H "Content-Type: application/json" \
  -d '{
    "title": "1+1=?",
    "options": "A.1\nB.2\nC.3\nD.4",
    "type": "single"
  }'
```

成功时返回类似：

```json
{
  "code": 1,
  "question": "1+1=?",
  "answer": "B"
}
```

## OCS接入方法

启动成功后，终端会自动打印一段完整题库配置。

你可以直接复制其中一个版本到OCS题库配置中：

- `localhost`版本
  - 适合同一台机器上的浏览器直接访问本服务
- 局域网版本
  - 适合其他设备访问你这台机器上的服务

当前默认格式如下：

```json
[
  {
    "name": "本地LLM题库",
    "url": "http://localhost:5050/search",
    "method": "post",
    "contentType": "json",
    "type": "GM_xmlhttpRequest",
    "headers": {
      "Content-Type": "application/json"
    },
    "data": {
      "title": "${title}",
      "options": "${options}",
      "type": "${type}"
    },
    "handler": "return (res) => res.code === 1 ? [undefined, res.answer] : [res.msg, undefined]"
  }
]
```

## 接口说明

### `GET /health`

用于检查服务是否启动成功。

响应：

```json
{
  "code": 1,
  "msg": "ok"
}
```

### `GET /search`

用于浏览器地址栏或手动调试。

查询参数：

- `title`
- `options`
- `type`

### `POST /search`

这是OCS主要调用的接口。

请求体：

```json
{
  "title": "题目内容",
  "options": "A. xxx\nB. xxx\nC. xxx\nD. xxx",
  "type": "single"
}
```

响应成功：

```json
{
  "code": 1,
  "question": "题目内容",
  "answer": "B"
}
```

响应失败：

```json
{
  "code": 0,
  "msg": "错误信息"
}
```

## 支持的题型

- `single`
  - 单选题
  - 模型必须只返回一个大写字母，例如 `A`
- `multiple`
  - 多选题
  - 模型必须返回 `A#C#D`这种格式
- `judgement`
  - 判断题
  - 模型必须只返回 `正确`或 `错误`
- `completion`
  - 填空题
  - 多个空时使用 `#`分隔

如果模型返回格式不符合要求，服务会直接报错，不会静默修正。

## 运行测试

```bash
npm test
```

当前测试覆盖了：

- 提示词构造
- 答案格式校验
- 搜索Agent查询和证据格式
- 搜索失败后纯LLM兜底
- 搜索提供商环境变量校验
- `GET /health`
- `POST /search`缺少 `title`时报错
- `POST /search`正常返回答案
