# AgentFlow · 研发智能体工作流编排服务 UE 原型

高保真可交互前端 + 同源 BFF：无构建步骤，运行时依赖默认零、例外走准入清单（`docs/design/dependencies.md`）；Node 用于静态托管与 B1 API 透明转发。

## 运行

```bash
# 1) 先起 B1 后端（agent-flow-orchaster 的 dev 环境：./dev-env.sh start，orchaster :3101、UI :3001）
# 2) 再起原型
node server.js
# ➜ http://127.0.0.1:3000   （/ 重定向到工作流列表）
# ➜ /api/v1/*、/healthz 同源转发到 API_BASE（默认 http://127.0.0.1:3101）
```

也可指定端口：`PORT=8080 node server.js`。静态服务与 BFF 只监听 `127.0.0.1`；静态只服务 `pages/` 与 `assets/`。

## B1 同源接入

`CMP-bff`（`bff/`）只做透明转发，不做 DTO 映射、revision 缓存、重试或聚合：

- 路径：`/api/v1/*`、`/healthz`
- 配置：`API_BASE`（默认 `http://127.0.0.1:3101`）、`BFF_TIMEOUT_MS`（默认 10000）、`BFF_MAX_BODY`（默认 1 MiB）
- 单独运行：`PORT=3001 node bff/standalone.js`
- 当前状态：BFF 已就绪（`npm run test:bff` 20/20，含 SSE/raw 与文件图片 raw 流式）；Harness / Tool / Skill / Expert 四页及 Skill 专门页已直接消费 B1 DTO（读写 + `If-Match`）；工作流列表/编辑器经 `workflow/data` 消费 B3（`layout/viewport` 透传）；客户端节点详情、工作区注册与目录浏览页消费 B1 `API-41`、`API-63`–`API-70`；运行两页与运行队列页消费 B4；计划任务与触发器三页经 `schedule/data` 消费 B1 API-71–API-84（intent 原文、自动执行记录、立即执行）。运行文件与客户端工作区文件预览共用 `shared/file-preview`，支持代码语法高亮与行号、Markdown 代码块高亮、Mermaid 图（`REQ-0043`）与 PNG/JPEG/GIF/WebP/BMP/AVIF 图片（`REQ-0044`，经 `API-69`/`API-70` raw URL 直接加载）；文件头可下载当前完整文本/图片，非图片二进制与截断文本禁用（`REQ-0046`）。「工作区」已移入「运行与运营」，同组新增「运行队列」一级入口；两页缺省选第一个可用客户端节点（已绑定 client、已启用且在线），运行队列同时默认选该节点首个已登记工作区（`REQ-0048`）。旧的 4 个 MOCK 页面（效能看板、旧工作区两页、个人 Key 管理）仍默认关闭（导航隐藏 + 直达占位页），地址带 `?demo=1` 恢复（`REQ-0018`）；旧工作区 MOCK 导航入口已由 live 工作区替代（`REQ-0040`）。

## 目录结构

```
├─ server.js              零依赖静态服务器 + /api/v1、/healthz 同源挂载
├─ bff/                   CMP-bff：透明转发、超时/body 上限/502
├─ tests/bff/             BFF 契约单测（node --test，含 SSE/raw 流式）
├─ package.json           npm start / test / test:gate / test:bff / check:docs / check:deps / check:architecture / check:scenario-trace / docs:index
├─ assets/
│  ├─ css/main.css        设计系统：布局/组件/语义色/画布样式（全局唯一）
│  └─ js/
│     ├─ ui.js            DF.* 组件库：外壳导航、抽屉、弹窗（含 form/picker）、
│     │                   空态/表格/搜索框/字段/kv/Tabs/统计卡、Toast、状态标签、图标
│     ├─ mock-data.js     window.MOCK 全量模拟数据（效能看板/工作区/Key 三组页面的数据契约，默认关闭）
│     ├─ api.js           B1 客户端：传输、If-Match、错误解析；不映射 DTO
│     ├─ client-workspaces/  客户端工作区数据、路径校验、目录浏览视图
│     ├─ schedule/        计划任务数据、周期/时间模型、任务表单与立即执行
│     ├─ shared/          HTTP、Markdown、画布几何、文件预览（file-preview）等共享模块
│     └─ pages/           每个页面的逻辑 JS（node --check 可校验）
│                         └─ workspace-common.js  旧工作区列表/详情共用模块（window.WSC）
├─ pages/                 页面 HTML（每页一个文件，私有样式内联 <style>）
├─ tools/                 check-docs / gen-scenario-index / smoke-test / verify-m1-scenarios / verify-client-workspaces / verify-scheduled-tasks / verify-user-menu
├─ docs/                  五态文档：需求 / 计划 / 现行设计 / 工序 / 历史（入口 docs/README.md）
└─ reference/             原始参考资料 workflow_concept.pptx
```

## 页面清单

| 页面 | 文件 | 组件规格 |
|---|---|---|
| 工作流列表 | pages/workflow-list.html | docs/design/components/workflow-list/spec.md |
| 工作流编辑器 | pages/workflow-editor.html | docs/design/components/workflow-editor/spec.md |
| Skill 库 | pages/skills.html | docs/design/components/skills/spec.md |
| 专家管理 | pages/experts.html | docs/design/components/experts/spec.md |
| 客户端节点 / 详情 | pages/harnesses.html · pages/harness-detail.html | docs/design/components/harnesses/spec.md |
| 工具与集成 | pages/tools.html | docs/design/components/tools/spec.md |
| 运行实例 / 详情 | pages/instances.html · pages/instance-detail.html | docs/design/components/instances/spec.md |
| 运行队列 | pages/run-queue.html | docs/design/components/instances/spec.md |
| 计划任务 / 详情 | pages/scheduled-tasks.html · pages/scheduled-task-detail.html | docs/design/components/schedules/spec.md |
| 触发器 | pages/triggers.html | docs/design/components/schedules/spec.md |
| 效能看板 | pages/analytics.html | docs/design/components/analytics/spec.md |
| 工作区 / 目录浏览 | pages/client-workspaces.html · pages/client-workspace-explorer.html | docs/design/components/client-workspaces/spec.md |
| 旧工作区配置 / 详情（MOCK，隐藏） | pages/workspaces.html · pages/workspace-detail.html | docs/design/components/workspaces/spec.md |
| 个人 Key 管理 | pages/keys.html | docs/design/components/keys/spec.md |

## 原型说明

- B1 资产四页、Skill 专门页以及客户端节点详情与工作区两页的目标数据源是 `http://127.0.0.1:3101`，经 `CMP-bff` 同源访问；工作流两页的目标数据源是 B3 `http://127.0.0.1:3101` 的 `/api/v1/workflows*`，经 `workflow/data` 访问；以上 live-only 页面后端不可用即报错，不回落 MOCK。运行两页消费 B4。效能看板、旧工作区列表/详情、个人 Key 管理四个旧 MOCK 页仍来自 `assets/js/mock-data.js`（内存态，刷新即复位）；这四页默认关闭，直达显示占位页，`?demo=1` 恢复（开关只在本标签页有效，`?demo=0` 退出）。
- 页面 JS 一律调用 `DF.*` 公共组件拼装 UI；组件地图、依赖方向与数据所有权见 `docs/design/architecture.md`，每个组件的契约见对应规格的 `## 0 模块卡`。
- 门禁：`npm test`（语法 + oxlint 风格 + 五态文档 + 场景索引 + 依赖 + 架构 + 场景追溯 + BFF 单测 + Playwright 业务场景）；风格：`npm run check:style`（阈值与存量覆盖见 `.oxlintrc.json`）；`npm run test:gate` 为不含浏览器的快速门禁；BFF 单测：`npm run test:bff`；冒烟：`npm run test:smoke`（Playwright 20 页）；MOCK 页关闭与演示模式：`npm run test:mock-pages`（SCN-0020）；客户端节点/工作区场景：`npm run test:client-workspaces`（SCN-0028–0030）；计划任务/触发器：`npm run test:scheduled-tasks`（SCN-0032–0034）；业务场景：`npm run test:scenarios`（Playwright；场景/用例统计与分层见 `docs/design/scenarios/_index.md`，外部执行层为 SCN-0001 引擎、SCN-0012 BFF/真实 B1、SCN-0018/0019 工作流 fake B3）；运行节点观测：`npm run test:observability`（SCN-0021）；工作流：`npm run test:workflow`；真实 B1：`npm run test:b1-pages` / `npm run test:b1-writes`（需 BFF 与 B1 已启动；写验证会写删真实测试数据）；引擎：`npm run test:engine`（需 Playwright WebKit 与运行中的 `:3000`）。安装与命令见 `docs/design/dev-environment.md`。
- 文档入口与阅读顺序见 `docs/README.md`；M1 的 10 个页面组件已完成追溯与场景验证（工作流旧场景已归档，由 `REQ-0016/0017` / `SCN-0018/0019` 取代）；B1 接入见 `REQ-0012` / `SCN-0012` / `CMP-bff`，Skill 专门页见 `REQ-0014` / `SCN-0014` / `SCN-0015`，工作流 live 见 `REQ-0016` / `REQ-0017`，运行节点文件/执行会话见 `REQ-0022` / `SCN-0021`，执行会话概览与筛选见 `REQ-0023`，执行中确认点见 `REQ-0026` / `SCN-0022`，资产删除后的运行快照见 `REQ-0027` / `SCN-0004`，客户端节点与工作区见 `REQ-0040` / `REQ-0041` / `SCN-0028`–`SCN-0030`，同工作区多运行排队见 `REQ-0042` / `SCN-0004`，工作区运行队列见 `REQ-0045` / `SCN-0031`，运行与运营下的工作区与运行队列入口见 `REQ-0048` / `SCN-0035`，文件预览代码高亮/行号/Mermaid 见 `REQ-0043` / `SCN-0021` / `SCN-0029`，图片预览见 `REQ-0044` / `SCN-0021` / `SCN-0029`，文件预览下载见 `REQ-0046` / `SCN-0021` / `SCN-0029`，计划任务与定时触发器见 `REQ-0047` / `SCN-0032`–`SCN-0034`；均已 `delivered`。
