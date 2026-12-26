---
layer: design
module: schedules
status: verified
flow: scheduled-tasks
scenario: SCN-0034
execution: playwright
updated: 2026-12-26
---

# SCN-0034 触发器任务绑定与执行

> 需求：`REQ-0047`。触发器详情 `trigger-detail.html?id=` 管理「已绑定任务」，绑定详情 `trigger-task-detail.html?triggerId=&id=` 显示该绑定的执行记录与立即执行。执行记录与运行结果归属见 `TriggerTaskView` / `TriggerExecutionView`（API-82–87）。

## 入口

- `CMP-schedules/pages/trigger-detail.html?id=<triggerId>`
- `CMP-schedules/pages/trigger-task-detail.html?triggerId=<triggerId>&id=<triggerTaskId>`
- `CMP-schedules/assets/js/pages/trigger-detail.js#init`
- `CMP-schedules/assets/js/pages/trigger-task-detail.js#init`
- `CMP-schedules/assets/js/schedule/trigger-bind-modal.js#openTriggerBindModal`
- `CMP-instances/pages/instance-detail.html?id=<runId>`（运行结果的唯一入口）

## 运行序

1. 从触发器列表的名称或详情进入 `trigger-detail.html?id=`。页面 `GET /triggers/{id}` 取触发器（name/name、周期、时区、`nextFireAt`、revision），`GET /triggers/{id}/tasks` 取该触发器的绑定（含停用绑定，按 createdAt 升序），并用 `GET /predefined-tasks` 的分页全量按 `predefinedTaskId` 联查预定义任务名；查不到时显示 ID。每项绑定显示预定义任务名、绑定启停、绑定 revision、工作流/Harness（可查到才显示）、绑定创建时间，以及启用/停用、解绑、立即执行、查看执行记录。
2. 「绑定预定义任务」弹窗来自 `GET /predefined-tasks`；已绑定的任务禁用并标「已绑定」，未绑定的可多选。确认后**逐个**调用 `POST /triggers/{id}/tasks`，请求体只有 `{predefinedTaskId}`（及可省 `enabled`），不携带 name/intentTemplate/workspacePath 等覆盖字段；成功后重新 GET 绑定列表。重复绑定 400 `validation_error`（`details.field=predefinedTaskId`）要在弹窗内展示且不新增绑定；未知任务/触发器的 404 同样明确提示。同一预定义任务仍可绑定到另一个触发器。
3. 绑定启停走 `PATCH /trigger-tasks/{id}/enabled`，body `{enabled}`，必须带**绑定自己的** `If-Match: "<revision>"`；停用不取消已建档/已启动的运行、不影响同触发器其他绑定。解绑 `DELETE /trigger-tasks/{id}` 带绑定 If-Match；确认说明「会删除该绑定的自动执行记录，不删除预定义任务或触发器，也不取消已启动运行」，成功后级联删该绑定执行记录、绑定消失。
4. 绑定详情：`GET /triggers/{triggerId}` + `GET /triggers/{triggerId}/tasks` 找到绑定 + `GET /predefined-tasks/{predefinedTaskId}` 取预定义任务；缺 id/triggerId 或绑定不存在显示错误与返回入口。显示绑定启停、revision、所属触发器（链接）、预定义任务（链接）、触发时区、下一次自动触发（绑定或触发器停用给原因）、停用提示；**不显示字段覆盖项**。
5. 自动执行记录 `GET /trigger-tasks/{id}/executions?limit=50&offset=0` 按 `scheduledFor` 倒序展示：预定触发时间（触发时区）、`state`（pending 待启动 / starting 启动中 / started 已启动 / failed 启动失败）、`attempts`、`startedAt`、`runId` 的「打开运行」链接或 `error.message`；`started` 标明「运行已创建，不等于运行完成」，`start_unknown` 提示可能已创建运行，不把启动成功当完成。无状态筛选、无重试/取消记录按钮；空态写明「立即执行不会出现在此列表」。
6. 执行记录没有 SSE：打开详情、点刷新时重载；有 `pending` / `starting` 时每 3 秒重载执行记录，消失后停止；执行记录加载失败显示错误与重试，不清空绑定详情；切换页面/离开后不写回。
7. 「立即执行」从**单个绑定**发起（API-86），确认框写清：创建一次运行、进入现有运行队列、人工节点按现有规则等待、不写触发执行记录；有可选的「指定宏时间」（RFC 3339，带 Z 或偏移，只影响日期时间宏、不延迟启动；省略时无请求体、服务端当前时间）。绑定或触发器停用仍可执行。成功后展示「打开运行」及「不计入自动执行记录」；失败按 `run.start` 错误显示、不写失败记录、不自动重试。
8. 自动执行记录只到「运行是否创建成功」；运行状态、人工节点与最终结果仍从现有 `API-43` 运行详情读取（`CMP-instances`）；一条 `started` 记录的运行可能排队/运行/等待人工等，多条同时未完成是正常现象。

## 不可变引用

- 编排侧 `TriggerTaskView`：`{id,triggerId,predefinedTaskId,enabled,revision,createdAt,updatedAt}`；`TriggerExecutionView`：`{id,triggerTaskId,triggerId,predefinedTaskId,scheduledFor,state,attempts,runId,error,createdAt,startedAt}`。没有通用 `PATCH /trigger-tasks/{id}`，绑定不保存字段覆盖。
- 绑定列表只给 `predefinedTaskId`，任务名要通过 `GET /predefined-tasks` 分页全量联查；执行记录只由绑定查询，旧 `/scheduled-tasks` 已移除。
- 手动执行不写 `trigger_execution`、不延迟到 `macroTime` 启动；不改 `run.start`、运行队列、人工等待语义。

## 测试

执行层：Playwright WebKit + fake B1（API-82–87 内存夹具）。可执行：`node tools/verify-scheduled-tasks.js SCN-0034`。最近一次执行：2026-12-26，9/9 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0034-T1 | 正 | 触发器详情显示绑定列表（预定义任务名/启停/绑定 revision/操作）；多选绑定弹窗来自预定义任务列表、已绑定禁用；POST 仅 `{predefinedTaskId}`；成功后重新 GET 绑定列表 | `tools/verify-scheduled-tasks.js#scn0034T1` |
| SCN-0034-T2 | 反 | 重复绑定 400 `validation_error`（`details.field=predefinedTaskId`）在弹窗内展示、不新增绑定、保留弹窗 | `tools/verify-scheduled-tasks.js#scn0034T2` |
| SCN-0034-T3 | 正 | 绑定停用/解绑使用绑定自己的 revision 与 If-Match；停用确认不影响其他绑定/不取消运行；解绑确认会删除该绑定执行记录，成功后绑定消失且执行记录级联删除 | `tools/verify-scheduled-tasks.js#scn0034T3` |
| SCN-0034-T4 | 正 | 绑定详情显示绑定启停/revision/所属触发器/预定义任务链接与下一次自动触发；执行记录按 scheduledFor 倒序展示四态、attempts、错误、started 的运行链接与 start_unknown 不确定提示 | `tools/verify-scheduled-tasks.js#scn0034T4` |
| SCN-0034-T5 | 正 | 有待启动/启动中记录时每 3 秒轮询执行记录；后端变已启动后更新并停止；手动刷新可重载 | `tools/verify-scheduled-tasks.js#scn0034T5` |
| SCN-0034-T6 | 正 | 停用绑定且停用触发器仍可立即执行；可选宏时间提交 `{macroTime}` 原样、不勾选时无请求体；成功后显示「打开运行」与不计入记录提示，执行记录不增加 | `tools/verify-scheduled-tasks.js#scn0034T6` |
| SCN-0034-T7 | 反 | 立即执行失败不自动重试、不新增记录；执行记录加载失败显示错误与重试且不清空绑定详情 | `tools/verify-scheduled-tasks.js#scn0034T7` |
| SCN-0034-T8 | 反 | 绑定详情缺参数或绑定 404 显示错误与返回入口，不请求执行记录；不存在「重试此记录」按钮 | `tools/verify-scheduled-tasks.js#scn0034T8` |
| SCN-0034-T9 | 正 | 同一预定义任务可成功绑定到第二个触发器；两个触发器各有一份独立 binding ID，各自独立启停与执行记录 | `tools/verify-scheduled-tasks.js#scn0034T9` |
