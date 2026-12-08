# marketing-knowledge-ui

基于本地 Claude Agent SDK 构建的营销知识库 AI 问答与后台管控平台，支持 Obsidian `marketing-knowledge` 知识库、CodeGraph 源码与 Kylin 线上数据查询，提供企业微信扫码登录、每日限额管控、问答审计与一键沉淀到 Wiki。

## 安全隔离设计

- **只读工具白名单**：仅放行 `Read` / `Glob` / `Grep`（开启 CodeGraph 模式时额外放行 `mcp__codegraph__*`）。
- **显式禁用危险工具**：`Edit`、`Write`、`Bash`、`PowerShell`、`WebFetch`、`WebSearch`、`Agent` 及 `mcp__kylin__*` 全部禁用。
- **路径越界拦截**：通过 `canUseTool` 钩子限制文件读取仅在知识库目录和 CodeGraph 源码目录内。
- **提示词覆盖**：自动覆盖 `CLAUDE.md` 中“查完源码后归档到 `wiki/traces/` 和更新 `index.md`”的写入指令。

## 启动方式

```bash
npm install
npm start
```

启动后浏览器打开：`http://localhost:3456`

局域网同事可访问：`http://<你的内网IP>:3456`

## 可选环境变量

参考 `.env.example`，可按需设置 `PORT`、`KB_DIR`、`CODEGRAPH_JS`、`CODEGRAPH_PROJECT_ROOT`、`MAX_TURNS`、`MAX_BUDGET_USD`。
