---
layer: design
module: schedules
status: verified
flow: scheduled-tasks
scenario: SCN-0033
execution: playwright
updated: 2026-12-26
---

# SCN-0033 计划任务管理

> 需求：`REQ-0047`。导航的「计划任务」一级入口对应 `pages/scheduled-tasks.html`，详情/编辑页为 `pages/scheduled-task-detail.html?id=`；接口与语义依据后端 `ui-handoff.md`（API-77–API-82）。

## 入口

- `CMP-schedules/pages/scheduled-tasks.html`
- `CMP-schedules/pages/scheduled-task-detail.html`
- `CMP-schedules/assets/js/pages/scheduled-tasks.js#init`
- `CMP-schedules/assets/js/schedule/task-form.js#openTaskForm`
- `CMP-schedule-data/assets/js/schedule/data.js`

## 运行序

1. 从左侧「运行与运营 → 计划任务」进入。页面调用 `GET /api/v1/scheduled-tasks`（默认 `limit=50&offset=0`，按触发器/工作流/启停过滤），按后端返回顺序展示两行条目：名称、任务启停、触发器、工作流、Harness、工作区、更新时间、下一次自动触发与操作。触发器、工作流、Harness 的名称用已加载列表按 ID 联查，查不到时显示 ID；不使用摘要里不存在的字段。
2. 「下一次自动触发」只读 `trigger.nextFireAt`：仅当任务与触发器都启用且 `nextFireAt != null` 时显示时间（按触发器时区并附 IANA 时区名）；任务停用显示「任务已停用」，触发器停用显示「触发器已停用」，都停用显示「任务与触发器均已停用」，其余空值显示「无下一次触发」。不自行推算下一次时间。
3. 筛选只提供触发器、工作流、状态三项（服务端 `triggerId` / `workflowId` / `enabled`）；不放搜索框。`limit` 最大 200、`offset>=0`，改筛选重置 offset、分页使用 `total`。空态给新建计划任务入口；加载失败显示错误与重试。
4. 新建计划任务弹窗包含名称、触发器、工作流、Harness、工作区、intent 模板与初始启停（无 `autoConfirm`）。工作区复用发起运行的「已登记工作区 + 最近路径 + 手输」选择器；不默认带出某条历史路径，仅做路径形状校验并明确「不检查目录存在 / Harness 绑定」。工作流/Harness/触发器已停用时给黄色提前提示但不阻挡保存。intent 为原文 textarea，保留四个宏原样，提示 UTF-8 字节上限（262144），可折叠本地预览并固定标注「仅预览，最终以后端渲染为准」。提交 `POST /scheduled-tasks` 的 `name/triggerId/workflowId/harnessId/workspacePath/intentTemplate` 与创建时的 `enabled`；保存成功后重新 GET 列表。
5. 编辑前必须 `GET /scheduled-tasks/{id}` 取详情以回填完整 intent 模板与最新 revision；`PATCH /scheduled-tasks/{id}` 带 `If-Match: "<revision>"`，只传变化字段，不带 `enabled`（无 `type` 字段）。未改任何字段时不发空 PATCH。成功后重新 GET 列表/详情。
6. 启停走 `PATCH /scheduled-tasks/{id}/enabled`（带 If-Match），写后重新 GET；删除确认说明「只删任务与执行记录，不取消已启动或等待中的运行，已有运行仍可在运行实例中找到」，删除成功回列表。停用任务不解除引用。
7. 从工作流列表或客户端节点列表删除被计划任务引用的资产时，409 `referenced` 的 `references` 中 `scheduled_task` 类型要显示中文「计划任务」并可跳到对应计划任务详情；不能因未知类型把引用列表渲染为空。删除触发器被引用时的引用展示见 SCN-0032。
8. 失败路径：400 `validation_error` 按字段/`issues` 标错并保留输入；409 `name_conflict` 标名称字段；409 `revision_conflict` 用 `details.currentRevision` 提示、保留表单不清空、不静默覆盖；404 刷新列表/回详情；428 是实现缺陷不展示成业务错误；写失败不伪造成功或局部更新列表。

## 不可变引用

- 编排侧 `API-77`–`API-82` 与 `ScheduledTaskSummary` / `ScheduledTaskView` / `ScheduledTaskCreate` / `ScheduledTaskUpdate` DTO：摘要不含 `intentTemplate`、不返回关联名称与 `nextFireAt`；前端不假设未声明字段。
- `schedule-task` 绑定基数：一个计划任务只绑定一个触发器、一个工作流、一个 Harness、一个工作区路径；一个触发器可绑定多个任务。
- `nextFireAt`、时区、定时规则、启停与引用保护由后端拥有；前端不改运行/工作流/Harness 现有契约，也不新增 `autoConfirm`。

## 测试

执行层：Playwright WebKit + fake B1/B3（计划任务与 scheduled 端点内存夹具）。可执行：`node tools/verify-scheduled-tasks.js SCN-0033`。最近一次执行：2026-12-26，8/8 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0033-T1 | 正 | 从导航进入计划任务页，列表按 ID 联查触发器/工作流/Harness 名称并展示工作区与更新时间；关联缺失时显示原始 ID 不编造名称；不出现 intent 模板正文 | `tools/verify-scheduled-tasks.js#scn0033T1` |
| SCN-0033-T2 | 正 | 下一次自动触发只在任务与触发器都启用且 `nextFireAt` 非空时显示，并按触发器时区格式化；任务停用/触发器停用/都停用分别显示对应原因，防止把停用时间当作下一次触发 | `tools/verify-scheduled-tasks.js#scn0033T2` |
| SCN-0033-T3 | 正 | 触发器、工作流、启停三项筛选发出正确的 `triggerId`/`workflowId`/`enabled` 查询并重置 offset；分页使用 `limit/offset`，页面没有搜索框 | `tools/verify-scheduled-tasks.js#scn0033T3` |
| SCN-0033-T4 | 正 | 新建弹窗选择触发器/工作流/Harness，工作区选择器列出当前 Harness client 的已登记工作区并能回填；intent 原文含四个宏时原样提交；POST 字段正确并重新 GET 列表；停用的选择只给提示不阻挡 | `tools/verify-scheduled-tasks.js#scn0033T4` |
| SCN-0033-T5 | 正 | 编辑先 GET 详情回填完整模板与 revision，PATCH 只传变化字段并带 `If-Match`，不带 `enabled`；保存后重新 GET；未改字段不提交空 PATCH | `tools/verify-scheduled-tasks.js#scn0033T5` |
| SCN-0033-T6 | 正 | 启停走 `/enabled` 端点且带 If-Match；删除确认写明不取消已有运行与执行记录一并删除，删除成功后列表移除该项 | `tools/verify-scheduled-tasks.js#scn0033T6` |
| SCN-0033-T7 | 反 | 400 字段校验、409 `name_conflict` 与 409 `revision_conflict` 都在弹窗内提示并保留用户输入，不自动覆盖、不误报保存成功 | `tools/verify-scheduled-tasks.js#scn0033T7` |
| SCN-0033-T8 | 反 | 工作流与 Harness 删除被计划任务引用时，409 `referenced` 中的 `scheduled_task` 展示为「计划任务」并可跳转任务详情，资产仍保留在列表中 | `tools/verify-scheduled-tasks.js#scn0033T8` |
