---
layer: design
module: schedule-data
component: CMP-schedule-data
requirement: REQ-0047
scenario: SCN-0032
status: active
updated: 2026-12-26
---

# 计划任务数据服务

> 导航：运行与运营 / 计划任务、触发器　|　形态：L1 数据服务（无页面）　|　前置：`design/architecture.md`、`CMP-schedules`、`design/components/bff/spec.md`

## 0 模块卡

- 状态：active（2026-12-26 实现，覆盖 `SCN-0032`–`SCN-0034`）
- 单元 / 层：组件 / L1 计划任务与定时触发器数据服务
- 业务价值：为触发器页、计划任务页与计划任务详情提供唯一 API-71–84 读写入口；没有它，三个页面会各自 `fetch`，端点、`If-Match`、查询编码与错误词表会漂移。
- 负责 / 不负责：负责触发器（`listTriggers/getTrigger/createTrigger/updateTrigger/setTriggerEnabled/deleteTrigger`）、计划任务（`listTasks/getTask/createTask/updateTask/setTaskEnabled/deleteTask`）、手动执行（`executeTask`）、执行记录（`listExecutions`）的端点映射、查询参数编码、`If-Match` 透传、错误归一与 `fieldError` 取字段；不负责周期计算、`nextFireAt` 展示、时间格式化、表单渲染、Toast/路由、轮询节奏、运行状态与结果（`CMP-run-data`）、触发器事实历史。
- 内部逻辑：`shared/http` 发请求；`listTriggers({enabled,limit,offset})` 只透传后端支持的查询；`listTasks({triggerId,workflowId,enabled,limit,offset})` 同理；`createTrigger/createTask` 发 POST，成功返回 `{id,revision}`（不假设完整对象），之后由页面 GET；`update*` 用 PATCH 并带 `If-Match`，只发调用方给的字段；`set*Enabled` 用 PATCH `/{id}/enabled` 带 `{enabled}` 与 `If-Match`；`delete*` 用 DELETE 带 `If-Match`；`executeTask(id, macroTime)` 不需要 If-Match，`macroTime` 省略时**不发请求体**，提供时发送 `{macroTime}`；`listExecutions(taskId, {limit,offset})` 按后端返回顺序透传。错误为 `ApiError{status,code,details,issues}`。`errorText` 按 400/404/409/428/0/5xx 与 `name_conflict` / `revision_conflict` / `referenced` / `invalid_state`+`no_future_occurrence` 归一；`fieldError` 从 `details.issues` 或 `details.field` 取第一条字段错误（field 名字如 `name`、`config.timezone`、`config.recurrence.weekdays`、`workspacePath`、`intentTemplate`），供表单标注。
- 数据所有权：触发器、计划任务、自动执行记录的唯一写入方都是编排侧后端（API-71–84）；本服务不缓存、不推断 revision、不改 DTO；`nextFireAt`、`revision`、一次性自动停用、`attempts`、`error`、`runId` 均由后端给出，本服务原样透传；手动执行产生的运行归现有运行编排服务所有，本服务只返回 `runId`，不读运行状态。无本地持久化。
- 公开契约：`createScheduleData()` 返回 `listTriggers、getTrigger、createTrigger、updateTrigger、setTriggerEnabled、deleteTrigger、listTasks、getTask、createTask、updateTask、setTaskEnabled、deleteTask、executeTask、listExecutions`；另导出 `errorText(err)`、`fieldError(err)`、`EXECUTION_STATE`、`ACTIVE_EXECUTION_STATES`。不变量：除创建与执行外所有写操作必带 `If-Match`；创建/更新响应只有 `{id,revision}`，页面重新 GET；更新请求不得含 `enabled`，`type` 不更新；`enabled` 查询只传布尔字面量 `true` / `false`；`limit` 默认 50、最大 200，`offset>=0`；不带 `q`、`sort`；`executeTask` 省略 `macroTime` 时无 body、不写执行记录；列表按后端返回顺序，不重排。
- 依赖：`shared/http`（`request`/`ApiError`，含 `ifMatch` 包装与错误 details 保留）、`shared/reference-text.js`（`scheduled_task` 引用文案）；不依赖 `DF`、页面、`MOCK`、`CMP-run-data`。
- 冷热属性：冷（管理面交互，无后端高频路径）；无重试、无后台轮询；失败快速返回，轮询由页面控制。
- 变化轴：API-71–84 端点/DTO、查询参数、错误码与状态词表；所有外部契约变化集中在本文件。
- 验证入口：`node --test tests/shared/schedule-data.test.js`；`node tools/verify-scheduled-tasks.js`（Playwright，SCN-0032–0034 通过页面路径验证）；`node tools/verify-scheduled-tasks.js` 的真实请求日志断言 `If-Match`、查询编码、POST/PATCH 请求体与无请求体的 execute。 2026-12-26 已通过：schedule-data 9/9 + schedule-model 10/10，SCN-0032–0034 21/21。
- 验证计划：端点与查询编码（布尔字面量、limit/offset、无 q/sort）→ 数据单测；`If-Match` 透传与 428/409 → 单测与场景；`update` 只带字段、`enabled` 不在 PATCH → 单测；`executeTask` 有无 macroTime 的 body → 单测；错误文案与 `fieldError` → 单测 + 场景；`referenced` 的 scheduled_task 引用 → 场景（触发器/工作流/Harness）。
- 预算：源码约 8 KB，单测约 6 KB；上限 120k token。
- 单独运行：`node --test tests/shared/schedule-data.test.js`。
- 删除测试：删除后三个页面只能各自拼 `/api/v1/triggers`、`/scheduled-tasks`、`/executions`，端点、If-Match 与错误映射会复制到页面；故保留独立数据层。
- 已知偏差：`shared/http` 的 `request` 只返回 JSON 体，不返回 `Location` 响应头；页面只用响应里的 `id`/`runId`，创建后 GET 详情，不依赖 Location；`errorText` 对 428 显示「缺少版本条件，请刷新后重试」以防真实漏头时可被发现，但页面不自造 428 业务分支；`revision` 只在管理写入时递增，自动调度推进 `nextFireAt` 不递增，本服务不据此缓存或判断。

## 1 端点映射

| API | 方法 | 路径 | 用途 | 成功 |
|---|---|---|---|---|
| API-71 | POST | `/api/v1/triggers` | 创建触发器 | 201 `ScheduleMutationResult` + `Location` |
| API-72 | GET | `/api/v1/triggers` | 触发器列表（`enabled`、`limit`、`offset`） | 200 `TriggerList` |
| API-73 | GET | `/api/v1/triggers/{id}` | 触发器详情 | 200 `TriggerView` |
| API-74 | PATCH | `/api/v1/triggers/{id}` | 更新名称/配置（带 If-Match） | 200 `ScheduleMutationResult` |
| API-75 | PATCH | `/api/v1/triggers/{id}/enabled` | 启用/停用（带 If-Match，body `{enabled}`） | 200 `ScheduleMutationResult` |
| API-76 | DELETE | `/api/v1/triggers/{id}` | 删除（带 If-Match） | 204 |
| API-77 | POST | `/api/v1/scheduled-tasks` | 创建计划任务 | 201 `ScheduleMutationResult` + `Location` |
| API-78 | GET | `/api/v1/scheduled-tasks` | 计划任务列表（`triggerId`、`workflowId`、`enabled`、`limit`、`offset`） | 200 `ScheduledTaskList` |
| API-79 | GET | `/api/v1/scheduled-tasks/{id}` | 计划任务详情（含 `intentTemplate`） | 200 `ScheduledTaskView` |
| API-80 | PATCH | `/api/v1/scheduled-tasks/{id}` | 更新绑定/模板（带 If-Match） | 200 `ScheduleMutationResult` |
| API-81 | PATCH | `/api/v1/scheduled-tasks/{id}/enabled` | 启用/停用（带 If-Match，body `{enabled}`） | 200 `ScheduleMutationResult` |
| API-82 | DELETE | `/api/v1/scheduled-tasks/{id}` | 删除（带 If-Match） | 204 |
| API-83 | POST | `/api/v1/scheduled-tasks/{id}/execute` | 立即执行（无 If-Match，body 可空或 `{macroTime}`） | 201 `{runId}` + `Location` |
| API-84 | GET | `/api/v1/scheduled-tasks/{id}/executions` | 自动执行记录（`limit`、`offset`，按 scheduledFor 倒序） | 200 `ScheduledExecutionList` |

## 2 状态词表与错误映射

- `ScheduledExecutionState`：`pending`→「待启动」、`starting`→「启动中」、`started`→「已启动」、`failed`→「启动失败」。`ACTIVE_EXECUTION_STATES = ['pending','starting']` 仅用于是否继续页面轮询；`started` 只表示运行已创建，不是运行完成。
- 400 `validation_error`：`errorText` 返回 `details.field` 或 `issues` 的说明；`fieldError(err)` 返回 `{field, message}`，页面按字段标错并保留输入。`details.field` 可为 `name`、`config.timezone`、`config.recurrence.kind`、`config.recurrence.time`、`config.recurrence.weekdays`、`config.recurrence.anchorDate`、`config.recurrence.dayOfMonth`、`triggerId`、`workflowId`、`harnessId`、`workspacePath`、`intentTemplate`、`body`。
- 404 `not_found`：触发器/计划任务/工作流/Harness 不存在或已删除；页面刷新列表或显示「不存在」并保留返回入口。
- 409 `name_conflict`：名称已存在（大小写不敏感）；标 `name` 字段、保留输入。
- 409 `revision_conflict`：`details.currentRevision` 与提示「数据已被其他操作修改」；不静默覆盖。
- 409 `referenced`：`details.references`，`scheduled_task` 显示为「计划任务」并可跳到计划任务详情；`run` 仍按现有「有未结束的运行正在使用该资产」文案。
- 409 `invalid_state` + `details.reason=no_future_occurrence`：一次性触发时间已过，不能重新启用；不自动重试。
- 428 `precondition_required`：实现漏 `If-Match`，作为实现缺陷修请求，不当业务文案。
- 0 / 502 / 503：BFF 或后端不可用；404/400/409 不重试。
