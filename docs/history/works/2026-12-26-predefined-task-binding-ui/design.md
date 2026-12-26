---
layer: history
module: schedules
status: frozen
updated: 2026-12-26
procedure: 2026-12-26-predefined-task-binding-ui
level: P1
---

# 设计：预定义任务与触发器任务绑定 UI

> 2026-12-26 用户纠正模型后的 UI 重做。依据新版 `ui-handoff.md`（后端 `9c9d630`，API-71–87）；旧模型见 `history/works/2026-12-26-scheduled-tasks-ui/`（已被本次重做取代）。

## 1 模型与页面结论

- 对象：**预定义任务**（可复用定义：name/workflowId/harnessId/workspacePath/intentTemplate；无 triggerId、enabled、autoConfirm）、**触发器**（何时 + 周期 + `nextFireAt`）、**触发器任务绑定**（只保存 `predefinedTaskId` 引用、enabled、revision；执行记录与立即执行的归属）。三者不是三个都要完整独立页：绑定用触发器的绑定区 + 独立绑定详情页。
- 用户确认：绑定执行记录在**独立绑定详情页**；预定义任务有**独立详情页**；沿用旧确认的两个一级入口（预定义任务/触发器）、两行条目、立即执行确认框带可选宏时间。
- 页面：`predefined-tasks.html`、`predefined-task-detail.html?id=`、`triggers.html`、`trigger-detail.html?id=`、`trigger-task-detail.html?triggerId=&id=`（旧 `scheduled-tasks.html` / `scheduled-task-detail.html` 与旧 JS 删除）。
- 触发器详情包含「已绑定任务」区；绑定批量创建 `POST /triggers/{id}/tasks` 逐个调用 API-83，请求只带 `predefinedTaskId`；绑定启停/解绑用绑定 revision 带 `If-Match`；解绑删除该绑定执行记录。
- 预定义任务列表无启停、无下次触发、无执行记录；只接受 workflowId/harnessId 过滤；详情含原文模板/宏说明/预览/修改影响提示；编辑先 GET 详情、只 PATCH 变化字段；无 enabled/triggerId。
- 立即执行从绑定发起（API-86），可 `{macroTime}` 或空 body，不写执行记录；执行记录 API-87 在绑定详情里，四态、attempts、error、run 链接、pending/starting 3 秒轮询。
- 引用：`predefined_task`（删除触发器被绑定、删除工作流/Harness 被预定义任务）、`trigger`（删除被绑定的预定义任务）；可跳预定义任务/触发器详情；保留既有 `run` 文案。

## 2 候选与取舍

| 候选 | 结论 |
|---|---|
| 预定义任务/触发器做两个一级入口，触发器详情含绑定区，绑定详情独立页（采用） | 与用户确认一致；符合「三个对象不等于三个完整页面」；共享同一数据服务与表单；绑定详情有独立 URL 可直达、可轮询 |
| 计划任务旧模型（task 直接带 triggerId/enabled） | 后端已移除；旧 API/旧页面作废 |
| 绑定区内联执行记录/弹窗 | 用户选择独立绑定详情页，执行记录与立即执行有干净 URL，触发器详情保持聚焦 |
| 合并绑定到预定义任务 | 一侧只能一对一，不能表达同一任务被多个触发器复用；不采用 |

组件切分保持：`CMP-schedules`（5 个页面入口 + 表单/弹窗/模型）+ `CMP-schedule-data`（API-71–87 唯一入口）；共享 `shared/workspace-picker.js`、`shared/reference-dialog.js`、`shared/reference-text.js`。数据所有权仍是编排侧；页面不缓存 DTO、不写 MOCK。

## 3 依赖与不变量

- 写：触发器 / 预定义任务 PATCH/DELETE 带各自 revision 的 If-Match；绑定启停/解绑用绑定 revision；绑定创建、预定义任务创建、立即执行不需 If-Match。
- 触发器「下一次触发」= `trigger.enabled && nextFireAt`（绑定停用只影响该绑定）；`nextFireAt` 只读服务端并按触发器时区格式化；预定义任务本没有时区/周期。
- 预定义任务名称全局唯一；绑定不覆盖任何任务字段；同一预定义任务可被多个触发器各自绑定；修改预定义任务只改它自己的 revision，不改绑定 revision。
- 立即执行不写 `trigger_execution`，不延迟到 macroTime 启动；`started` 只表示运行创建成功，不表示运行完成。
- 错误：400 字段（含重复绑定 `predefinedTaskId`）、409 name_conflict/revision_conflict/referenced/invalid_state 均有明确反馈；409 referenced 用 `predefined_task` / `trigger` 可跳转弹窗。
- 文档：REQ-0047 与 SCN-0032–0034 在当前模型上重写；旧模型结果 `history/works/2026-12-26-scheduled-tasks-ui/` 保留为历史。

## 4 测试计划

| 层 | 内容 |
|---|---|
| 数据单测 | `tests/shared/schedule-data.test.js` 11 条：17 端点、查询编码、If-Match、execute 空 body、listAll 分页、errorText/fieldError |
| 模型单测 | `tests/shared/schedule-model.test.js` 10 条：周期摘要、时区、bindingNextFire、路径/字节/macroTime、预览、sameTimerConfig |
| 场景 | `tools/verify-scheduled-tasks.js` + `fake-schedule.js`：SCN-0032 7、SCN-0033 9、SCN-0034 9 = 25 条 |
| 回归 | `npm run test:smoke` 22 页、`test:mock-pages`、`test:client-workspaces`、`test:scenarios`、`test:workflow`、`npm test` |
| 文档/架构 | `check:docs`、`docs:index:check`、`check:architecture`、`check:deps`、`check:scenario-trace` |

风险：绑定详情需要从 `listTriggerTasks` 找单条（无单条 GET），全部按分页 helper 拉；预定义任务名来自列表全量分页拉取；`listAll` 需要覆盖 >200 条（单测已覆盖）；修改合同后旧 `scheduled_task` 字符串必须清零（旧文档/历史除外）。
