---
layer: design
module: global
status: current
updated: 2026-12-26
---

# 系统架构

本文描述 AgentFlow 前端与同源 BFF 的现行结构、组件边界和数据归属。产品定位和用户能力见[产品概览](product.md)；每个组件的字段、操作和验收入口见[组件规格](components/)。

## 1. 系统上下文

AgentFlow 是研发智能体工作流编排服务的 Web 控制台。执行引擎、运行状态机、调度判定、客户端任务分发和数据持久化都在后端；本仓库只负责界面、浏览器端交互状态，以及同源 HTTP 转发。

```text
用户浏览器
  │  pages/、assets/、/api/v1/*、/healthz
  ▼
server.js
  ├─ 静态托管 pages/ 与 assets/
  └─ CMP-bff ──▶ agent-flow-orchaster（默认 http://127.0.0.1:3101）
                     ├─ 资产与客户端节点
                     ├─ 工作流定义
                     ├─ 运行编排与观测
                     ├─ 客户端工作区和文件
                     └─ 预定义任务、触发器与绑定
```

| 角色 | 负责 | 不负责 |
|---|---|---|
| 浏览器页面 | 呈现、交互、表单校验、当前页的视图状态 | 状态机、调度、持久化、权限 |
| `server.js` + `CMP-bff` | 静态托管、同源转发、超时和请求体限制、流式响应透传 | DTO 映射、业务规则、缓存、重试、聚合 |
| AgentFlow 编排服务 | API、数据持久化、revision、`nextFireAt`、运行状态与程序执行 | 本仓库的界面呈现 |
| 执行客户端 | 在工作区中执行下发任务、访问本机文件、回传事件 | 控制台状态与规则 |

页面不直接访问后端端口。所有浏览器请求走同源 `/api/v1/*`；BFF 只把请求透明转发到 `API_BASE`。浏览器不持有数据库连接、服务端凭据或鉴权态。

## 2. 运行形态与技术基线

- **入口**：`pages/` 下有 22 个 HTML 页面，包括列表页、详情/二级页和默认隐藏的演示页。
- **前端**：原生 HTML、CSS 和浏览器 ES Modules；无框架、无打包、无构建输出。页面逻辑位于 `assets/js/pages/`，公共外壳和交互原语由 `assets/js/ui.js` 的 `DF` 提供。
- **服务端**：`server.js` 使用 Node 内置模块，托管静态资源并挂载 `bff/`；BFF 可单独运行。服务默认只监听 `127.0.0.1`。
- **数据访问**：页面通过领域数据层访问业务数据；每个领域有唯一的读写入口，见 §3。
- **依赖**：运行时第三方依赖默认零，准入后放在 `assets/vendor/`，不得引用 CDN。当前为 Milkdown、highlight.js、mermaid，均由适配层按需加载；`package.json` 的运行时依赖保持为空。完整清单和准入规则见[依赖准入](dependencies.md)。
- **本地配置**：`server.js` 默认端口 `3000`；BFF 默认指向 `http://127.0.0.1:3101`，`BFF_TIMEOUT_MS` 默认 10 秒，`BFF_MAX_BODY` 默认 25 MiB；专家/Skill 整包导入接口单独放宽到 513 MiB。SSE、会话 raw 和图片 raw 响应流式转发，不整体缓冲。

## 3. 数据入口与服务边界

| 数据域 | 浏览器入口 | 服务与实现 |
|---|---|---|
| 专家、Skill、工具、客户端节点等资产 | `assets/js/api.js` | 资产 API；写操作按接口约定携带 `If-Match`，Skill 文档带 ETag 缓存 |
| 工作流定义与布局 | `assets/js/workflow/data.js` | 工作流 API；`layout`/`viewport` 由前端编辑、后端保存，页面只经此入口访问 |
| 运行、节点、会话和文件 | `assets/js/run/data.js`；只读视图 `run/views/` | 运行 API；运行状态与节点推进由后端拥有，浏览器不推断状态 |
| 客户端工作区与目录文件 | `assets/js/client-workspaces/data.js` | 工作区与客户端文件 API（API-63–70）；文件内容不作为业务数据持久化在前端 |
| 预定义任务、触发器、绑定和执行记录 | `assets/js/schedule/data.js` | 定时 API（API-71–87）；`nextFireAt`、revision 与执行状态来自服务端 |
| 演示数据 | `assets/js/mock-data.js` | 仅用于效能看板、旧工作区配置和个人 Key 管理三个演示页；读写只在浏览器内存中，刷新即复位 |

**数据访问规则**：

- 写操作成功以服务端响应为准；revision 冲突不静默覆盖。需要版本条件的请求使用 `If-Match`，列表和详情按接口返回的 `revision` 更新。
- 实时数据由页面按需请求或轮询；执行会话使用 `EventSource`，离开页面时关闭。
- 运行详情优先展示后端返回的启动时图快照；只有快照缺失时才回读工作流。工作流后续修改或删除不改变既有运行的展示。
- 运行控制、预定义任务启动结果等只能从各自服务端接口读取；不存在的结果、选项和状态不补默认值、不模拟成功。
- 演示页与真实业务页隔离；真实页面在接口失败时显示错误，不回落模拟数据。

`server.js` 是组合根。`CMP-bff` 只接受 `/api/v1/*` 与 `/healthz`，透传请求方法、必要请求头、响应状态与响应头，并对请求体和超时设置上限；不做 DTO 转换、重试、聚合、revision 缓存或模拟数据。

## 4. 组件地图

| 范围 | 组件 | 职责 |
|---|---|---|
| 外壳与接入 | [`CMP-ui-shell`](components/ui-shell/spec.md)、[`CMP-bff`](components/bff/spec.md) | 全局外壳、导航、用户区、字号、弹窗/抽屉/表格/空态等 `DF` 原语；MOCK 演示页门禁。BFF 提供同源透明转发。 |
| 流程研发 | [`CMP-workflow-list`](components/workflow-list/spec.md)、[`CMP-workflow-editor`](components/workflow-editor/spec.md)、[`CMP-workflow-data`](components/workflow-data/spec.md) | 工作流列表与生命周期入口；画布、节点/边/阶段编辑、专家绑定、校验、保存与 DSL；工作流数据读写。 |
| 资产与注册 | [`CMP-skills`](components/skills/spec.md)、[`CMP-experts`](components/experts/spec.md)、[`CMP-harnesses`](components/harnesses/spec.md)、[`CMP-tools`](components/tools/spec.md) | Skill 包与正文/附件、专家组合与批量导入导出、客户端节点/client 绑定、工具注册与引用查看。 |
| 运行与观测 | [`CMP-instances`](components/instances/spec.md)、[`CMP-run-data`](components/run-data/spec.md)、[`CMP-run-files`](components/run-files/spec.md)、[`CMP-run-session`](components/run-session/spec.md) | 运行列表、发起、详情、队列与人工控制；运行数据访问；任务文件只读浏览；执行会话和事件流。 |
| 运营配置 | [`CMP-schedules`](components/schedules/spec.md)、[`CMP-schedule-data`](components/schedule-data/spec.md)、[`CMP-client-workspaces`](components/client-workspaces/spec.md) | 预定义任务、触发器与绑定页面；定时数据访问；客户端工作区登记、目录浏览和文件预览。 |
| 演示页 | [`CMP-analytics`](components/analytics/spec.md)、[`CMP-workspaces`](components/workspaces/spec.md)、[`CMP-keys`](components/keys/spec.md) | 效能看板、旧工作区配置和个人 Key 管理；使用本地模拟数据，默认隐藏。 |

**共享模块**集中承载跨页面能力，不复制到各页面：

- `assets/js/ui.js`：页面外壳、布局、弹窗、菜单、字段、表格、空态、Toast 与图标。
- `assets/js/shared/file-preview.js`、`image-preview.js`、`syntax-highlight.js`、`mermaid-render.js`：运行文件和客户端目录共用的只读文件预览与下载；二进制或截断内容禁用下载。
- `assets/js/shared/canvas-geometry.js`：工作流编辑器和运行轨迹共用的节点/连线几何与视口变换。
- `assets/js/shared/markdown-editor.js`、`markdown.js`：Markdown 编辑与只读渲染的适配层。
- `assets/js/shared/client-nodes.js`、`workspace-picker.js`、`reference-dialog.js`：可用客户端节点选择、工作区选择和引用冲突展示等共享交互。

## 5. 依赖方向与禁止边

- 页面组件之间不得互相 `import` 或共享可变状态；跨页只通过 URL 参数和明确的一次性 sessionStorage 约定传递上下文。
- 页面通过领域数据层读取业务接口，不直接 `fetch` 对应领域的 API；跨领域只读取所需的摘要或列表。页面不写其他组件的数据。
- `DF` 与共享交互模块只做呈现和通用行为，不承载业务规则；`MOCK` 只服务演示页。页面不得在真实数据失败时使用演示数据兜底。
- `server.js` 不承载业务 API，只挂载静态资源和 `CMP-bff`；BFF 不得 import 页面、`DF`、`MOCK` 或数据服务，也不得改写业务 DTO。
- 前端不得依赖 Node 能力；不得引入未经准入的第三方模块或 CDN 资源。新增依赖必须先登记并自托管。
- 跳出以上边界需要先评审并更新本文件、对应组件规格和检查脚本；页面、数据入口、状态或权限边界的改变不是纯实现细节。

## 6. 数据归属与界面状态

| 数据 | 权威来源 | 前端的角色 |
|---|---|---|
| 工作流、阶段、节点、边、布局 | 工作流服务 | 读取、编辑草稿、提交保存；`layout`/`viewport` 由前端产生，由后端持久化 |
| 资产（专家、Skill、工具、客户端节点） | 资产服务 | 读取 DTO、提交变更、显示引用和校验错误 |
| 运行、节点、确认、续跑、队列 | 运行服务 | 展示服务端状态并发送动作；本地不推进状态机，也不估算终态 |
| 客户端工作区记录与文件 | 编排服务和客户端 | 登记/解除工作区、读取目录和文件；不缓存目录或写入客户端文件 |
| 预定义任务、触发器、绑定、执行记录 | 定时服务 | 展示定义和记录，提交绑定/启停/执行；不计算 `nextFireAt`，不把启动成功当作运行完成 |
| 演示数据 | 浏览器内存 | 仅演示页使用；刷新复位 |
| 界面偏好与临时状态 | 浏览器 `localStorage` / `sessionStorage` | 字号、折叠、列表视图、最近的工作区路径/工作流/意图等只是本机偏好；不构成业务数据或跨用户状态 |

运行实例和执行的最终结果只在运行详情中确认；定时执行记录显示的是「运行是否已创建」。预定义任务本身的修改会影响仍绑定它的触发器后续执行，但不会重写已建档或已启动的运行。

## 7. 验证

验证按「静态检查 → 纯逻辑 → 浏览器行为 → 真实联调」分层。完整说明见[验证方法](debugging-and-testing.md)。

| 命令 | 覆盖 |
|---|---|
| `npm run test:gate` | 语法、代码风格、文档结构、场景索引、依赖、架构、场景追溯，以及共享模块、契约和 BFF 单测；不启动浏览器 |
| `npm test` | 在快速门禁基础上运行 Playwright WebKit 的页面冒烟、演示页、客户端工作区、业务场景、运行观测、工作流和定时场景 |
| `npm run test:b1-pages` | 对当前运行的真实后端做只读页面验证 |
| `npm run test:b1-writes` | 对真实后端创建、更新、启停并删除测试资产；需确认目标环境 |
| `npm run check:docs` / `npm run docs:index:check` | 五态文档约束、frontmatter、引用和生成索引一致性 |

- 组件规格的「验证入口」和[场景索引](scenarios/_index.md)是测试覆盖的权威入口；本文件不记录一次性的执行结果或通过条数。
- 行为测试默认使用 `tools/fake-*.js` 和临时静态服务；真实的 B1 读写验证不纳入 `npm test`，避免依赖外部环境。
- Playwright 使用真实 WebKit 引擎；Safari 独有行为和视觉细节仍需真机人工确认。

## 8. 当前边界

- 本仓库不实现工作流执行引擎、Agent 运行时、后端持久化、认证与权限、密钥存储、CI/CD 触发或移动端适配。静态服务和 BFF 按本地开发配置运行，未提供 TLS 和对外鉴权。
- 工作流编辑器直接保存当前定义，没有发布审批、版本对比或回滚流程；编辑器可以保存 `split` / `fanout` 节点，实际是否可执行由运行服务在启动时判断。
- 后端尚未提供的运行控制（如暂停、节点重试、从指定节点重跑）在界面上置灰并注明原因，不产生虚假结果。
- 效能看板、旧工作区配置和个人 Key 管理仍为演示页，只有带 `?demo=1` 时才显示；它们不属于真实业务数据链路。

## 9. 文档入口

- 产品定位与能力：[产品概览](product.md)
- 组件契约：[组件规格](components/)
- 场景与测试：[场景索引](scenarios/_index.md)
- 本地环境：[开发环境](dev-environment.md)；验证方式：[验证方法](debugging-and-testing.md)
- 依赖与准入：[依赖准入](dependencies.md)
- 为什么这样设计：[需求](../requirements/)与[历史决策](../history/decisions/)
