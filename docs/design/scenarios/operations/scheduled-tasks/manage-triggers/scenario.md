---
layer: design
module: schedules
status: verified
flow: scheduled-tasks
scenario: SCN-0032
execution: playwright
updated: 2026-12-26
---

# SCN-0032 触发器管理

> 需求：`REQ-0047`。一级入口「触发器」对应 `pages/triggers.html`，名称可进入 `pages/trigger-detail.html?id=`。触发器只描述何时触发；预定义任务在触发器详情里绑定并才有执行记录（见 SCN-0034）。

## 入口

- `CMP-schedules/pages/triggers.html`
- `CMP-schedules/pages/trigger-detail.html?id=<uuid>`
- `CMP-schedules/assets/js/pages/triggers.js#init`
- `CMP-schedules/assets/js/schedule/trigger-form.js#openTriggerForm`

## 运行序

1. 从左侧「运行与运营 → 触发器」进入。页面 `GET /api/v1/triggers`（默认 `limit=50&offset=0`，按启用筛选时只传 `enabled=true` 或 `enabled=false`）展示两行条目：名称、启停状态、周期摘要、时区、下一次触发、更新时间；名称链接进入 `trigger-detail.html?id=`，操作是编辑、启用/停用、删除。没有搜索框，不展示绑定任务数，不在前端重排或分页；改筛选重置 offset。
2. 新建或编辑弹窗填写名称、时区、周期类型与对应字段，创建时可设初始启停。五种周期提交的 `config.recurrence` 分别为 `once.date/time`、`daily.time`、`weekly.weekdays/time`、`biweekly.weekdays/time/anchorDate`、`monthly.dayOfMonth/time`；`time` 一律 `HH:mm` 24 小时制，`weekdays` 使用 `1=周一`…`7=周日` 且不重复。保存提交完整 `config{timezone,recurrence}`；创建携带 `type:"timer"` 与 `enabled`，编辑不带 `type` 与 `enabled`。保存成功后重新 GET 触发器详情/列表，显示新的服务端 `nextFireAt`。
3. 时区使用 IANA 名称；新建默认预填浏览器时区并明确标注，可改。周期提示：每月「当月无该日就跳过，不顺延」；每两周「`anchorDate` 所在周（周一至周日）为第一活跃周」；一次性日期与时刻必须严格晚于保存时刻；`time` 用 24 小时制时/分下拉。
4. 编辑先 GET 触发器最新详情，再 `PATCH /triggers/{id}`：只带变化字段（名称变化才带 `name`，时区或周期变化才带完整 `config`），带 `If-Match: "<revision>"`；启停单独 `PATCH /triggers/{id}/enabled`（同样带 If-Match），停用确认说明「所有绑定都不再自动触发，不取消已有运行」。成功后重新 GET；停用触发器 `nextFireAt` 为 null，显示「已停用 · 无下一次触发」；再次启用后重新读取服务端时间。
5. 删除确认说明：仍有任务绑定时不能删除，停用的绑定也算引用；需先在触发器详情解绑全部任务。若返回 409 `referenced`，展示 `details.references` 的 `predefined_task` 名称并可跳到 `predefined-task-detail.html?id=`，同时提供去触发器详情解绑入口；不能删成功。`409 name_conflict` 标名称，`400 validation_error` 按 `details.field` / `details.issues` 标字段并保留输入，`409 revision_conflict` 用 `details.currentRevision` 提示并保留表单；过期一次性启用 409 `invalid_state` + `details.reason=no_future_occurrence` 显示「该一次性触发时间已过，不能重新启用」。
6. 失败路径：列表加载失败显示错误与重试，不使用旧数据冒充成功；空列表显示空态与「新建触发器」；404 刷新列表/回详情；428 `precondition_required` 视为实现缺陷修客户端；网络错误可重试但不自动重发写请求。

## 不可变引用

- 编排侧 `API-71`–`API-76`、TriggerView / TriggerCreate / TriggerUpdate / ResourceMutationResult 契约：字段名、枚举、`If-Match` 与 revision 语义不得改。
- `nextFireAt` 的计算、时区解析与一次性自动停用由后端拥有；前端不计算或改写 `nextFireAt`。周期归触发器；预定义任务没有周期字段。
- 触发器删除被绑定保护属于后端语义：引用类型是 `predefined_task`，不是旧 `scheduled_task`。

## 测试

执行层：Playwright WebKit + fake B1（API-71–76 与 77–87 内存夹具）。可执行：`node tools/verify-scheduled-tasks.js SCN-0032`。最近一次执行：2026-12-26，7/7 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0032-T1 | 正 | 从导航进入触发器页，列表展示名称、周期摘要、时区、启停、下一次触发与更新时间；名称链接触发器详情；启用筛选只传布尔值并重置偏移；下一页用 limit/offset；无搜索框与绑定任务数 | `tools/verify-scheduled-tasks.js#scn0032T1` |
| SCN-0032-T2 | 正 | 新建每周一至周五 09:00 上海触发器：POST 含 `type:"timer"`、完整 config、`enabled`；保存后重新 GET，显示服务端 `nextFireAt`（按触发器时区） | `tools/verify-scheduled-tasks.js#scn0032T2` |
| SCN-0032-T3 | 正 | 五种周期表单：once 日期时刻、biweekly `anchorDate`、monthly `dayOfMonth` 等只提交对应字段；可见「不顺延」「锚点所在周」提示；时/分是 24 小时下拉 | `tools/verify-scheduled-tasks.js#scn0032T3` |
| SCN-0032-T4 | 正 | 编辑先 GET 最新详情，只 PATCH 变化字段并带 `If-Match`，不带 `type`/`enabled`；启停走独立 `/enabled`；写后重新 GET 列表 | `tools/verify-scheduled-tasks.js#scn0032T4` |
| SCN-0032-T5 | 正 | 停用触发器显示「已停用 · 无下一次触发」；过期一次性启用 409 `invalid_state`/`no_future_occurrence` 显示「该一次性触发时间已过，不能重新启用」且不自动重试 | `tools/verify-scheduled-tasks.js#scn0032T5` |
| SCN-0032-T6 | 反 | 400 `validation_error`（config 字段）与 409 `name_conflict` 在弹窗内标字段并保留输入；409 `revision_conflict` 提示当前 revision 且不清空表单 | `tools/verify-scheduled-tasks.js#scn0032T6` |
| SCN-0032-T7 | 反 | 删除仍有绑定的触发器返回 409 `referenced`：展示 `predefined_task` 名称、跳预定义任务详情及去触发器详情解绑的入口；触发器仍在列表，不伪造成功 | `tools/verify-scheduled-tasks.js#scn0032T7` |
