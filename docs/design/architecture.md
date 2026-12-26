---
layer: design
module: global
status: current
updated: 2026-12-26
---

# 系统架构（现行真相）

> 本文只写系统现在是什么。历史重构清单见 git `f7e3efb`；本批审视与收口见 `history/works/2026-10-23-component-baseline/result.md`。组件边界、数据权属与验证入口以各 `design/components/<id>/spec.md` 的 `## 0 模块卡` 为准；本文只给系统级地图与约束。

## 1 技术基线与边界

- 形态：agent-flow 前端（20 个 HTML 页面 + 同源 BFF）；原生 HTML/CSS/ESM，无构建步骤；第三方运行时依赖默认零，例外须经准入（`design/dependencies.md`）并自托管到 `assets/vendor/`，禁止 CDN 外链。
- 模块系统（2026-10-30 完成迁移）：全站原生 ESM，`package.json` 为 `"type":"module"`，Node 侧 `server.js` / `bff/` / `tools/` / `tests/` 同为 ESM；页面只通过显式 `import` 取依赖，无 `window.DF/MOCK/API/WSC`，无构建与 `.cjs` 兼容层。迁移记录见 `history/works/2026-10-30-frontend-esm/`，决策见 `history/decisions/2026-10-30-frontend-esm.md`。
- 数据：Harness / Tool / Skill / Expert 四页直接消费 B1 DTO（经 `CMP-bff` 同源访问），写操作走 B1 并带 `If-Match`；客户端节点详情、工作区注册页与目录浏览页经 `API-41`、`API-63`–`API-70` 直接消费 client 与工作区接口；工作流列表/编辑器经 `workflow/data` 消费 B3 `/api/v1/workflows*`；运行列表/详情/发起运行经 `run/data` 消费 B4 `/api/v1/runs`、`/api/v1/workflows/{id}/runs` 与 `/api/v1/run-inputs`（图片初始资料：提交时上传、启动绑定、详情读取；状态机与节点推进由后端运行编排服务 拥有）；计划任务与定时触发器经 `schedule/data` 消费 API-71–API-84（`If-Match`、`nextFireAt` 服务端、执行记录只读）；`layout/viewport` 由前端拥有/后端透传。效能看板、旧工作区两页（MOCK 演示，导航入口已由 live 工作区替代）与个人 Key 管理仍由 `assets/js/mock-data.js` 的 `MOCK` 具名导出提供，写操作只改内存；这四页自 2026-11-12 起**默认关闭**（导航隐藏、直达显示占位页），地址带 `?demo=1` 才恢复，开关存 sessionStorage `df-demo-pages`（`REQ-0018` / `SCN-0020`）。前端不直接持有数据库或鉴权态。
- 服务：`server.js`（Node 原生 `http`）是组合根，做静态托管、`/` 302 与 `CMP-bff` 挂载；`CMP-bff` 只透明转发 `/api/v1/*` 与 `/healthz`，不承载业务逻辑。
- 验证：`tools/check-docs.js`（五态文档）、`tools/check-deps.js`（依赖准入）、`tools/check-architecture.js`（ESM import 图与边界）、`tools/check-scenario-trace.js`（核对场景卡 / Playwright runner / 外部执行层；统计以 `design/scenarios/_index.md` 为准）、`npm run test:bff`（BFF stub 上游）、`tools/smoke-test.js`（Playwright 20 页结构冒烟）、`tools/verify-user-menu.js`（Playwright WebKit，SCN-0001 45 条断言）、`tools/verify-workflow-list.js` / `tools/verify-workflow-editor.js`（SCN-0018/0019，fake B3 + Playwright）、`tools/verify-client-workspaces.js`（SCN-0028–0030，fake B1/B3 + Playwright）、`tools/verify-scheduled-tasks.js`（SCN-0032–0034，fake B1/B3 + Playwright）；`npm test` 串联零运行时依赖门禁、oxlint 风格门禁、BFF 单测、Playwright 业务场景与工作流场景；人工 Safari 走查为发布门禁。
- 明确不做：真实工作流执行引擎、Agent 运行时、CI/CD 触发、权限体系、密钥加密存储、移动端适配、前端持久化；BFF 不做 CORS、鉴权、TLS、DTO 映射、revision 缓存或聚合。

## 2 组件地图

### 2.1 业务组件（15 个 `CMP-*`）

| 组件 | 页面入口 | 源码 | 职责 |
|---|---|---|---|
| `CMP-ui-shell` | 20 页公共外壳 | `assets/js/ui.js` | 顶栏、左侧导航、面包屑/页头、用户区、待确认角标、字号缩放、`DF.*` 原语 |
| `CMP-workflow-list` | `pages/workflow-list.html` | `workflow-list.js` | B3 工作流列表、筛选、统计、新建向导/复制/改名/删除/导入导出；无运行入口 |
| `CMP-workflow-editor` | `pages/workflow-editor.html?id=` | `workflow-editor.js` + `workflow/views/*` + `workflow/expert-picker.js` | 画布阶段/节点/边编辑、双击 90% 属性弹层、专家卡片与选择弹层、本地校验、手动保存、DSL 预览与导出；无发布/版本/运行 |
| `CMP-instances` | `instances.html` + `instance-detail.html?id=` + `run-queue.html?clientId=&workspacePath=`（运行与运营一级入口） | `instances.js`、`instance-detail.js`、`run-queue.js` | 运行列表（提交内容摘要与两行条目）、运行队列（当前工作区 running+queued 真实顺序、运行/排队行均可勾选或行内终止；缺省默认选可用客户端与首个已登记工作区）、轨迹图（共享画布几何 + 保存视口）、发起运行（工作流+Harness+路径+意图，记住最近选择；路径选择器含已登记工作区与本机历史）、节点多轮历史弹层、专家/文件/执行会话/会话日志 Tab、页头任务文件、节点历次提示词调试、文件绝对路径与全窗口阅读、执行会话概览紧凑化、终止、人工确认（confirm 节点与 MCP 执行中确认点）、超时节点继续执行、同工作区多运行排队（`queued` 活动态、排队横幅、决策/续跑排队提示）、历史运行快照展示（RunDetail.graph/workflowName/expertName/intentPreview）、按轮会话日志下载；后端未提供的控制入口置灰 |
| `CMP-schedules` | `pages/triggers.html` + `pages/scheduled-tasks.html` + `pages/scheduled-task-detail.html?id=` | `triggers.js`、`scheduled-tasks.js`、`scheduled-task-detail.js`、`schedule/{task-form,execute}.js` | 定时触发器与计划任务：两个一级入口、两行条目列表与筛选分页、五种周期表单、计划任务详情（intent 原文与自动执行记录）、立即执行（可选 macroTime）、引用冲突展示；不复制运行状态 |
| `CMP-run-files` | `instance-detail.html` 节点弹层/页头任务文件 | `run/views/files.js` | 运行任务文件只读浏览：根切换、面包屑、目录懒加载、Markdown/代码高亮与行号/Mermaid/图片/文本/二进制/截断预览、当前文本/图片下载、全窗口阅读（100% 视口、列表可折叠） |
| `CMP-run-session` | `instance-detail.html` 节点弹层执行会话 | `run/views/session.js` | 执行会话只读：详情、历史事件、`EventSource` 实时追加、raw 下载；无 sessionId |
| `CMP-skills` | `pages/skills.html` + `pages/skill-detail.html?id=&mode=` | `skills.js`、`skill-detail.js`、`skill-common.js`、`skill-detail-markdown.js`、共享面板 `skill-panel*.js` | Skill 列表、筛选、启停、删除、引用方；专门页只做外壳，查看/编辑/新建由共享面板 `SKP` 承接（正文用 Milkdown 渲染、编辑走草稿），专家弹层复用同一面板 |
| `CMP-experts` | `pages/experts.html` | `experts.js` | 专家列表（搜索/状态/按工作流筛选）、五区详情/编辑、Skill/工具组合、Skill 行打开共享面板（`SKPM`）查看/编辑 Skill、启停 |
| `CMP-harnesses` | `pages/harnesses.html` + `pages/harness-detail.html?id=` | `harnesses.js`、`harness-detail.js` | 客户端节点列表、注册、独立详情、client 绑定/解绑、本节点工作区只读列表、编辑/绑定弹窗、启停、删除 |
| `CMP-tools` | `pages/tools.html` | `tools.js` | 工具注册表、注册、模拟调试、引用方、删除保护 |
| `CMP-analytics` | `pages/analytics.html` | `analytics.js` | KPI、趋势、阶段准出、评审记录、Skill 审计（只读） |
| `CMP-workspaces` | `workspaces.html` + `workspace-detail.html?id=` | `workspaces.js`、`workspace-detail.js` | 旧 MOCK 工作区列表、三步新建、详情、连通性、归档/清理；隐藏演示 |
| `CMP-client-workspaces` | `pages/client-workspaces.html` + `pages/client-workspace-explorer.html?clientId=&path=` | `client-workspaces/{data,paths,file-view}.js`、对应页面 JS | 按 client 注册/解除工作区（位于运行与运营；缺省默认选可用客户端）、目录浏览、文件只读预览（代码高亮与行号、Mermaid、图片）、当前文本/图片下载与全屏阅读、新建一级目录、登记当前目录；为工作区提供「运行队列」入口 |
| `CMP-keys` | `pages/keys.html` | `keys.js` | git/LLM Key 列表、添加、掩码、校验、绑定用途、删除 |

### 2.2 共享模块与基础设施

| 模块 | 源码 | 对外契约 | 说明 |
|---|---|---|---|
| 外壳/公共组件 | `assets/js/ui.js`（具名导出 `DF`） | `DF.renderShell`、`DF.menu`、`DF.modal.*`、`DF.drawer`、`DF.table/empty/field/kv/statCard/tabsHtml`、`DF.zoomK/zoomOnFixed`、`DF.ls*/ss*`、`DF.download/deep/esc` | 20 页共用；不含业务规则 |
| 模拟数据 | `assets/js/mock-data.js`（具名导出 `MOCK`） | 集合 + `MOCK.byId/now/m/mts` | 原型夹具；读写都在内存 |
| 共享数据层 | `assets/js/api.js`（具名导出 `API`） | `list/get/create/update/toggle/remove/document/categories/errorText` | B1 四页共用；revision 缓存 + 文档 ETag/文本缓存；不做 DTO 映射、不回落 MOCK |
| 工作区共用 | `assets/js/pages/workspace-common.js`（具名导出 `WSC`） | `treeHtml/createdText/readNewWs/saveNewWs/dropNewWs/syncNewWs/pad` | 仅 `CMP-workspaces` 两页使用 |
| Skill 面板 | `assets/js/pages/skill-panel.js`（`SKP`）+ `skill-panel-render.js`（纯渲染）+ `skill-panel-files.js`（附件操作）+ `skill-panel-modal.js`（`SKPM`） | `SKP.mount`、`SKPM.open` | Skill 查看/编辑/新建的唯一实现；`CMP-skills` 专门页、`CMP-experts` Skill 弹层与 `CMP-instances` 节点弹层（只读叠层）共用；Markdown 编辑只经 `SKILL_MD` |
| 静态服务 | `server.js` | 静态文件 + `/` 302 | 只服务 `pages/` 与 `assets/`，绑定 `127.0.0.1`；拒绝点文件与越界路径 |
| 同源网关 | `bff/`（`CMP-bff`） | `/api/v1/*`、`/healthz` 透明转发 | 与 `server.js` 同进程；不做 DTO 映射、revision、重试、聚合；详见 `components/bff/spec.md` |
| 工作流数据服务 | `assets/js/workflow/data.js` | `CMP-workflow-data` §1 的 11 个操作 | B3 工作流唯一读写入口；页面不得直接 `fetch /api/v1/workflows*`；规格见 `components/workflow-data/spec.md` |
| 运行数据服务 | `assets/js/run/data.js` | `CMP-run-data` §0 的 16 个操作 + 状态词表（含 `queued` 活动态） | B4 run 唯一读写入口；页面不得直接 `fetch /api/v1/runs*`；含初始资料上传/删除/列表/内容 URL 与 client 文件/session 只读方法；规格见 `components/run-data/spec.md` |
| 计划任务数据服务 | `assets/js/schedule/data.js` | `CMP-schedule-data` §0 的 14 个操作 + 错误映射 | API-71–84 唯一读写入口；页面不得直接 `fetch /api/v1/{triggers,scheduled-tasks}`；规格见 `components/schedule-data/spec.md` |
| 计划任务模型 | `assets/js/schedule/model.js` | 周期摘要、时区格式化、nextFire 原因、路径/字节/macroTime 校验、intent 预览 | 无 DOM/网络；供计划任务三页与任务表单共用 |
| 客户端节点可用性 | `assets/js/shared/client-nodes.js` | `isAvailableClientNode(node)`、`firstAvailableClientNode(nodes)` | 无 DOM/网络；「可用」= 已绑定 client、已启用且在线；工作区与运行队列默认入口共用 |
| 工作区选择器 | `assets/js/shared/workspace-picker.js` | `workspacePickerHtml`、`mountWorkspacePicker` | 发起运行与计划任务表单共用；已登记工作区 + 最近路径 + 手输；只读 launch-prefs |
| 引用冲突 | `assets/js/shared/reference-text.js`、`shared/reference-dialog.js` | 引用类型标签、`scheduled_task` 文案、可跳转的冲突弹层 | 工作流 / Harness / 触发器删除共用；没有 `scheduled_task` 时保留原 run 提示 |
| Markdown 编辑器适配 | `assets/js/shared/markdown-editor.js` | `mountMarkdown/destroyMarkdown` | Milkdown 7.7.0（`DEP-0001`）唯一入口；Skill 正文与运行意图共用；不泄漏第三方类型 |
| Markdown 显示渲染 | `assets/js/shared/markdown.js` | `renderMarkdown/renderInline` | 只读渲染模型输出（运行节点消息）；先转义后出标签，链接只放行 http(s)/mailto/站内路径；`mermaid` 围栏输出带源码的占位容器 |
| 文件预览 | `assets/js/shared/file-preview.js` | 文件头（含下载）、Markdown/代码/Mermaid/图片/文本/二进制/截断渲染、语言标签、`filePreviewBodyHtml` 与 `enhanceFilePreview` | 运行文件 `CMP-run-files` 与客户端目录浏览共用；不取数、不导航、不宿主全屏；代码/Mermaid 在插入后异步增强，失败只降级；下载当前完整文本或图片，二进制/截断禁用 |
| 图片预览 | `assets/js/shared/image-preview.js` | `imageMime/isPreviewableImage/imagePreviewHtml/imageErrorText/enhanceImagePreviews` | 图片格式白名单、`<img>` raw URL 占位、失败诊断与错误文案；成功图片不读入 JS，失败时才取错误响应 |
| 代码高亮适配 | `assets/js/shared/syntax-highlight.js` | `highlightCode(source, language)` | 封装 `DEP-0002` highlight.js，按需加载、未知语言返回纯文本；第三方类型不外漏 |
| Mermaid 适配 | `assets/js/shared/mermaid-render.js` | `renderMermaid(container)` | 封装 `DEP-0003` mermaid，按需加载、`securityLevel: strict`；语法/加载失败保留源码并提示 |
| vendor 脚本加载 | `assets/js/shared/vendor-script.js` | `loadVendorScript(url)` | 同 URL 并发共用一次加载、失败清缓存；只接受 `assets/vendor/` 登记文件 |
| 工作流领域模型/校验 | `assets/js/workflow/model.js`、`validate.js` | 图映射、ID、DSL、B3 规则镜像 | 无 DOM/network；供数据服务与编辑器复用 |
| 工作流视图 | `assets/js/workflow/views/{canvas,inspector,dsl}.js`、`workflow/expert-picker.js` | 画布/属性/DSL 纯视图；专家卡片与选择弹层 | 编辑器按领域与视图拆分；交互编排留在页面；picker 不发请求，详情由页面注入 `loadDetail` |
| 画布几何 | `assets/js/shared/canvas-geometry.js` | `NODE_W/NODE_H/NODE_SIDES`、`canvasSize/portPos/autoSides/edgeSides/edgePath/edgeMarkers/rollbackLabelPos/viewportTransform` | 编辑器与运行轨迹共用的纯几何；无 DOM/网络/状态；`workflow/model` 的 `NODE_SIDES` 从这里转出 |
| 同源 HTTP 传输 | `assets/js/shared/http.js` | `request/requestText/ApiError` | B3 工作流复用；B1 仍走 `api.js` 的 ETag/文档缓存 |
| 验证工具 | `tools/check-docs.js`、`tools/smoke-test.js`、`tools/verify-user-menu.js`、`tools/gen-scenario-index.js` | npm scripts | 不参与页面运行 |

## 3 依赖方向与禁止边

| 调用方 | 被调方 | 契约 | 方式 | 备注 |
|---|---|---|---|---|
| 页面 JS | `DF` | `DF.renderShell` / 公共组件 | 同步，ESM import | 20 页统一外壳；禁止绕开 `DF` 自建弹层/表格 |
| 页面 JS | `MOCK` | 集合读取 + 内存写 | 同步，ESM import | 只读为主；写只改内存 |
| 页面 JS（B1 四类资产） | `API` | `/api/v1` DTO + `/skills/{id}/document` | HTTP，同源 | 四页直接用 DTO；文档视图只用 API-31 原文；不建客户端视图模型；不直连 3101 |
| 工作流两页 | `workflow/data` | B3 `/api/v1/workflows*` | HTTP，同源 | 唯一读写入口；写带 `If-Match`；不直连 3101 |
| 工作流两页 | `workflow/model` / `validate` / `views` | 图映射、本地规则、纯视图 | 同步，ESM import | 不碰网络；`validate` 镜像 B3 规则 |
| 工作流两页 / 运行详情 | `shared/canvas-geometry` | 画布几何与视口 transform | 同步，ESM import | 同一份连线几何；编辑器与运行页只各自组装 SVG/节点 HTML |
| 运行两页与运行队列 | `run/data` | B4 `/api/v1/runs*`、启动端点与 `/api/v1/run-inputs` | HTTP，同源 | 唯一读写入口；不推断状态机、不缓存；含初始资料上传/删除/列表/内容 URL、client 文件/session 只读方法（含 `fileRawUrl`）、SSE/raw URL、超时续跑端点 |
| 客户端工作区两页 | `client-workspaces/data` | `API-63`–`API-70` | HTTP，同源 | 工作区登记/解除、目录列表/读文本/建目录/图片 raw URL 的唯一数据入口；页面不直接 fetch client |
| 客户端工作区 / 运行队列 | `shared/client-nodes` | `isAvailableClientNode` / `firstAvailableClientNode` | 同步，ESM import | 可用节点 = 已绑定 client、启用且 `health=online`；按 API 返回顺序取第一个；不探测健康、不写节点 |
| 计划任务三页 | `schedule/data` | API-71–84 的 14 个操作 | HTTP，同源 | 唯一读写入口；写带 `If-Match`；不直连 3101 |
| 计划任务三页 | `schedule/model` | 周期摘要、时区格式化、nextFire 原因、校验、预览 | 同步，ESM import | 无 DOM/网络；不计算 nextFireAt |
| 计划任务三页 | `workflow/data` / `api.js` | `WorkflowSummary`、`HarnessSummary` | 异步 HTTP | 只按 ID 联查名称与停用提示 |
| 计划任务三页 | `shared/workspace-picker` | `workspacePickerHtml` / `mountWorkspacePicker` | 同步，ESM import | 复用发起运行选择器；只借用最近路径偏好，不在保存时写入 |
| 工作流列表 / 客户端节点 | `shared/reference-dialog` | `openReferenceConflict(err)` | 同步，ESM import | 409 `referenced` 含 `scheduled_task` 时展示可跳转的引用列表 |
| 运行文件 / 客户端目录浏览 | `shared/file-preview` | 文件内容预览渲染 | 同步，ESM import | 共用 Markdown/代码/Mermaid/图片/文本/二进制/截断规则；宿主仍各自负责导航与全屏 |
| 文件图片预览 | `shared/image-preview` | `isPreviewableImage`/`imagePreviewHtml`/`imageErrorText`/`imageErrorFromResponse` | 同步 + 浏览器 `<img>` 加载 | 六种图片白名单；成功图片不进 JS，失败才读取错误响应；不提供全屏，下载由文件预览在点击时读取原字节 |
| 文件预览 | `shared/syntax-highlight` | `highlightCode(source, language)` | 同步，ESM import + 按需加载 vendor | 封装 `DEP-0002` highlight.js；未知语言/纯文本返回 null；不暴露第三方类型 |
| 文件预览 | `shared/mermaid-render` | `renderMermaid(container)` | 同步，ESM import + 按需加载 vendor | 封装 `DEP-0003` mermaid；仅 Mermaid 图触发；失败保留源码并显示错误 |
| 文件预览 | `shared/vendor-script` | `loadVendorScript(url)` | 同步，ESM import | 只加载登记在 `assets/vendor/` 的本地脚本，同 URL 共用一次；禁止远程 URL |
| 运行详情 | `run/views/files` | 文件只读视图 + 当前目录绝对路径 + 全窗口阅读 | 同步，ESM import | 只经 `run/data` 取数；`roots` 由页面从 `RunDetail.taskSpacePath/workspacePath` 传入；全窗口由页面经 `onFullModeChange` 切换宿主弹层；不 import 页面；预览渲染走 `shared/file-preview` |
| 运行详情 | `run/views/expert` | 专家/Skill/最初请求/历次提示词（`CMP-instances` 内部视图） | 同步，ESM import | 专家详情与提示词由页面注入 loader；Skill 打开回调由页面提供；不 import 页面 |
| 运行详情 | `run/views/session` | 会话只读视图 + `EventSource` | 同步，ESM import | 只经 `run/data` 取数；unmount 必关流；概览宽屏单行/窄屏换行 |
| 运行两页 | `workflow/data` / `workflow/model` | 工作流图与坐标 | HTTP + 同步 | 详情优先读 `RunDetail.graph`（冻结快照）；仅快照缺失时回退只读工作流图，不改图 |
| `CMP-experts` | `workflow/data` | `WorkflowSummary.id/name`（`list({limit:200})`） | 同步，ESM import | 仅流程筛选取名字；不读工作流图、不写工作流，筛选结果以 B1 `GET /experts?workflowId=` 为准 |
| `CMP-experts` | `shared/markdown-editor` / `shared/markdown` | `mountMarkdown/destroyMarkdown`、`renderMarkdown` | 动态 import vendor / 同步 | 职责范围（Markdown）的编辑与只读；页面不得直接 import vendor |
| Skill 正文 / 运行意图 | `shared/markdown-editor` | `mountMarkdown/destroyMarkdown` | 动态 import vendor | 只经适配层使用 Milkdown，页面不直接 import vendor |
| 运行详情 | `shared/markdown` | `renderMarkdown` | 同步，ESM import | 节点消息、专家职责与最初请求只读渲染；不执行原始 HTML |
| `CMP-workspaces` 两页 | `WSC` | 目录树/跨页联动 | 同步，ESM import | 不供其他页面使用 |
| `CMP-skills` 两页 | `SKP` | Skill 面板（查看/编辑/新建） | 同步，ESM import | `skill-detail` 只做外壳；页面不复制草稿/保存逻辑、不各自挂载编辑器 |
| `CMP-experts` | `SKPM` | Skill 面板弹层宿主 | 同步，ESM import | 只传 `id`/`onSaved`/`onClose`；不复制弹层页脚与关闭拦截逻辑 |
| `CMP-instances` | `SKPM` | 节点弹层内 Skill 只读查看 | 动态 import（点击时） | `open({id, mode:'view', readOnly:true, stack:true})`；不出现编辑入口、不写草稿；`DF.modal` 叠层关闭后回到节点弹层 |
| 页面 ↔ 页面 | — | URL 参数 / sessionStorage 单键 | 跳转或一次性传递 | 禁止互相 `import`/调用 JS |
| `server.js` | 静态文件 / `CMP-bff` | `/pages/*`、`/assets/*`、`/api/v1/*` | HTTP / 进程内 | 组合根；不承载业务逻辑 |
| `CMP-bff` | B1 后端 | `/api/v1/*`、`/healthz` | HTTP | 透明转发；不改写 DTO/状态/错误体 |
| `tools/*` | 页面 | Playwright / `node --test` | 测试进程 | 不进入生产依赖 |
| 页面 JS | `assets/vendor/<dep>` | `DEP-xxxx` 登记文件 | 本地 ESM/UMD | 仅登记版本；禁 CDN/远程 URL；新依赖先准入 |

**禁止边**：

- 页面组件之间不得互相引用 JS 或共享可变模块状态；跨页只允许 URL 与 `df-new-workspace` 一次性键（`df-new-instance` 已随运行 live 移除）。
- `DF` 与 `MOCK` 不得出现业务规则或页面专属逻辑；`MOCK` 不是数据服务，不得新增“写入口 API”来掩盖多写。
- `server.js` 不得承载业务 API；只允许挂载 `CMP-bff` 做透明转发；页面不得依赖 Node 侧能力。
- `CMP-bff` 不得 import `DF`/`MOCK`/页面代码，不得做 DTO 映射、revision 缓存、重试、聚合或模拟数据。
- 四页 live 后不得自动回落 MOCK；失败必须显式报错。
- 同层页面不横调；共享能力下沉到 `DF`/`WSC`/`SKP`，跨页流程上提到 URL 约定。
- Skill 正文的查看/编辑只能经 `SKP`（面板）与 `SKILL_MD`（编辑器适配层）：页面不得直接挂载 Milkdown，也不得复制草稿/保存流程；弹层入口只能用 `SKPM.open`，不得另写一套弹层页脚；运行详情只用 `readOnly + stack` 查看态。
- 页面 JS 不得引用未登记 `DEP-xxxx` 的第三方脚本/模块，不得出现 `http(s)://` 或协议相对外链；`package.json` 的 `dependencies` 保持为空；`devDependencies` 只允许 `dependencies.md` §7 登记的开发工具（当前 `oxlint`）。

> 可机械判定的部分：`tools/check-architecture.js` 覆盖边 1/3/4/5，并机械检查边 6 的共享模块路径；边 7 由 `tools/check-deps.js` 覆盖。边 2（`DF`/`MOCK` 是否承载业务规则）与边 6 的任意横向耦合仍需人工评审。

> 上表已是 ESM 后的依赖矩阵：`DF`/`MOCK`/`API`/`WSC` 均为模块 import；页面互引、live/demo 隔离与「工作流只走数据服务」三条禁止边不变。迁移期模块图见 `history/works/2026-10-30-frontend-esm/design.md`。

## 4 契约与入口

### 4.1 页面入口契约

- 列表/配置页：`/pages/<name>.html`。
- 详情页：`/pages/instance-detail.html?id=<runId>`、`/pages/harness-detail.html?id=<harnessId>`、`/pages/workspace-detail.html?id=<workspaceId>`、`/pages/workflow-editor.html?id=<workflowId>`、`/pages/skill-detail.html?id=<skillId>&mode=<view|edit|new>`；工作区注册/浏览为 `/pages/client-workspaces.html?clientId=`、`/pages/client-workspace-explorer.html?clientId=&path=`；工作区运行队列为 `/pages/run-queue.html?clientId=&workspacePath=`；计划任务与触发器为 `/pages/triggers.html`、`/pages/scheduled-tasks.html`、`/pages/scheduled-task-detail.html?id=<uuid>`（详情缺 id/404 显示错误与返回列表）；MOCK 页缺省时回落到夹具第一条；工作流编辑器与 Skill 专门页缺 `id`/404 显式报错，不回落；节点详情缺 `id` 显示错误与返回列表。
- 所有页面加载后由 `DF.renderShell` 生成外壳；页面主体写入 `#page-body`。

### 4.2 组件操作契约

| 组件 | 操作 ID |
|---|---|
| `CMP-ui-shell` | `#renderShell`、`#topbar`、`#nav`、`#font-scale`、`#bell`、`#user-menu`、`#mock-page-gate` |
| `CMP-workflow-list` | `#list`、`#create`、`#copy`、`#update`、`#delete`、`#import`、`#export` |
| `CMP-workflow-editor` | `#open`、`#add-node`、`#connect-edge`、`#inspector`、`#validate`、`#save`、`#dsl` |
| `CMP-instances` | `#list`、`#launch`、`#detail`、`#cancel`、`#decide`、`#resume-node`、`#session-log`、`#run-files`、`#node-modal`、`#run-queue` |
| `CMP-schedules` | `#list-triggers`、`#create-trigger`、`#update-trigger`、`#toggle-trigger`、`#delete-trigger`、`#list-scheduled-tasks`、`#create-scheduled-task`、`#update-scheduled-task`、`#toggle-scheduled-task`、`#delete-scheduled-task`、`#detail`、`#intent-template`、`#list-executions`、`#poll-executions`、`#execute-scheduled-task`、`#open-run` |
| `CMP-skills` | `#list`、`#create`、`#edit`、`#toggle`、`#delete`、`#detail-page`、`#document`、`#panel` |
| `CMP-experts` | `#list`、`#create`、`#edit`、`#toggle`、`#detail`、`#picker`、`#skill-open` |
| `CMP-harnesses` | `#list`、`#register`、`#detail`、`#bind-client`、`#unbind-client`、`#workspaces`、`#toggle`、`#delete` |
| `CMP-tools` | `#list`、`#register`、`#edit`、`#refs`、`#delete` |
| `CMP-analytics` | `#overview`、`#trend`、`#stage-pass`、`#review-records`、`#skill-audit` |
| `CMP-workspaces` | `#list`、`#create`、`#detail`、`#check-connection`、`#archive`、`#delete`（旧 MOCK） |
| `CMP-client-workspaces` | `#list`、`#browse`、`#open-directory`、`#read-file`、`#create-directory`、`#register`、`#unregister`、`#fullscreen-read` |
| `CMP-keys` | `#list`、`#create-git`、`#create-llm`、`#verify`、`#bind`、`#delete` |

### 4.3 共享契约不变量

- 20 页外壳结构一致；`DF.menu` 默认左缘、`#user-menu` 使用 `alignRight` 右缘语义，不得互换。
- MOCK 页关闭只由 `CMP-ui-shell` 的 `DF.mockPageGate` / 导航过滤实现；页面 JS 不得各自判断 URL 或复制占位页。
- 缩放系数只通过 `DF.zoomK()` / `DF.zoomOnFixed()` 获取；页面不得缓存或自算。
- 弹窗 footer 按钮以最近容器为作用域绑定；同一 id 全文档唯一；先 `innerHTML` 后 `appendChild`。
- 错误与校验在页面入口统一处理，业务数据缺失不得用 `?? 0` / `|| "Unknown"` 掩盖；展示性占位符除外。
- B1 四类资产的数据契约以 OpenAPI DTO 为准；工作流两页以 B3 OpenAPI 为准；其余页面以 `MOCK` 集合字段为准。字段不一致时以代码为准并登记到模块卡「已知偏差」。
- Skill 契约 v2 的 `description` 取代 `summary/triggers`；文档视图只消费 API-31 响应体，不在前端重组 `sections`，`API` 的文档缓存按 revision 失效、304 复用上次文本；渲染走 `SKILL_MD` + `DEP-0001`，只读且不执行原始 HTML。

## 5 数据所有权

| 数据 | 写入口 | 读方 | 存储 | 一致性/复位 |
|---|---|---|---|---|
| B3 Workflow + Definition | `CMP-workflow-list`、`CMP-workflow-editor`（经 `workflow/data`） | 列表、编辑器、运行详情（只读图） | B3 PostgreSQL | revision + `If-Match`；`layout/viewport` 前端拥有/后端透传 |
| B4 Run（列表/详情/决策） | 后端运行编排服务；页面只经 `run/data` 发起/终止/决策/续跑 | 运行列表、运行详情 | B4 PostgreSQL | 状态机在后端；页面不推断、不缓存；非终态（含 `waiting_resume`）5s 轮询；`workflowName`/`harnessName`/`graph`/`expertName` 为启动时冻结快照；`intentPreview` 是列表单行摘要（≤160 字符），完整 `intentMarkdown` 只在详情返回 |
| `MOCK.workflows` | 无（只读夹具） | 实例页（MOCK） | 内存 | 工作流两页已切 B3，不再写夹具 |
| `MOCK.instances` | 无（运行两页与运行队列已切 B4） | 其余 MOCK 页的外壳角标演示数据 | 内存 | 只读夹具；刷新复位 |
| `MOCK.workspaces` | `CMP-workspaces` | 列表、编辑器、实例、Key 绑定 | 内存 | 单写；刷新复位 |
| B1 Harness/Tool/Skill/Expert | 四个资产页与客户端节点页 | 四个资产页、客户端节点详情 | B1 PostgreSQL | B1 事务 + `If-Match`；不写 `MOCK` |
| 客户端工作区记录 / client 文件 | 编排侧 `API-63`–`API-65` / client 文件面 `API-66`–`API-68`、`API-70` | 客户端节点详情、工作区注册页、目录浏览页 | 编排侧 `workspace` 表；文件不落盘 | 由后端与 client 拥有；页面不缓存目录条目、不落盘内容、不写本地 |
| 定时触发器 / 计划任务 / 自动执行记录 | 编排侧 API-71–84；页面只经 `schedule/data` | 触发器、计划任务与计划任务详情三页 | 编排侧 PostgreSQL | `If-Match`/revision；`nextFireAt` 服务端；页面不缓存 DTO；详情有 pending/starting 时 3 秒轮询 |
| B1 Skill 文档文本/ETag | 无（`API` 派生缓存） | `CMP-skills` 文档视图 | 内存 | 按 skill revision 失效；304 复用上次文本；刷新复位 |
| `MOCK.experts/skills/tools/harnesses` | 无（四页已切 B1） | 其余 MOCK 页的演示数据 | 内存 | 只读夹具；刷新复位；工作流向导的专家列表走 B1 |
| `MOCK.keys` | `CMP-keys` | 工作区绑定、Key 列表 | 内存 | 单写；刷新复位 |
| `MOCK.analytics` | —（只读） | 效能看板 | 内存 | 只读夹具 |
| `MOCK.knowledgeTree` | —（只读） | 编辑器节点配置 | 内存 | 只读夹具 |
| `df-font` / `df-collapsed` | `CMP-ui-shell` | 外壳、20 页 | localStorage | UI 偏好；跨页保留 |
| `wl-view` | `CMP-workflow-list` | 本页 | localStorage | UI 偏好；跨页保留 |
| `df-run-session-filter` | `CMP-run-session` | 执行会话 | localStorage | UI 偏好；多选类别集合；非法/空回落「活动」 |
| `df-launch-workspace-paths` | `CMP-instances`（`run/launch-prefs`） | 发起运行弹窗、计划任务表单工作区选择器（只读/可删） | localStorage | UI 偏好；按 `clientId` 保存最近 10 条工作区绝对路径，最近置顶、成功后写入；默认带出最近一条；非法/损坏按空历史 |
| `df-launch-recent-workflows` | `CMP-instances`（`run/launch-prefs`） | 发起运行弹窗 | localStorage | UI 偏好；最近成功发起的工作流 ID，最近置顶、10 条封顶、成功后写入；非法/损坏按接口原顺序 |
| `df-launch-intent` | `CMP-instances`（`run/launch-prefs`） | 发起运行弹窗 | localStorage | UI 偏好；仅勾选时保存本次启动意图正文与勾选态，下次打开回填；非法/损坏按未勾选空正文 |
| `df-new-workspace` | `CMP-workspaces`（`WSC`） | 列表 → 详情 | sessionStorage | 一次性；消费后删除 |

> `MOCK` 是夹具而非数据服务：没有事务、没有并发控制、没有跨标签页一致性；工作流两页已不再写 `MOCK.workflows`，写入口统一为 B3 `workflow/data`。
>
> B1 四类资产的唯一写入口是 B1 后端；B3 工作流的唯一写入口是 B3 后端（经 `workflow/data`）。`CMP-bff` 只做传输，无业务数据所有权。

## 6 冷热路径

除 BFF 外仍为 N/A（原型页面同步内存操作）。BFF 是唯一热路径：

| 路径 | 依赖 | 失败语义 | 资源隔离 | 预算 |
|---|---|---|---|---|
| `/api/v1/*`、`/healthz` | Node `http`/`fetch`；无业务依赖 | 502/504/413/405；不重试；不改写后端状态 | body ≤1 MiB；timeout 10s；单进程事件循环 | 源码 + 测试约 20 KB |

静态页面与 MOCK 页面不设延迟预算，不编造指标。

## 7 验证矩阵

| 组件 | check-docs（模块卡 + REQ/SCN） | Playwright 20 页 | 场景 | 人工 Safari |
|---|---|---|---|---|
| `CMP-ui-shell` | ✓ | ✓ | `SCN-0001` verified（45/45）+ `SCN-0020` 22/22 + `SCN-0035` 4/4 | 待验收（R9） |
| `CMP-workflow-list` | ✓ | ✓ | `SCN-0018` verified（15/15） | — |
| `CMP-workflow-editor` | ✓ | ✓ | `SCN-0019` verified（28/28） | — |
| `CMP-workflow-data` | ✓ | — | `SCN-0018/0019` 页面路径 + 26 条纯逻辑 | — |
| `CMP-run-data` | ✓ | — | `SCN-0004` 页面路径 | — |
| `CMP-schedules` | ✓ | ✓ | `SCN-0032` 7/7 + `SCN-0033` 8/8 + `SCN-0034` 6/6 | — |
| `CMP-schedule-data` | ✓ | — | `SCN-0032`–`SCN-0034` 页面路径 + `tests/shared/schedule-data.test.js` 9/9 | — |
| `CMP-instances` | ✓ | ✓ | `SCN-0004` verified（32/32）+ `SCN-0031` verified（7/7）+ `SCN-0035` verified（4/4）+ `SCN-0022` verified（8/8）+ `SCN-0021` verified（19/19）+ `SCN-0030` verified（4/4） | — |
| `CMP-skills` | ✓ | ✓ | `SCN-0005` 4/4 + `SCN-0014` 5/5 + `SCN-0015` 4/4 + `SCN-0016` 4/4 + `SCN-0017` 4/4；引擎 29/29；`SCN-0013` 已废弃 | — |
| `CMP-experts` | ✓ | ✓ | `SCN-0006` verified（4/4） | — |
| `CMP-harnesses` | ✓ | ✓ | `SCN-0007` verified（4/4）+ `SCN-0028` verified（5/5） | — |
| `CMP-client-workspaces` | ✓ | ✓ | `SCN-0029` verified（11/11）+ `SCN-0035`（4/4） | — |
| `CMP-tools` | ✓ | ✓ | `SCN-0008` verified（4/4） | — |
| `CMP-analytics` | ✓ | ✓ | `SCN-0009` verified（4/4） | — |
| `CMP-workspaces` | ✓ | ✓ | `SCN-0010` verified（4/4） | — |
| `CMP-keys` | ✓ | ✓ | `SCN-0011` verified（4/4） | — |
| `CMP-bff` | ✓ | — | `SCN-0012` verified（BFF 20/20） | — |

- 语法层：`node --check` 全部页面 JS、`bff/*.js`、`tests/bff/*.js`。
- 结构层：`node tools/smoke-test.js`（Playwright WebKit；20/20 页面）。
- 引擎层：`node tools/verify-user-menu.js`（需 Playwright WebKit 与运行中的 `:3000`）。
- 业务场景层：`node tools/verify-m1-scenarios.js`（Playwright，各场景至少 3 正 1 反）+ `node tools/verify-client-workspaces.js`（SCN-0028–0030，20/20）+ `node tools/verify-scheduled-tasks.js`（SCN-0032–0034，21/21）；工作流：`npm run test:workflow`（纯逻辑 32/32 + SCN-0018 15/15 + SCN-0019 24/24）；B1 真实验证：`tools/verify-b1-pages.js`（读 4/4）；`tools/verify-b1-writes.js`（写 4/4，2026-10-30 已确认并清理）。
- BFF 层：`npm run test:bff`（Node `node:test` + stub 上游；20 条契约断言，含默认 API_BASE 3101、`If-None-Match`/304 与图片 raw 流式）。
- 人工层：Safari 走查为发布门禁；未完成不宣称“浏览器全兼容”。
- **M1 十页 + B1/Skill v2/Skill 专门页 + 客户端节点/工作区场景已 verified**：M1 40/40；全量 Playwright 场景见 `design/scenarios/_index.md`；专门页另加引擎层 29/29。

## 8 已知偏差与基线登记

1. **M1 追溯与验收闭环**：10 个页面已补 M1 追溯；原列表/编辑器场景已归档，其余场景 `verified`，M1 40/40 通过，10 张 REQ 转 `delivered`（R7/R10 关闭）。冒烟仍不是业务验收。
2. **MOCK 多写/复位**：工作流两页已切 B3；其余 MOCK 集合单写但都只改内存，刷新复位，无事务/并发控制（R8）。
3. **Safari 人工未完成**：engine 层只覆盖 WebKit 2104 的 transform 兜底路径；zoom 路径需真实 Safari 确认（R1/R9）。
4. **页面组件不是独立部署单元**：15 个页面组件 + 3 个数据组件（`run-data` / `workflow-data` / `schedule-data`）+ `CMP-bff` 共享 `DF` 或数据入口（BFF 不共享）；按页面入口划分；不引入模块打包、事务或分层过度设计（KISS）。
5. **静态服务与 BFF 仅本地**：无鉴权、无 TLS；只服务 `pages/` 与 `assets/`，BFF 只转发 `/api/v1/*` 与 `/healthz`，均绑定 `127.0.0.1`。
6. **B1 四类资产与 B3 工作流已接入**：`CMP-bff` 12 条单测通过；四个资产页直接消费 B1 DTO，工作流两页经 `workflow/data` 消费 B3（`layout/viewport` 透传）；B1 真实读写由 `tools/verify-b1-*` 覆盖；B3 页面契约由 `tools/verify-workflow-*` 覆盖（fake B3）；真实 B3 写路径已于 2026-10-30 用临时记录验证创建/保存/删除并清理；实例已 live；效能看板、旧工作区 MOCK 页与个人 Key 管理仍 MOCK。
7. **运行时依赖改为准入制**：基线由「无第三方运行时依赖」改为「默认零 + 准入登记（`DEP-xxxx`）」；当前已登记 `DEP-0001`（Milkdown 7.7.0）、`DEP-0002`（highlight.js 11.13.0）、`DEP-0003`（mermaid 13.0.0），均按需加载；门禁 `tools/check-deps.js`；三条红线（工具链/服务端零依赖、禁 CDN）见 `design/dependencies.md`。

## 9 查阅与变更

- 组件边界与契约：`design/components/<id>/spec.md` §0；组件 frontmatter 的 `requirement` / `scenario` 是 REQ/SCN 反查入口。
- 需求与场景：`requirements/REQ-0001..0017`、`design/scenarios/`（`_index.md` 为生成索引）；工作流 live 见 `REQ-0016/0017`、`SCN-0018/0019`。
- 工序与决策：`history/works/2026-10-26-skill-detail-page/brief.md`、`history/works/2026-10-25-b1-integration/brief.md`、`history/works/2026-10-23-component-baseline/brief.md`、`history/decisions/2026-10-23-skill-system-upgrade.md`。
- 依赖准入：`design/dependencies.md`（清单 + 程序）；编码防御规则：`design/code-refactoring.md`；测试方法：`design/debugging-and-testing.md`。
- **变更规则**：改页面边界、数据所有权、CMP 操作或共享契约 → 先按 `arch-design-spec` 定级；P1 需人确认，更新对应模块卡 + 本文 + `check-docs`，再动代码。新增页面必须登记组件卡与验证入口，禁止静默扩页。
