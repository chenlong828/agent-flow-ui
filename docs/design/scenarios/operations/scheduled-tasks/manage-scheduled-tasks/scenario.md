---
layer: design
module: schedules
status: verified
flow: scheduled-tasks
scenario: SCN-0033
execution: playwright
updated: 2026-12-26
---

# SCN-0033 预定义任务管理

> 需求：`REQ-0047`。一级入口「预定义任务」对应 `pages/predefined-tasks.html`，详情为 `pages/predefined-task-detail.html?id=`。预定义任务只保存可复用的任务定义，不含触发器、启停或执行记录；绑定关系与执行在 SCN-0034。

## 入口

- `CMP-schedules/pages/predefined-tasks.html`
- `CMP-schedules/pages/predefined-task-detail.html?id=<uuid>`
- `CMP-schedules/assets/js/pages/predefined-tasks.js#init`
- `CMP-schedules/assets/js/pages/predefined-task-detail.js#init`
- `CMP-schedules/assets/js/schedule/predefined-task-form.js#openPredefinedTaskForm`

## 运行序

1. 从左侧「运行与运营 → 预定义任务」进入。页面 `GET /api/v1/predefined-tasks`（默认 `limit=50&offset=0`，按工作流/Harness 过滤时传 `workflowId`/`harnessId`）展示两行条目：名称、工作流、Harness、工作区、更新时间；名称链接到 `predefined-task-detail.html?id=`，操作是编辑、删除。**没有启停、下次触发、触发器绑定或执行记录**；列表不含 intent 模板；关联名称按已加载工作流/Harness 列表联查，查不到显示 ID。
2. 新建/编辑弹窗有名称、工作流、Harness、工作区路径、intent 模板；没有触发器选择、启停开关、`autoConfirm`。工作区复用发起运行的「已登记工作区 + 最近路径 + 手输」选择器，只做路径形状校验，不默认带出历史路径。intent 保留原文四个宏，按 UTF-8 字节数 ≤262144 校验；本地预览用独立的预览时区下拉，明确「仅示意，最终以后端渲染为准」。提交 `POST /predefined-tasks` 只含 `name/workflowId/harnessId/workspacePath/intentTemplate`，保存后重新 GET 列表。
3. 详情页显示名称、工作流、Harness、工作区、更新时间与完整 intent 原文、四个宏说明和本地预览；固定提示「修改此定义会影响所有仍绑定它的触发器之后处理的触发；不会改已建档或已启动的执行，也不会自动启停绑定」。头部操作是编辑、删除；不显示执行记录。
4. 编辑先 `GET /predefined-tasks/{id}` 回填完整模板与最新 revision；`PATCH /predefined-tasks/{id}` 带 `If-Match: "<revision>"`，只传变化字段（无 `enabled`/`triggerId`）；未改字段时不发空 PATCH。保存成功重新 GET；列表里的编辑入口也先 GET 详情。
5. 删除前确认「仍被任何触发器绑定时不能删除，停用的绑定也算引用；不会取消已启动运行」。删除成功回列表；若 409 `referenced`，展示 `details.references` 的 `trigger` 名称并可跳到 `trigger-detail.html?id=`。若删除工作流/Harness 时被预定义任务引用（不论是否已绑定到触发器），展示 `predefined_task` 引用并可跳预定义任务详情。不能因未知引用类型把列表渲染为空。
6. 失败路径：400 `validation_error` 按字段标错并保留输入；409 `name_conflict` 标名称；409 `revision_conflict` 用 `details.currentRevision` 提示、保留表单不覆盖；404 回列表/刷新；428 是实现缺陷。列表/详情加载失败显示错误与重试；空态给新建预定义任务入口；改筛选重置 offset，分页只使用后端 `total/limit/offset`，没有搜索 `q` 或排序参数。

## 不可变引用

- 编排侧 `API-77`–`API-81` 与 PredefinedTaskSummary / PredefinedTaskView / PredefinedTaskCreate / PredefinedTaskUpdate DTO：摘要不含 `intentTemplate`，也不含触发器绑定关系；预定义任务没有 `enabled` 字段。
- 修改预定义任务只改它自己的 revision，不改绑定 revision；影响所有绑定它的触发器的后续自动执行，不改已建档/已启动执行。
- 工作流/Harness 的删除保护含 `predefined_task` 引用（是否绑定都算）；预定义任务自身被引用时引用类型是 `trigger`。

## 测试

执行层：Playwright WebKit + fake B1/B3（API-77–81 与新引用类型夹具）。可执行：`node tools/verify-scheduled-tasks.js SCN-0033`。最近一次执行：2026-12-26，9/9 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0033-T1 | 正 | 预定义任务列表展示名称/工作流/Harness/工作区/更新时间；名称链详情；无启停标签与启停筛选；缺失关联名显示 ID；不显示 intent 模板正文 | `tools/verify-scheduled-tasks.js#scn0033T1` |
| SCN-0033-T2 | 正 | 按 `workflowId` / `harnessId` 筛选并重置 offset，分页用 limit/offset，不传 q/sort；页面没有搜索框 | `tools/verify-scheduled-tasks.js#scn0033T2` |
| SCN-0033-T3 | 正 | 新建弹窗没有 triggerId/enabled 开关；工作区选择器回填；intent 原文保留；POST 只含 name/workflowId/harnessId/workspacePath/intentTemplate，保存后重新 GET | `tools/verify-scheduled-tasks.js#scn0033T3` |
| SCN-0033-T4 | 正 | 预定义任务详情显示完整 intent 原文、四个宏说明、修改影响提示与编辑/删除入口；没有执行记录区；本地预览标注最终以后端为准 | `tools/verify-scheduled-tasks.js#scn0033T4` |
| SCN-0033-T5 | 正 | 列表编辑先 GET 详情回填模板与 revision；提示影响所有仍绑定的触发器；PATCH 只传变化字段并带 If-Match，不带 enabled/triggerId；无变更不发 PATCH | `tools/verify-scheduled-tasks.js#scn0033T5` |
| SCN-0033-T6 | 正 | 删除预定义任务确认写明停用绑定也算引用且不取消已有运行；删除成功列表移除 | `tools/verify-scheduled-tasks.js#scn0033T6` |
| SCN-0033-T7 | 反 | 400 字段校验、409 `name_conflict`、409 `revision_conflict` 都在弹窗内提示并聚焦对应字段、保留输入，不误报保存成功 | `tools/verify-scheduled-tasks.js#scn0033T7` |
| SCN-0033-T8 | 反 | 删除仍被绑定的预定义任务 409 `referenced`：展示引用它的 `trigger` 名称并可跳转触发器详情，预定义任务仍在列表 | `tools/verify-scheduled-tasks.js#scn0033T8` |
| SCN-0033-T9 | 反 | 删除被预定义任务引用的 Harness 与工作流 409：展示 `predefined_task` 标签和预定义任务详情链接，资产仍保留 | `tools/verify-scheduled-tasks.js#scn0033T9` |
