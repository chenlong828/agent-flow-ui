---
layer: design
module: global
status: current
updated: 2026-12-26
---

# 开发环境

本文记录本机开发、运行与验证 AgentFlow 所需的环境事实。架构和数据边界见[系统架构](architecture.md)，测试原则见[验证方法](debugging-and-testing.md)，环境类问题的成因记录在[坑档案](../history/pitfalls.md)。

## 1. 本地运行

- 本项目是原生 HTML / CSS / JavaScript 前端与同源 BFF，无构建步骤。页面运行不需要安装 npm 依赖。
- `server.js` 默认监听 `127.0.0.1:3000`，根路径重定向到 `/pages/workflow-list.html`；同时挂载 `bff/`，把 `/api/v1/*` 和 `/healthz` 转发到 `API_BASE`。
- 运行需要可用的 AgentFlow 编排服务，默认 `http://127.0.0.1:3101`。同机通常在 `agent-flow-orchaster` 仓库执行 `./dev-env.sh start`，它使用 `:3101`（编排服务）、`:3001`（其 UI）和 `:17891`（client）；本项目的开发服务器使用 `:3000`。
- 启动：
  ```bash
  node server.js                 # 或 npm start
  PORT=8080 node server.js       # 换端口
  API_BASE=http://127.0.0.1:3101 node server.js
  ```
- `BFF_TIMEOUT_MS` 默认 10000；`BFF_MAX_BODY` 默认 25 MiB；专家/Skill 整包导入的允许体积更大。BFF 也可独立运行：`PORT=3001 node bff/standalone.js`。
- 存活检查：
  ```bash
  curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/pages/workflow-list.html
  curl -s http://127.0.0.1:3000/healthz
  ```
- 运行时第三方依赖的准入和自托管位置见[依赖准入](dependencies.md)。`npm install` / `npm ci` 只用于安装 `oxlint` 等开发工具。

## 2. 网络代理

- 本机默认直连。`127.0.0.1:2080` 提供本地 SOCKS5 代理，可访问部分直连受限的站点；命令前加 `ALL_PROXY=socks5h://127.0.0.1:2080 <命令>` 即可让 DNS 也走代理。
- 下载 Playwright 浏览器构建包等外网资源时，如果直连或镜像失败，可通过这个代理重试。浏览器和测试依赖不要长期放在 `/tmp`：macOS 会清理过期文件，应放在持久缓存目录。

## 3. Playwright 与 WebKit

浏览器自动化是引擎层验证的基础设施。项目不使用 jsdom；纯逻辑用 Node 内置的 `node:test`，DOM、网络和视觉行为用 Playwright WebKit。

### 3.1 安装位置与约定

- **库**：`~/.cache/playwright-libs/1.49.1/node_modules/playwright-core`。
- **浏览器**：`~/Library/Caches/ms-playwright/webkit-2104/`（macOS；Linux 使用 `~/.cache/ms-playwright`）。库的 `browsers.json` 决定配套构建号，升级库时要同步升级对应浏览器。
- **解析**：脚本统一使用 `tools/playwright.js` 的 `loadPlaywright()`，顺序为 `PLAYWRIGHT_MODULE` → 上述本机缓存 → 普通模块解析。不要依赖 `NODE_PATH`。
- 浏览器安装在共享缓存中，无需设置 `PLAYWRIGHT_BROWSERS_PATH`；`playwright-core` 应安装在持久目录，不要放在 `/tmp`。

### 3.2 安装步骤

1. 安装 Playwright 库：
   ```bash
   mkdir -p ~/.cache/playwright-libs/1.49.1
   npm_config_cache=/tmp/afdev-npm-cache \
     npm install --prefix ~/.cache/playwright-libs/1.49.1 playwright-core@1.49.1
   ```
2. 获取匹配的 WebKit 构建。`playwright-core@1.49.1` 对应 WebKit 构建 2104。若下载受阻，通过本机代理下载后解压到浏览器缓存：
   ```bash
   curl -x socks5h://127.0.0.1:2080 -L -o /tmp/webkit-2104.zip \
     "https://cdn.playwright.dev/dbazure/download/playwright/builds/webkit/2104/webkit-mac-15-arm64.zip"
   ```
   升级 Playwright 时以实际报错中的构建号和平台包名为准。
3. 解压并补齐安装标记：
   ```bash
   mkdir -p ~/Library/Caches/ms-playwright/webkit-2104
   unzip -q /tmp/webkit-2104.zip -d ~/Library/Caches/ms-playwright/webkit-2104
   touch ~/Library/Caches/ms-playwright/webkit-2104/INSTALLATION_COMPLETE
   ```
4. 运行需要真实浏览器、连接当前服务的脚本：
   ```bash
   PLAYWRIGHT_MODULE=$HOME/.cache/playwright-libs/1.49.1/node_modules/playwright-core \
     BASE_URL=http://127.0.0.1:3000 node tools/verify-user-menu.js
   ```

### 3.3 能做什么、不能做什么

- 能做：真实 WebKit 渲染、元素尺寸与位置、层叠与遮挡、坐标与拖拽、截图、localStorage 持久化、`pageerror` 运行时错误和网络请求断言。
- 已知局限：
  - 无头 Chrome 在本机启动失败，自动化统一使用 WebKit。
  - WebKit 2104 对 CSS `zoom` 的支持不完整。缩放场景下的坐标要使用真实视觉坐标，拖拽验证应使用页面内程序化事件（见[验证方法](debugging-and-testing.md)第 4 节）。
  - Playwright WebKit 不等于真实 Safari；Safari 独有行为和视觉细节需要人工确认。

### 3.4 场景与页面 runner

- 常规自动化使用 `npm test`；只跑快速门禁用 `npm run test:gate`。浏览器测试需先准备 §3.2 的 Playwright。
- 场景 runner 使用 Playwright WebKit，在 `127.0.0.1:0` 启动临时静态服务，通过 `page.route` 注入可控的 fake API；每个场景使用独立页面，结束后关闭浏览器和静态服务。它不依赖 `:3000` 上的长期服务。
- 常用命令：
  ```bash
  npm run test:smoke              # 全站页面结构与运行时错误
  npm run test:scenarios          # 业务场景；可传 SCN ID 单独运行
  npm run test:observability      # 运行节点文件与会话
  npm run test:workflow           # 工作流纯逻辑、列表和编辑器
  npm run test:client-workspaces  # 客户端节点与工作区
  npm run test:scheduled-tasks    # 预定义任务、触发器与绑定
  ```
- 单个场景：`node tools/verify-m1-scenarios.js SCN-0007`。
- Skill 正文渲染：`npm run test:skill-render`，用真实 WebKit 和 vendor 构建验证只读渲染、代码高亮与原始 HTML 不执行。
- 需要真实浏览器的引擎层脚本（需先运行 `server.js` 并启动后端）：
  ```bash
  PLAYWRIGHT_MODULE=$HOME/.cache/playwright-libs/1.49.1/node_modules/playwright-core \
    BASE_URL=http://127.0.0.1:3000 node tools/verify-skill-page-engine.js
  ```
- 所有场景及执行层见[场景索引](scenarios/_index.md)。

### 3.5 真实后端页面验证

- 前置：`API_BASE` 指向的 AgentFlow 服务已启动，`node server.js` 在 `127.0.0.1:3000` 运行。
- 读验证：`npm run test:b1-pages`；只读取页面与列表，不写库。
- 写验证：`npm run test:b1-writes`；创建测试资产后经 BFF 更新、启停并删除，失败时清理残留。**会写并删除真实后端数据，运行前确认目标环境。**
- 两个命令都不纳入 `npm test`，避免依赖外部服务。

## 4. Safari 手工调试

- Safari 远程自动化需要 `sudo safaridriver --enable`；未开启时连接会被拒绝。项目当前以 Playwright WebKit 自动化为主，Safari 真机行为另行人工确认。
- 页面出现白屏、样式错乱或点了无反应时，先强制刷新（`Command + Option + R`），再记录控制台报错（`Option + Command + C`）；随后用同源 Playwright WebKit 复现同一路径。Safari 的「开发」菜单可附加 Web 检查器进行断点和网络查看。

## 5. JavaScriptCore 语法冒烟

系统自带 JavaScriptCore 命令行解释器：

```text
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
```

它可用于在不启动浏览器的情况下检查浏览器端 JavaScript 的语法兼容性。把文件交给它执行后，遇到 `ReferenceError: Can't find variable: DF / window / document` 属于预期噪声，说明语法已解析；它无法验证 DOM 绑定、布局或行为。

## 6. 代码风格门禁

- 首次使用：`npm ci` 安装 `oxlint@1.90.0`；页面运行时仍不需要第三方依赖。
- 命令：`npm run check:style`，配置在 `.oxlintrc.json`；`npm test` / `npm run test:gate` 已包含。
- 规则包含文件、函数、参数、嵌套和复杂度限制，并对少量存量文件写明 overrides；新增或修改代码不应扩大覆盖。`package.json` 的未登记依赖由 `check:deps` 拦截。
- 完整阈值和准入规则见[依赖准入](dependencies.md)与 `.oxlintrc.json`。

## 7. 相关文档

- [验证方法](debugging-and-testing.md)
- [系统架构](architecture.md)
- [坑档案](../history/pitfalls.md)
