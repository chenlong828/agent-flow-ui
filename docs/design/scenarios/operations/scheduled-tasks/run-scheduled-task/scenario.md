---
layer: design
module: schedules
status: verified
flow: scheduled-tasks
scenario: SCN-0034
execution: playwright
updated: 2026-12-26
---

# SCN-0034 计划任务执行与记录

> 需求：`REQ-0047`。计划任务详情 `scheduled-task-detail.html?id=` 展示原文模板、下次触发与自动执行记录，并提供「立即执行」（API-83）与执行记录（API-84）；运行真实状态仍打开现有运行详情。

## 入口

- `CMP-schedules/pages/scheduled-task-detail.html?id=<uuid>`
- `CMP-schedules/assets/js/pages/scheduled-task-detail.js#init`
- `CMP-schedule-data/assets/js/schedule/data.js`
- `CMP-instances/pages/instance-detail.html?id=<runId>`（运行结果的唯一入口）

## 运行序

1. 从计划任务列表的名称或「执行记录」进入详情，或用 `?id=` 直达。页面 `GET /scheduled-tasks/{id}` 取完整任务（含 intentTemplate、revision）并读取关联触发器名称/`nextFireAt`；缺 id 或 404 显示错误与返回入口，其他失败显示错误与重试。顶部操作是编辑、启用/停用、立即执行、删除。
2. 信息区显示名称、启停状态、触发器、工作流、Harness、工作区、更新时间与下一次自动触发及原因（规则同 SCN-0033）。「Intent 模板」按原文显示（保留换行与原样宏，不渲染 Markdown、不把预览写回），列出 `{{date}}`、`{{time}}`、`{{datetime}}`、`{{workspacePath}}` 的渲染含义和触发时区；本地预览（若有）必须标「仅预览，最终以后端渲染为准」。
3. 「自动执行记录」调用 `GET /scheduled-tasks/{id}/executions?limit=50&offset=0`，按 `scheduledFor` 倒序展示（不重排）。每条显示预定触发时间（触发时区）、`state`（`pending` 待启动 / `starting` 启动中 / `started` 已启动 / `failed` 启动失败）、`attempts`、`startedAt`（有则显示）、`runId` 的「打开运行」链接或 `error.message`；`started` 明确「运行已创建，不等于运行完成」，`start_unknown` 提示「可能已创建运行，请到运行列表核对或使用手动执行兜底」。没有状态筛选参数、没有重试/取消记录按钮；空态说明「立即执行不会出现在这里」。
4. 执行记录没有 SSE：打开详情或点刷新时重载；页内存在 `pending` / `starting` 时每 3 秒重载执行记录，返回没有这两个状态后停止。列表加载失败显示错误与重试，不清空已展示的详情头；切换页面/离开后不写回。
5. 「立即执行」确认框写清：创建一次运行、进入现有运行队列、人工节点按运行现有规则等待、不写自动执行记录。确认框有可选的「指定宏时间」；勾选后必须填 RFC 3339 时间（带 `Z` 或偏移），省略时为服务端当前时间。两者都只影响日期时间宏，不延迟启动；提交 `POST /scheduled-tasks/{id}/execute`（无需 If-Match，无 macroTime 时请求体为空）。任务或触发器停用仍可执行。成功后用返回的 `runId` 显示「打开运行」入口（`instance-detail.html?id=<runId>`）及「本次手动执行不计入下方记录」的提示；失败按后端 `run.start` 错误显示、不写失败记录、不自动重试。
6. 删除确认说明只删任务与执行记录、不取消已启动或等待中的运行；删除成功回计划任务列表。过期的一次性触发器启用失败按 SCN-0032 的 409 文案展示。

## 不可变引用

- 编排侧 `API-83` `executeScheduledTask`（201 `{runId}` + `Location`）与 `API-84` `listScheduledTaskExecutions` 的 DTO 与分页语义：`ScheduledExecutionView` 的 `{id,taskId,triggerId,scheduledFor,state,attempts,runId,error,createdAt,startedAt}` 字段不得假设有运行状态/结果字段。
- 自动执行记录只表示「运行是否创建成功」；运行状态、人工节点与最终结果只从现有 `API-43` 运行详情读取（`CMP-instances`）。
- 手动执行是单个任务立即启动一次运行：不写 `scheduled_execution`、不延迟到 `macroTime` 启动；不改 `run.start`、运行队列与人工等待语义。

## 测试

执行层：Playwright WebKit + fake B1（scheduled 执行记录与运行启动夹具）。可执行：`node tools/verify-scheduled-tasks.js SCN-0034`。最近一次执行：2026-12-26，6/6 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0034-T1 | 正 | 详情展示完整 intent 原文与四个宏说明、触发时区、下次触发与任务信息；从列表名称/执行记录可进入；没有把模板 Markdown 渲染后回写 | `tools/verify-scheduled-tasks.js#scn0034T1` |
| SCN-0034-T2 | 正 | 执行记录展示四种状态、尝试次数、预定触发时间与错误：`started` 标「已启动」并给运行链接，`failed` 显示错误，`start_unknown` 给不确定提示，不把启动成功当运行完成 | `tools/verify-scheduled-tasks.js#scn0034T2` |
| SCN-0034-T3 | 正 | 有「待启动」/「启动中」记录时按 3 秒轮询执行记录；后端变为 `started` 后页面更新且停止轮询；手动刷新按当前 offset 重载 | `tools/verify-scheduled-tasks.js#scn0034T3` |
| SCN-0034-T4 | 正 | 「立即执行」确认框写清不入执行记录；可选「指定宏时间」提交 `{macroTime}` 原样、不延迟启动；不勾选时请求体为空；停用的任务仍可执行；成功显示「打开运行」与「不计入记录」提示且列表不变 | `tools/verify-scheduled-tasks.js#scn0034T4` |
| SCN-0034-T5 | 反 | 立即执行遇到 run.start 4xx/409 时展示后端错误、不写执行记录、不自动重试；执行记录加载失败显示错误与重试且不清空详情 | `tools/verify-scheduled-tasks.js#scn0034T5` |
| SCN-0034-T6 | 反 | 缺少 id 或任务 404 显示「任务不存在或已删除」与返回入口，不发起执行记录请求；状态筛选/重试按钮不存在 | `tools/verify-scheduled-tasks.js#scn0034T6` |
