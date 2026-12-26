---
layer: design
module: schedules
status: verified
flow: scheduled-tasks
scenario: SCN-0032
execution: playwright
updated: 2026-12-26
---

# SCN-0032 定时触发器管理

> 需求：`REQ-0047`。导航的「触发器」一级入口对应 `pages/triggers.html`；接口与语义依据后端 `ui-handoff.md`（API-71–API-76）。

## 入口

- `CMP-schedules/pages/triggers.html`
- `CMP-schedules/assets/js/pages/triggers.js#init`
- `CMP-schedule-data/assets/js/schedule/data.js`
- `CMP-schedules/assets/js/schedule/model.js`

## 运行序

1. 从左侧「运行与运营 → 触发器」进入。页面调用 `GET /api/v1/triggers`（默认 `limit=50&offset=0`，按启用筛选时只传 `enabled=true` 或 `enabled=false`）并展示两行条目：名称、启停状态、周期摘要、时区、下一次触发、更新时间；行内操作是编辑、启用/停用、删除。没有搜索框，不展示绑定任务数，不在前端重排或分页。改筛选重置 offset；分页使用服务端 `total`、`limit`、`offset`。
2. 新建或编辑弹窗填写名称、时区、周期类型与对应字段，创建时可设「初始启停」。五种周期提交的 `config.recurrence` 分别为：`once{date,time}`、`daily{time}`、`weekly{weekdays[],time}`、`biweekly{weekdays[],time,anchorDate}`、`monthly{dayOfMonth,time}`；`time` 一律 `HH:mm` 24 小时制，`weekdays` 使用 `1=周一`…`7=周日` 的整数且不重复。保存时提交完整的 `config{timezone,recurrence}`；创建还带 `type:"timer"`，编辑不带 `type` 与 `enabled`。保存成功后重新 GET，显示新的服务端 `nextFireAt`。
3. 时区使用 IANA 名称；新建时默认预填浏览器当前时区并明确标注，可改。周期文案与提示：每月「当月无该日就跳过，不顺延」；每两周「`anchorDate` 所在周（周一至周日）为第一活跃周」；一次性日期与时刻必须严格晚于保存时刻；`time` 用 24 小时制时/分下拉。
4. 编辑先提交 `PATCH /triggers/{id}`：只带变化的字段（名称变化才带 `name`，时区或周期变化才带完整 `config`），带 `If-Match: "<revision>"`；启停单独调用 `PATCH /triggers/{id}/enabled`（同样带 If-Match），确认文案说明会影响所有绑定任务但不取消已有运行。成功后重新 GET/list；403/409 类错误不自动重试、不清空用户输入。停用触发器时 `nextFireAt` 为 null，显示「已停用 · 无下一次触发」；再次启用后重新读取服务端时间。
5. 删除前确认「仍被计划任务引用时不能删除，停用的计划任务也算引用」。若返回 409 `referenced`，展示 `details.references` 里的计划任务名称并可跳到对应计划任务详情；不凭本地列表推断可以删除。`409 name_conflict` 标名称字段，`400 validation_error` 按 `details.field` / `details.issues` 标字段并保留输入，`409 revision_conflict` 用 `details.currentRevision` 提示并保留表单不清空。过期的一次性触发器启用返回 409 `invalid_state`、`details.reason=no_future_occurrence`，显示「该一次性触发时间已过，不能重新启用」。
6. 失败路径：列表加载失败显示错误与重试，不使用旧数据冒充成功；空列表显示空态与「新建触发器」；404 刷新列表；428 `precondition_required` 视为实现缺陷由客户端修请求，不作为业务提示；网络错误可重试但不自动重发写请求。

## 不可变引用

- 编排侧 `API-71`–`API-76` 与 `TriggerView` / `TriggerCreate` / `TriggerUpdate` / `ScheduleMutationResult` 契约：字段名、枚举、`If-Match` 语义与 revision 语义不得改。
- 时区解析、`nextFireAt` 计算与一次性触发后的自动停用由后端拥有；前端不计算或改写 `nextFireAt`。
- `CMP-schedules` 只经 `CMP-schedule-data` 访问 API-71–76；不修改运行、工作流、Harness 现有契约。

## 测试

执行层：Playwright WebKit + fake B1（scheduled 端点内存夹具）。可执行：`node tools/verify-scheduled-tasks.js SCN-0032`。最近一次执行：2026-12-26，7/7 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0032-T1 | 正 | 从导航进入触发器页，列表展示名称、周期摘要、时区、启停、下一次触发与更新时间；启用筛选只传 `enabled=true` 或 `enabled=false` 并重置偏移；下一页使用 `limit/offset`，不出现搜索框或绑定任务数 | `tools/verify-scheduled-tasks.js#scn0032T1` |
| SCN-0032-T2 | 正 | 新建每周一至周五 09:00 上海触发器：POST 负载含 `type:"timer"`、完整 `config`（weekdays 1–5、time "09:00"、timezone "Asia/Shanghai"）与 `enabled`；保存后重新 GET，列表显示服务端返回的 `nextFireAt`（按触发器时区） | `tools/verify-scheduled-tasks.js#scn0032T2` |
| SCN-0032-T3 | 正 | 切换到 once/daily/biweekly/monthly 时只提交对应字段：once 日期时刻、biweekly `anchorDate`、monthly `dayOfMonth`；可见「不顺延」「锚点所在周」提示，时/分是 24 小时下拉 | `tools/verify-scheduled-tasks.js#scn0032T3` |
| SCN-0032-T4 | 正 | 编辑只 PATCH 变化字段并带 `If-Match: "<revision>"`，不带 `type` 或 `enabled`；启停走独立 `/enabled` 端点；写后重新 GET 列表；停用确认说明影响绑定任务但不取消运行 | `tools/verify-scheduled-tasks.js#scn0032T4` |
| SCN-0032-T5 | 正 | 停用触发器显示「已停用 · 无下一次触发」；一次性触发器过期后启用返回 409 `invalid_state`/`no_future_occurrence`，显示「该一次性触发时间已过，不能重新启用」且不自动重试 | `tools/verify-scheduled-tasks.js#scn0032T5` |
| SCN-0032-T6 | 反 | 400 `validation_error`（config 字段）与 409 `name_conflict` 在弹窗内标字段并保留输入；409 `revision_conflict` 提示当前 revision 且不清空表单；均不误报成功 | `tools/verify-scheduled-tasks.js#scn0032T6` |
| SCN-0032-T7 | 反 | 删除仍被计划任务引用的触发器返回 409 `referenced`：展示计划任务名称和跳转链接、触发器仍在列表中；取消删除或 404 都不伪造成功 | `tools/verify-scheduled-tasks.js#scn0032T7` |
