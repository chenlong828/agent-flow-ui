---
layer: design
module: schedule-data
component: CMP-schedule-data
requirement: REQ-0047
scenario: SCN-0032
status: active
updated: 2026-12-26
---

# 预定义任务与触发器数据服务

> 导航：运行与运营 / 预定义任务、触发器　|　形态：L1 数据服务（无页面）　|　前置：`design/architecture.md`、`CMP-schedules`、`design/components/bff/spec.md`

## 0 模块卡

- 状态：active（2026-12-26 按「预定义任务 + 触发器任务绑定」模型重写，覆盖 `SCN-0032`–`SCN-0034`）
- 单元 / 层：组件 / L1 预定义任务、触发器与触发器任务绑定数据服务
- 业务价值：为预定义任务列表/详情、触发器列表/详情与绑定详情提供唯一 API-71–API-87 读写入口；没有它，五个页面会各自 `fetch`，端点、`If-Match`、查询编码与错误词表会漂移。
- 负责 / 不负责：负责触发器（`listTriggers/getTrigger/createTrigger/updateTrigger/setTriggerEnabled/deleteTrigger`）、预定义任务（`listPredefinedTasks/getPredefinedTask/createPredefinedTask/updatePredefinedTask/deletePredefinedTask`）、触发器任务绑定（`listTriggerTasks/createTriggerTask/setTriggerTaskEnabled/deleteTriggerTask`）、立即执行（`executeTriggerTask`）、执行记录（`listTriggerExecutions`）的端点映射、查询编码、`If-Match` 透传、列表全量分页辅助（`listAllPredefinedTasks`/`listAllTriggerTasks`）、错误归一与 `fieldError` 取字段；不负责周期计算、`nextFireAt` 展示、时间格式化、表单渲染、Toast/路由、轮询节奏、运行状态与结果（`CMP-run-data`）、触发器事实历史。
- 内部逻辑：`shared/http` 发请求；`listTriggers({enabled,limit,offset})`、`listPredefinedTasks({workflowId,harnessId,limit,offset})`、`listTriggerTasks(triggerId,{limit,offset})`、`listTriggerExecutions(triggerTaskId,{limit,offset})` 只透传后端支持的查询；`createTrigger/createPredefinedTask/createTriggerTask` 发 POST（创建绑定不需要 If-Match，body 只带 `predefinedTaskId` 与可省 `enabled`）；`updateTrigger` / `updatePredefinedTask` 用 PATCH 并带 `If-Match`，只发调用方给的字段；`setTriggerEnabled` / `setTriggerTaskEnabled` 用 `/{id}/enabled` 带 `{enabled}` 与各自对象 revision 的 If-Match；`deleteTrigger` / `deletePredefinedTask` / `deleteTriggerTask` 用 DELETE 带 If-Match；`executeTriggerTask(id, macroTime)` 不需要 If-Match，`macroTime` 省略时**不发请求体**，提供时发送 `{macroTime}`；`listAllPredefinedTasks` / `listAllTriggerTasks` 按 `limit=200` 循环 offset 直到 total；错误为 `ApiError{status,code,details,issues}`。
- 数据所有权：触发器、预定义任务、触发器任务绑定、执行记录的唯一写入方都是编排侧后端（API-71–87）；本服务不缓存任何 DTO、不推断 revision、不映射字段；`nextFireAt`、`revision`、一次性自动停用、`attempts`、`error`、`runId` 都原样透传；手动执行产生的运行归现有运行编排服务所有，本服务只返回 `runId`；无本地持久化。预定义任务没有 `enabled`；绑定只含引用与启停。
- 公开契约：`createScheduleData()` 返回 17 个操作：`listTriggers、getTrigger、createTrigger、updateTrigger、setTriggerEnabled、deleteTrigger、listPredefinedTasks、getPredefinedTask、createPredefinedTask、updatePredefinedTask、deletePredefinedTask、listTriggerTasks、createTriggerTask、setTriggerTaskEnabled、deleteTriggerTask、executeTriggerTask、listTriggerExecutions`，另含 `listAllPredefinedTasks` / `listAllTriggerTasks`；模块导出 `errorText(err)`、`fieldError(err)`、`EXECUTION_STATE`、`ACTIVE_EXECUTION_STATES`。不变量：除创建与手动执行外的写操作必带 If-Match（绑定用绑定自己的 revision）；创建/更新/启停响应只有 `{id,revision}`，页面重新 GET；更新请求不得含 `enabled`（绑定无通用 PATCH），预定义任务不接受 `triggerId`/`enabled`/`autoConfirm`；`enabled` 查询只传布尔字面量 `true` / `false`；`limit` 默认 50、最大 200，`offset>=0`；无 `q`、无 `sort`；`executeTriggerTask` 省略 `macroTime` 时无 body、不写执行记录；旧 `/scheduled-tasks` 不在本服务中出现。
- 依赖：`shared/http`（`request`/`ApiError`，含 `ifMatch` 包装与错误 details 保留）、`shared/reference-text.js`（`predefined_task` / `trigger` 引用文案）；不依赖 `DF`、页面、`MOCK`、`CMP-run-data`、`CMP-workflow-data`。
- 冷热属性：冷（管理面交互，无后端高频路径）；无重试、无后台轮询；失败快速返回，轮询由页面控制。
- 变化轴：API-71–87 端点/DTO、查询参数、错误码与状态词表，以及绑定与预定义任务的关系；所有外部契约变化集中在本文件。
- 验证入口：`node --test tests/shared/schedule-data.test.js`（11/11）、`node --test tests/shared/schedule-model.test.js`（10/10）、`node tools/verify-scheduled-tasks.js`（SCN-0032–0034，25/25）；`node tools/verify-scheduled-tasks.js` 的请求日志断言 If-Match、查询编码、POST/PATCH 请求体与无请求体的 execute。2026-12-26 已通过。
- 验证计划：17 个端点与查询编码（布尔字面量、limit/offset、无 q/sort）→ 数据单测；If-Match 透传与 428/409 → 单测与场景；`update` 只带字段、预定义任务无 enabled/triggerId → 单测；`executeTriggerTask` 有无 macroTime 的 body → 单测 + 场景；`listAll*` 分页拼接 → 单测；错误文案与 `fieldError`（`predefinedTaskId` 等） → 单测 + 场景；`predefined_task` / `trigger` 引用 → 单测 + 场景。
- 预算：源码约 9 KB、单测约 9 KB；上限 120k token。
- 单独运行：`node --test tests/shared/schedule-data.test.js`。
- 删除测试：删除后五个页面只能各自拼 `/api/v1/triggers`、`/predefined-tasks`、`/trigger-tasks`、`/executions`，端点、If-Match 与错误映射会复制到页面；故保留独立数据层。
- 已知偏差：`shared/http` 的 `request` 不返回 `Location` 响应头，页面只用响应里的 `id`/`runId`，不依赖 Location；没有单条绑定的 GET 端点，绑定详情靠 `listTriggers/{id}/tasks` 按 ID 找；预定义任务列表可能分页，需要名称索引或全量 helper；`errorText` 对 428 显示「缺少版本条件，请刷新后重试」用于暴露漏头，页面不自造 428 业务分支；`revision` 只在管理写入时递增，自动调度推进 `nextFireAt` 不递增，修改预定义任务也不递增绑定 revision。

## 1 端点映射

| API | 方法 | 路径 | 用途 | 成功 |
|---|---|---|---|---|
| API-71 | POST | `/api/v1/triggers` | 创建触发器（`type:"timer"` + `config` + `enabled?`） | 201 `ResourceMutationResult` + `Location` |
| API-72 | GET | `/api/v1/triggers` | 触发器列表（`enabled`、`limit`、`offset`） | 200 `TriggerList` |
| API-73 | GET | `/api/v1/triggers/{id}` | 触发器详情 | 200 `TriggerView` |
| API-74 | PATCH | `/api/v1/triggers/{id}` | 更新名称/配置（带 If-Match） | 200 `ResourceMutationResult` |
| API-75 | PATCH | `/api/v1/triggers/{id}/enabled` | 触发器启停（带 If-Match，body `{enabled}`） | 200 `ResourceMutationResult` |
| API-76 | DELETE | `/api/v1/triggers/{id}` | 删除触发器（被绑定引用则 409，带 If-Match） | 204 |
| API-77 | POST | `/api/v1/predefined-tasks` | 创建预定义任务（无 triggerId/enabled/autoConfirm） | 201 `ResourceMutationResult` + `Location` |
| API-78 | GET | `/api/v1/predefined-tasks` | 预定义任务列表（`workflowId`、`harnessId`、`limit`、`offset`） | 200 `PredefinedTaskList` |
| API-79 | GET | `/api/v1/predefined-tasks/{id}` | 预定义任务详情（含 `intentTemplate`） | 200 `PredefinedTaskView` |
| API-80 | PATCH | `/api/v1/predefined-tasks/{id}` | 更新定义（带 If-Match） | 200 `ResourceMutationResult` |
| API-81 | DELETE | `/api/v1/predefined-tasks/{id}` | 删除定义（被绑定时 409，带 If-Match） | 204 |
| API-82 | GET | `/api/v1/triggers/{id}/tasks` | 绑定列表（含停用，按 createdAt 升序，limit/offset） | 200 `TriggerTaskList` |
| API-83 | POST | `/api/v1/triggers/{id}/tasks` | 创建绑定（body `{predefinedTaskId, enabled?}`，无 If-Match） | 201 `ResourceMutationResult` + `Location` |
| API-84 | PATCH | `/api/v1/trigger-tasks/{id}/enabled` | 绑定启停（带绑定自己的 If-Match，body `{enabled}`） | 200 `ResourceMutationResult` |
| API-85 | DELETE | `/api/v1/trigger-tasks/{id}` | 解绑（带绑定 If-Match，级联删该绑定执行记录） | 204 |
| API-86 | POST | `/api/v1/trigger-tasks/{id}/execute` | 立即执行绑定（无 If-Match，body 可空或 `{macroTime}`） | 201 `{runId}` + `Location` |
| API-87 | GET | `/api/v1/trigger-tasks/{id}/executions` | 绑定自动执行记录（limit/offset，scheduledFor 倒序） | 200 `TriggerExecutionList` |

## 2 状态词表与错误映射

- `TriggerExecutionState`：`pending`→「待启动」、`starting`→「启动中」、`started`→「已启动」、`failed`→「启动失败」。`ACTIVE_EXECUTION_STATES = ['pending','starting']` 只用于是否继续页面轮询；`started` 只表示运行已创建，不是运行完成。
- 400 `validation_error`：`errorText` 返回 `details.field` 或 `issues` 的说明；`fieldError(err)` 返回 `{field, message}`，页面按字段标错并保留输入。可能字段：`name`、`config.timezone`、`config.recurrence.*`、`workflowId`、`harnessId`、`workspacePath`、`intentTemplate`、`predefinedTaskId`（重复绑定/未知绑定字段）、`enabled`、`triggerId`、`body`。
- 404 `not_found`：触发器 / 预定义任务 / 绑定 / 工作流 / Harness 不存在；页面刷新/回列表；旧 `/scheduled-tasks` 也 404。
- 409 `name_conflict`：名称已存在（大小写不敏感）；标 `name` 字段并保留输入。
- 409 `revision_conflict`：`details.currentRevision` 与提示；不静默覆盖。
- 409 `referenced`：`details.references` 中 `predefined_task`（删除触发器被绑定引用、删除工作流/Harness 被预定义任务引用）或 `trigger`（删除被绑定的预定义任务）显示对应中文标签与详情链接；`run` 仍按现有「有未结束的运行正在使用该资产」文案。
- 409 `invalid_state` + `details.reason=no_future_occurrence`：一次性触发时间已过，不能重新启用；不自动重试。
- 428 `precondition_required`：实现漏 If-Match，作为实现缺陷修请求，不当业务文案。
- 0 / 502 / 503：BFF 或后端不可用；400/404/409 不重试。
