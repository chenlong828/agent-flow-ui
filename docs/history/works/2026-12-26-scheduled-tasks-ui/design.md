---
layer: history
module: global
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-scheduled-tasks-ui
level: P1
---

# 设计：计划任务与定时触发器 UI

> 状态：2026-12-26 用户讨论定稿。定稿以 `REQ-0047` 与 `CMP-schedules` / `CMP-schedule-data` 规格为准；本文件记录取舍与确认依据。

## 1 结论

用户 2026-12-26 确认：触发器与计划任务各自一个一级导航入口（运行与运营下）；两个列表用与运行列表一致的两行条目；立即执行确认框带可选「指定宏时间」。计划任务详情保持独立页，承载 intent 原文与执行记录。

## 2 候选与取舍

| 候选 | 结构 | 取舍 |
|---|---|---|
| A（采用）两个一级入口 + 一个页面组件 + 一个数据服务 | `triggers.html`、`scheduled-tasks.html`、`scheduled-task-detail.html` 同属 `CMP-schedules`；API-71–84 归 `CMP-schedule-data` | 触发器与计划任务是同一业务域的两个资源，共享周期/时间/宏展示、错误归一与表单约定；两个入口各自直达；数据服务是唯一写入口，避免三页直连端点 |
| B 三个独立页面组件 | 每个页面各自成组件 | 列表/表单/错误处理会复制三份；一个写入契约的变更要改三个组件；无收益 |
| C 一个混合页面 + 一个混合表单 | 触发器与计划任务都在一个页内 | 用户明确要求分开；两个资源的启停、创建、删除语义不同，混合表单会掩盖「何时」与「做什么」的边界 |
| D 页面直连 API | 不抽出数据服务 | 端点、If-Match、query 编码与错误文案会在三页漂移；无法通过单元测试固定契约 |

页面内拆分：`assets/js/schedule/model.js`（无 DOM 的周期文案、时区格式化、下一次触发原因、路径与字节校验）、`assets/js/schedule/task-form.js`（列表与详情共用表单）、`assets/js/pages/{triggers,scheduled-tasks,scheduled-task-detail}.js`（页面编排）。共享模块 `assets/js/shared/workspace-picker.js` 从 `instances.js` 抽出，发起运行与计划任务表单共用；DOM id 与行为保持不变。

## 3 组件地图与依赖

| 调用方 | 被调方 | 契约 | 同步/异步 | 说明 |
|---|---|---|---|---|
| `CMP-schedules` 三页 | `DF` | 外壳、两行条目、弹窗、字段 | 同步 | 页面只能用自己的 HTML 加载自己的 JS |
| `CMP-schedules` 三页 | `schedule/data` | API-71–84 的 14 个操作 | 异步 HTTP | 唯一写入口；页面不直接 fetch |
| `CMP-schedules` 三页 | `schedule/model` | 周期摘要、时区格式化、nextFire 原因、校验、字段错误 | 同步纯函数 | 无 DOM/网络 |
| `CMP-schedules` | `workflow/data` | `list({limit:200})` | 异步 | 只取名称/ID 做联查 |
| `CMP-schedules` | `api.js` | `list('harness')` | 异步 | 只取名称/停用状态做联查与选择 |
| `CMP-schedules` | `shared/workspace-picker` | `workspacePickerHtml`、`mountWorkspacePicker` | 同步 | 复用发起运行选择器；不默认带历史路径 |
| `CMP-instances` | `shared/workspace-picker` | 同上 | 同步 | 原有发起运行代码改用共享模块，行为不变 |
| `CMP-schedules` 详情 | 现有运行页 | 只拼 `instance-detail.html?id=` | URL | 不复制运行状态与结果 |
| `CMP-schedules` | 计划任务 / 触发器写后 | GET 列表/详情 | 异步 | 写响应只有 `{id,revision}`，不假设完整对象 |

数据所有权：触发器、计划任务、执行记录的唯一写入方是编排侧（API-71–84）；`nextFireAt`、`revision`、`attempts`、`error`、`runId` 只读后端 DTO。前端不缓存 DTO；`localStorage` 只经 `launch-prefs` 读写最近工作区路径（UI 偏好），不写其他键；无 MOCK。

## 4 契约与错误

- 写操作（除创建与 execute）带 `If-Match: "<revision>"`；PATCH 只传变化字段，更新不带 `enabled`，`type` 只创建时传，启停走独立 `/enabled`。写后重新 GET，修订冲突不静默覆盖、保留输入。
- `nextFireAt` 只从触发器的服务端字段读取；按 `config.timezone` 用 `Intl.DateTimeFormat` 展示，旁边带 IANA 时区名。只有任务与触发器都启用时才显示时间，否则分别显示停用原因。
- 列表只使用后端的 `enabled` / `triggerId` / `workflowId` 过滤与 `limit` / `offset` 分页；不搜 `q`、不排序、不本地过滤；名称按已加载列表按 ID 联查、缺失显示 ID。
- `execute` 的 `macroTime` 只在用户勾选「指定宏时间」时发送（RFC 3339，带 Z 或偏移），不延迟启动；不写 scheduled_execution，不新增运行状态/结果副本。
- 错误文案：400 `validation_error` 按 `details.field` / `issues` 标字段；409 `name_conflict` 标名称；409 `revision_conflict` 用 `details.currentRevision` 提示；409 `invalid_state` + `no_future_occurrence` 给过期一次性提示；409 `referenced` 展示 `scheduled_task` 引用并跳转；428 是客户端漏头，不做业务提示。

## 5 交互与布局（用户确认后）

- 两行条目：首行名称、启停状态、更新时间（任务）；第二行触发器 / 工作流 / Harness / 工作区 / 下一次自动触发 / 操作。参照 `instances.html` 的 `.in-item` 行样式，不新造表格。
- 计划任务列表操作：立即执行、执行记录；编辑、启用/停用、删除收进「更多」菜单。触发器列表操作：编辑、启用/停用、删除。
- 新建/编辑弹窗：计划任务宽弹窗；intent 模板为原文 textarea（等宽、保留换行与 `{{...}}` 宏），不做所见即所得；四个宏有说明、可插入（点击时插入光标处），可折叠本地预览并标「仅预览，最终以后端渲染为准」；UTF-8 字节数上限 262144。
- 触发器弹窗：时区 IANA 选择（默认浏览器时区并明确标注，可改）、周期类型、按类型变化的字段、创建才有的初始启停；`time` 为 24 小时制时/分下拉，`weekdays` 提交 1–7。
- 详情页：头部返回、编辑、启停、立即执行、删除；信息区 + 原文模板 + 自动执行记录。存在 pending/starting 时每 3 秒轮询执行记录，消失后停止。
- 删除：任务确认文案写清只删任务与执行记录、不取消已有运行；触发器确认说明被计划任务引用不能删、停用任务也算引用；工作流/Harness 删除确认文字同步提示计划任务也可引用。

## 6 测试计划

| 层 | 内容 |
|---|---|
| 数据单测 | `tests/shared/schedule-data.test.js`：14 个端点方法路径/方法/查询编码、If-Match 包装、PATCH 不带 enabled、execute 有无 macroTime、错误文案与 fieldError |
| 模型单测 | `tests/shared/schedule-model.test.js`：五种周期摘要、时区格式化（固定时区）、nextFire 原因、路径形状与字节校验 |
| 场景 | `tools/verify-scheduled-tasks.js` + `tools/fake-b1.js` 的 scheduled 夹具：SCN-0032（7）、SCN-0033（8）、SCN-0034（6） |
| 回归 | `npm run test:smoke`（20 页）、`npm run test:client-workspaces`、`npm run test:scenarios`、`npm run test:workflow`、`npm run test:gate` |
| 架构/文档 | `check:docs`、`docs:index:check`、`check:architecture`、`check:deps`、`check:scenario-trace` |

## 7 风险与开放问题

- 共享 picker 抽取是回归热点：保持 `instances.js` 的 DOM id（`rn-path*`）与默认路径写入逻辑不变；`verify-m1-scenarios` 与 `verify-client-workspaces` 均覆盖发起运行。
- 时区格式化依赖浏览器 `Intl`；不支持某个 IANA 名时按原始 ISO 显示并保留时区名，不自行换算。
- 计划任务列表需要多次列表联查（触发器/工作流/Harness 各最多 200）；列表超过 200 时名称查不到显示 ID，后端无按 ID 列表接口；不为此做 N+1。
- 不做人工 Safari 走查，不宣称跨浏览器全兼容；沿用项目「Safari 人工走查为发布门禁」的未完成项。
- P1 之外无可预见的开放问题；实现中如出现与确认结论冲突的取舍，停下先更新设计。
